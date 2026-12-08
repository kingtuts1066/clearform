pub mod ai_proxy;
pub mod crypto;
pub mod storage;
pub mod whisper_bridge;

use ai_proxy::{AiChatRequest, AiChatResponse, AiModelsRequest};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::path::PathBuf;
use storage::DraftSummary;
use whisper_bridge::{WhisperCliRequest, WhisperHttpRequest, WhisperResult};

#[tauri::command]
fn read_binary_file(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| format!("Failed to read file: {e}"))?;
    Ok(BASE64.encode(bytes))
}

#[tauri::command]
fn write_binary_file(path: String, data_base64: String) -> Result<(), String> {
    let bytes = BASE64
        .decode(&data_base64)
        .map_err(|e| format!("Invalid binary payload: {e}"))?;
    storage::atomic_write_bytes(&PathBuf::from(path), &bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("Failed to read text file: {e}"))
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    storage::atomic_write_bytes(&PathBuf::from(path), content.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
fn encrypt_project_json(plaintext: String, passphrase: String) -> Result<String, String> {
    crypto::encrypt_json(&plaintext, &passphrase).map_err(|e| e.to_string())
}

#[tauri::command]
fn decrypt_project_json(envelope_json: String, passphrase: String) -> Result<String, String> {
    crypto::decrypt_json(&envelope_json, &passphrase).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_recovery_draft(id: String, json_content: String) -> Result<(), String> {
    let dir = storage::drafts_dir().map_err(|e| e.to_string())?;
    storage::save_draft_in_dir(&dir, &id, &json_content).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn load_recovery_draft(id: String) -> Result<Option<String>, String> {
    let dir = storage::drafts_dir().map_err(|e| e.to_string())?;
    storage::load_draft_in_dir(&dir, &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_recovery_draft(id: String) -> Result<(), String> {
    let dir = storage::drafts_dir().map_err(|e| e.to_string())?;
    storage::delete_draft_in_dir(&dir, &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_recovery_drafts() -> Result<Vec<DraftSummary>, String> {
    let dir = storage::drafts_dir().map_err(|e| e.to_string())?;
    storage::list_drafts_in_dir(&dir).map_err(|e| e.to_string())
}

#[tauri::command]
async fn ai_list_models(request: AiModelsRequest) -> Result<Vec<String>, String> {
    ai_proxy::list_models(request).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn ai_chat_completion(request: AiChatRequest) -> Result<AiChatResponse, String> {
    ai_proxy::chat_completion(request)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn check_endpoint_local(url: String) -> Result<bool, String> {
    ai_proxy::is_loopback_url(&url).map_err(|e| e.to_string())
}

#[tauri::command]
async fn whisper_transcribe_http(request: WhisperHttpRequest) -> Result<WhisperResult, String> {
    whisper_bridge::transcribe_via_http(request)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn whisper_transcribe_cli(request: WhisperCliRequest) -> Result<WhisperResult, String> {
    whisper_bridge::transcribe_via_cli(request)
        .await
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            read_binary_file,
            write_binary_file,
            read_text_file,
            write_text_file,
            encrypt_project_json,
            decrypt_project_json,
            save_recovery_draft,
            load_recovery_draft,
            delete_recovery_draft,
            list_recovery_drafts,
            ai_list_models,
            ai_chat_completion,
            check_endpoint_local,
            whisper_transcribe_http,
            whisper_transcribe_cli,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ClearForm desktop application");
}
