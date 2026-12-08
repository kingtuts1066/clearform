use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("Unable to resolve local application data directory")]
    NoDataDir,
    #[error("Invalid draft identifier")]
    InvalidDraftId,
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DraftSummary {
    pub id: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_epoch_ms: u64,
}

pub fn drafts_dir() -> Result<PathBuf, StorageError> {
    let dirs = ProjectDirs::from("org", "clearform", "ClearForm").ok_or(StorageError::NoDataDir)?;
    let dir = dirs.data_local_dir().join("drafts");
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Validates a draft identifier to prevent path traversal.
pub fn validate_draft_id(id: &str) -> Result<(), StorageError> {
    if id.is_empty() || id.len() > 128 {
        return Err(StorageError::InvalidDraftId);
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(StorageError::InvalidDraftId);
    }
    Ok(())
}

/// Atomically writes bytes to `target` by writing to a sibling temp file first and renaming.
pub fn atomic_write_bytes(target: &Path, data: &[u8]) -> Result<(), StorageError> {
    let parent = target.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent)?;
    let temp_name = format!(
        ".clearform-tmp-{}.part",
        Uuid::new_v4().simple()
    );
    let temp_path = parent.join(temp_name);

    {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)?;
        file.write_all(data)?;
        file.sync_all()?;
    }

    // On Windows fs::rename fails if target exists; replace cleanly.
    #[cfg(target_os = "windows")]
    if target.exists() {
        let _ = fs::remove_file(target);
    }

    if let Err(err) = fs::rename(&temp_path, target) {
        let _ = secure_delete_file(&temp_path);
        return Err(StorageError::Io(err));
    }
    Ok(())
}

/// Overwrites a sensitive file with zeros before unlinking it.
pub fn secure_delete_file(path: &Path) -> Result<(), StorageError> {
    if !path.exists() {
        return Ok(());
    }
    if let Ok(meta) = fs::metadata(path) {
        let len = meta.len() as usize;
        if len > 0 {
            if let Ok(mut file) = OpenOptions::new().write(true).open(path) {
                let zeros = vec![0u8; len.min(65_536)];
                let mut remaining = len;
                while remaining > 0 {
                    let chunk = remaining.min(zeros.len());
                    if file.write_all(&zeros[..chunk]).is_err() {
                        break;
                    }
                    remaining -= chunk;
                }
                let _ = file.sync_all();
            }
        }
    }
    fs::remove_file(path)?;
    Ok(())
}

pub fn save_draft_in_dir(dir: &Path, id: &str, json_content: &str) -> Result<PathBuf, StorageError> {
    validate_draft_id(id)?;
    let path = dir.join(format!("{id}.clearform.draft.json"));
    atomic_write_bytes(&path, json_content.as_bytes())?;
    Ok(path)
}

pub fn load_draft_in_dir(dir: &Path, id: &str) -> Result<Option<String>, StorageError> {
    validate_draft_id(id)?;
    let path = dir.join(format!("{id}.clearform.draft.json"));
    if !path.exists() {
        return Ok(None);
    }
    Ok(Some(fs::read_to_string(path)?))
}

pub fn delete_draft_in_dir(dir: &Path, id: &str) -> Result<(), StorageError> {
    validate_draft_id(id)?;
    let path = dir.join(format!("{id}.clearform.draft.json"));
    secure_delete_file(&path)
}

pub fn list_drafts_in_dir(dir: &Path) -> Result<Vec<DraftSummary>, StorageError> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            if let Some(id) = name.strip_suffix(".clearform.draft.json") {
                let meta = entry.metadata()?;
                let modified_epoch_ms = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                out.push(DraftSummary {
                    id: id.to_string(),
                    path: path.to_string_lossy().to_string(),
                    size_bytes: meta.len(),
                    modified_epoch_ms,
                });
            }
        }
    }
    out.sort_by(|a, b| b.modified_epoch_ms.cmp(&a.modified_epoch_ms));
    Ok(out)
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn atomic_write_and_secure_delete_work() {
        let tmp = tempdir().unwrap();
        let file = tmp.path().join("project.clearform.json");
        atomic_write_bytes(&file, b"{\"version\":1}").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "{\"version\":1}");

        // Overwrite existing file cleanly
        atomic_write_bytes(&file, b"{\"version\":2}").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "{\"version\":2}");

        secure_delete_file(&file).unwrap();
        assert!(!file.exists());
    }

    #[test]
    fn draft_lifecycle_and_traversal_guard() {
        let tmp = tempdir().unwrap();
        assert!(validate_draft_id("../evil").is_err());
        assert!(validate_draft_id("a/b").is_err());
        assert!(validate_draft_id("doc_123-abc").is_ok());

        save_draft_in_dir(tmp.path(), "doc_123", "{\"draft\":true}").unwrap();
        let loaded = load_draft_in_dir(tmp.path(), "doc_123").unwrap();
        assert_eq!(loaded.as_deref(), Some("{\"draft\":true}"));

        let list = list_drafts_in_dir(tmp.path()).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "doc_123");

        delete_draft_in_dir(tmp.path(), "doc_123").unwrap();
        assert!(load_draft_in_dir(tmp.path(), "doc_123").unwrap().is_none());
    }
}
