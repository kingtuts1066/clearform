use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::time::Duration;
use thiserror::Error;
use url::Url;

#[derive(Debug, Error)]
pub enum AiProxyError {
    #[error("Invalid AI endpoint URL: {0}")]
    InvalidUrl(String),
    #[error("Only HTTP and HTTPS endpoints are supported")]
    UnsupportedScheme,
    #[error("External AI endpoint '{0}' is blocked by privacy policy until explicitly enabled in Settings")]
    ExternalEndpointBlocked(String),
    #[error("Network request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("AI endpoint returned HTTP {status}: {body}")]
    UpstreamError { status: u16, body: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChatRequest {
    pub base_url: String,
    pub model: String,
    pub messages: Vec<AiChatMessage>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    pub api_key: Option<String>,
    pub allow_external: bool,
    pub timeout_secs: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChatResponse {
    pub content: String,
    pub model: String,
    pub is_local: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiModelsRequest {
    pub base_url: String,
    pub api_key: Option<String>,
    pub allow_external: bool,
}

/// Returns true ONLY when the URL strictly targets the local loopback interface.
pub fn is_loopback_url(raw_url: &str) -> Result<bool, AiProxyError> {
    let parsed = Url::parse(raw_url).map_err(|e| AiProxyError::InvalidUrl(e.to_string()))?;
    match parsed.scheme() {
        "http" | "https" => {}
        _ => return Err(AiProxyError::UnsupportedScheme),
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| AiProxyError::InvalidUrl("Missing host".into()))?;
    let normalized = host.trim_matches(|c| c == '[' || c == ']').to_ascii_lowercase();

    if normalized == "localhost" {
        return Ok(true);
    }
    if let Ok(ip) = normalized.parse::<IpAddr>() {
        return Ok(ip.is_loopback());
    }
    Ok(false)
}

pub fn validate_endpoint(base_url: &str, allow_external: bool) -> Result<(String, bool), AiProxyError> {
    let is_local = is_loopback_url(base_url)?;
    if !is_local && !allow_external {
        return Err(AiProxyError::ExternalEndpointBlocked(base_url.to_string()));
    }
    let clean = base_url.trim_end_matches('/').to_string();
    Ok((clean, is_local))
}

pub async fn list_models(req: AiModelsRequest) -> Result<Vec<String>, AiProxyError> {
    let (base, _is_local) = validate_endpoint(&req.base_url, req.allow_external)?;
    let url = format!("{base}/models");

    let client = Client::builder()
        .timeout(Duration::from_secs(15))
        .build()?;
    let mut builder = client.get(&url);
    if let Some(key) = req.api_key.filter(|k| !k.trim().is_empty()) {
        builder = builder.bearer_auth(key.trim());
    }

    let resp = builder.send().await?;
    let status = resp.status();
    let body = resp.text().await?;
    if !status.is_success() {
        return Err(AiProxyError::UpstreamError {
            status: status.as_u16(),
            body,
        });
    }

    let json: serde_json::Value =
        serde_json::from_str(&body).unwrap_or(serde_json::Value::Null);
    let mut models = Vec::new();
    if let Some(arr) = json.get("data").and_then(|v| v.as_array()) {
        for item in arr {
            if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                models.push(id.to_string());
            }
        }
    } else if let Some(arr) = json.get("models").and_then(|v| v.as_array()) {
        for item in arr {
            if let Some(name) = item.get("name").and_then(|v| v.as_str()) {
                models.push(name.to_string());
            }
        }
    }
    Ok(models)
}

pub async fn chat_completion(req: AiChatRequest) -> Result<AiChatResponse, AiProxyError> {
    let (base, is_local) = validate_endpoint(&req.base_url, req.allow_external)?;
    let url = format!("{base}/chat/completions");

    let client = Client::builder()
        .timeout(Duration::from_secs(req.timeout_secs.unwrap_or(120)))
        .build()?;

    let mut payload = serde_json::json!({
        "model": req.model,
        "messages": req.messages,
        "temperature": req.temperature.unwrap_or(0.2),
        "stream": false
    });
    if let Some(max_tokens) = req.max_tokens {
        payload["max_tokens"] = serde_json::json!(max_tokens);
    }

    let mut builder = client.post(&url).json(&payload);
    if let Some(key) = req.api_key.filter(|k| !k.trim().is_empty()) {
        builder = builder.bearer_auth(key.trim());
    }

    let resp = builder.send().await?;
    let status = resp.status();
    let body = resp.text().await?;
    if !status.is_success() {
        return Err(AiProxyError::UpstreamError {
            status: status.as_u16(),
            body,
        });
    }

    let json: serde_json::Value = serde_json::from_str(&body)
        .map_err(|_| AiProxyError::UpstreamError {
            status: status.as_u16(),
            body: body.clone(),
        })?;

    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let model = json
        .get("model")
        .and_then(|v| v.as_str())
        .unwrap_or(&req.model)
        .to_string();

    Ok(AiChatResponse {
        content,
        model,
        is_local,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_loopback_hosts_accurately() {
        assert!(is_loopback_url("http://localhost:11434/v1").unwrap());
        assert!(is_loopback_url("http://127.0.0.1:1234/v1").unwrap());
        assert!(is_loopback_url("http://[::1]:8080/v1").unwrap());
        assert!(!is_loopback_url("https://api.openai.com/v1").unwrap());
        assert!(!is_loopback_url("http://127.0.0.1.evil.example/v1").unwrap());
        assert!(is_loopback_url("file:///etc/passwd").is_err());
    }

    #[test]
    fn blocks_external_endpoint_unless_opted_in() {
        assert!(validate_endpoint("http://localhost:11434/v1", false).is_ok());
        assert!(matches!(
            validate_endpoint("https://api.example.com/v1", false),
            Err(AiProxyError::ExternalEndpointBlocked(_))
        ));
        assert!(validate_endpoint("https://api.example.com/v1", true).is_ok());
    }
}
