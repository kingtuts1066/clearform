use crate::ai_proxy::validate_endpoint;
use crate::storage::secure_delete_file;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use reqwest::multipart::{Form, Part};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
use thiserror::Error;
use tokio::process::Command;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum WhisperError {
    #[error("Invalid audio data: {0}")]
    InvalidAudio(String),
    #[error("Endpoint blocked or invalid: {0}")]
    EndpointError(String),
    #[error("Whisper binary not configured or failed: {0}")]
    CliFailed(String),
    #[error("HTTP transcription failed: {0}")]
    Http(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WhisperHttpRequest {
    pub endpoint_url: String,
    pub wav_base64: String,
    pub language: Option<String>,
    pub model: Option<String>,
    pub api_key: Option<String>,
    pub allow_external: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WhisperCliRequest {
    pub binary_path: String,
    pub model_path: String,
    pub wav_base64: String,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WhisperResult {
    pub text: String,
    pub engine: String,
}

/// Ensures sensitive voice recordings written to temporary WAV files are zeroed & deleted on Drop.
struct TempAudioGuard {
    path: PathBuf,
}

impl Drop for TempAudioGuard {
    fn drop(&mut self) {
        let _ = secure_delete_file(&self.path);
    }
}

pub async fn transcribe_via_http(req: WhisperHttpRequest) -> Result<WhisperResult, WhisperError> {
    let (base, _is_local) = validate_endpoint(&req.endpoint_url, req.allow_external)
        .map_err(|e| WhisperError::EndpointError(e.to_string()))?;

    let wav_bytes = BASE64
        .decode(&req.wav_base64)
        .map_err(|e| WhisperError::InvalidAudio(e.to_string()))?;
    if wav_bytes.len() < 44 {
        return Err(WhisperError::InvalidAudio("WAV payload too small".into()));
    }

    let url = if base.ends_with("/audio/transcriptions") || base.ends_with("/inference") {
        base
    } else {
        format!("{base}/audio/transcriptions")
    };

    let part = Part::bytes(wav_bytes)
        .file_name("dictation.wav")
        .mime_str("audio/wav")
        .map_err(|e| WhisperError::Http(e.to_string()))?;

    let mut form = Form::new()
        .part("file", part)
        .text("model", req.model.unwrap_or_else(|| "whisper-1".to_string()))
        .text("response_format", "json");

    if let Some(lang) = req.language.filter(|l| !l.trim().is_empty() && l != "auto") {
        form = form.text("language", lang);
    }

    let client = Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| WhisperError::Http(e.to_string()))?;

    let mut builder = client.post(&url).multipart(form);
    if let Some(key) = req.api_key.filter(|k| !k.trim().is_empty()) {
        builder = builder.bearer_auth(key.trim());
    }

    let resp = builder
        .send()
        .await
        .map_err(|e| WhisperError::Http(e.to_string()))?;
    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| WhisperError::Http(e.to_string()))?;

    if !status.is_success() {
        return Err(WhisperError::Http(format!("HTTP {status}: {body}")));
    }

    let json: serde_json::Value = serde_json::from_str(&body)
        .unwrap_or_else(|_| serde_json::json!({ "text": body.trim() }));
    let text = json
        .get("text")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    Ok(WhisperResult {
        text,
        engine: "local-whisper-http".to_string(),
    })
}

pub async fn transcribe_via_cli(req: WhisperCliRequest) -> Result<WhisperResult, WhisperError> {
    if req.binary_path.trim().is_empty() || req.model_path.trim().is_empty() {
        return Err(WhisperError::CliFailed(
            "Both Whisper binary path and model path must be configured".into(),
        ));
    }

    let wav_bytes = BASE64
        .decode(&req.wav_base64)
        .map_err(|e| WhisperError::InvalidAudio(e.to_string()))?;
    if wav_bytes.len() < 44 {
        return Err(WhisperError::InvalidAudio("WAV payload too small".into()));
    }

    let temp_wav = std::env::temp_dir().join(format!("clearform-audio-{}.wav", Uuid::new_v4().simple()));
    tokio::fs::write(&temp_wav, &wav_bytes).await?;
    let _guard = TempAudioGuard {
        path: temp_wav.clone(),
    };

    let mut cmd = Command::new(&req.binary_path);
    cmd.arg("-m")
        .arg(&req.model_path)
        .arg("-f")
        .arg(&temp_wav)
        .arg("--no-timestamps");

    if let Some(lang) = req.language.filter(|l| !l.trim().is_empty() && l != "auto") {
        cmd.arg("-l").arg(lang);
    }

    let output = cmd
        .output()
        .await
        .map_err(|e| WhisperError::CliFailed(e.to_string()))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(WhisperError::CliFailed(stderr.to_string()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Ok(WhisperResult {
        text: stdout,
        engine: "local-whisper-cli".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn temp_audio_guard_deletes_recording_on_drop() {
        let tmp = tempdir().unwrap();
        let audio = tmp.path().join("voice.wav");
        fs::write(&audio, b"RIFF0000WAVEfmt sensitive audio").unwrap();
        assert!(audio.exists());
        {
            let _guard = TempAudioGuard {
                path: audio.clone(),
            };
        }
        assert!(!audio.exists());
    }
}
