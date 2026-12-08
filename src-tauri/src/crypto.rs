use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use zeroize::Zeroizing;

const ENVELOPE_FORMAT: &str = "clearform-aes256gcm-argon2id-v1";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;

#[derive(Debug, Error)]
pub enum CryptoError {
    #[error("Passphrase must be at least 8 characters long")]
    WeakPassphrase,
    #[error("Key derivation failed: {0}")]
    KeyDerivation(String),
    #[error("Encryption failed")]
    EncryptionFailed,
    #[error("Decryption failed — incorrect passphrase or corrupted project file")]
    DecryptionFailed,
    #[error("Invalid encrypted envelope format: {0}")]
    InvalidEnvelope(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptedEnvelope {
    pub format: String,
    pub kdf: String,
    pub mem_kib: u32,
    pub iterations: u32,
    pub parallelism: u32,
    pub salt_b64: String,
    pub nonce_b64: String,
    pub ciphertext_b64: String,
}

fn derive_key(
    passphrase: &str,
    salt: &[u8],
    mem_kib: u32,
    iterations: u32,
    parallelism: u32,
) -> Result<Zeroizing<[u8; 32]>, CryptoError> {
    let params = Params::new(mem_kib, iterations, parallelism, Some(32))
        .map_err(|e| CryptoError::KeyDerivation(e.to_string()))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0u8; 32]);
    argon2
        .hash_password_into(passphrase.as_bytes(), salt, &mut *key)
        .map_err(|e| CryptoError::KeyDerivation(e.to_string()))?;
    Ok(key)
}

/// Encrypts UTF-8 project JSON using Argon2id + AES-256-GCM.
pub fn encrypt_json(plaintext: &str, passphrase: &str) -> Result<String, CryptoError> {
    if passphrase.chars().count() < 8 {
        return Err(CryptoError::WeakPassphrase);
    }

    let mem_kib = 32_768; // 32 MiB — strong while responsive on older accessibility laptops
    let iterations = 3;
    let parallelism = 1;

    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rand::thread_rng().fill_bytes(&mut salt);
    rand::thread_rng().fill_bytes(&mut nonce_bytes);

    let key = derive_key(passphrase, &salt, mem_kib, iterations, parallelism)?;
    let cipher = Aes256Gcm::new_from_slice(&*key).map_err(|_| CryptoError::EncryptionFailed)?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|_| CryptoError::EncryptionFailed)?;

    let envelope = EncryptedEnvelope {
        format: ENVELOPE_FORMAT.to_string(),
        kdf: "argon2id".to_string(),
        mem_kib,
        iterations,
        parallelism,
        salt_b64: BASE64.encode(salt),
        nonce_b64: BASE64.encode(nonce_bytes),
        ciphertext_b64: BASE64.encode(ciphertext),
    };

    serde_json::to_string_pretty(&envelope)
        .map_err(|e| CryptoError::InvalidEnvelope(e.to_string()))
}

/// Decrypts an encrypted ClearForm envelope JSON back to plaintext UTF-8 JSON.
pub fn decrypt_json(envelope_json: &str, passphrase: &str) -> Result<String, CryptoError> {
    let envelope: EncryptedEnvelope = serde_json::from_str(envelope_json)
        .map_err(|e| CryptoError::InvalidEnvelope(e.to_string()))?;

    if envelope.format != ENVELOPE_FORMAT {
        return Err(CryptoError::InvalidEnvelope(format!(
            "Unsupported format {}",
            envelope.format
        )));
    }

    let salt = BASE64
        .decode(&envelope.salt_b64)
        .map_err(|e| CryptoError::InvalidEnvelope(e.to_string()))?;
    let nonce_bytes = BASE64
        .decode(&envelope.nonce_b64)
        .map_err(|e| CryptoError::InvalidEnvelope(e.to_string()))?;
    let ciphertext = BASE64
        .decode(&envelope.ciphertext_b64)
        .map_err(|e| CryptoError::InvalidEnvelope(e.to_string()))?;

    if nonce_bytes.len() != NONCE_LEN {
        return Err(CryptoError::InvalidEnvelope("Invalid nonce length".into()));
    }

    let key = derive_key(
        passphrase,
        &salt,
        envelope.mem_kib,
        envelope.iterations,
        envelope.parallelism,
    )?;
    let cipher = Aes256Gcm::new_from_slice(&*key).map_err(|_| CryptoError::DecryptionFailed)?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let plaintext = cipher
        .decrypt(nonce, ciphertext.as_ref())
        .map_err(|_| CryptoError::DecryptionFailed)?;

    String::from_utf8(plaintext).map_err(|_| CryptoError::DecryptionFailed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_encrypt_decrypt_succeeds() {
        let secret_project = r#"{"donorName":"Fictional Person","overlays":[{"id":"1"}]}"#;
        let encrypted = encrypt_json(secret_project, "correct-horse-battery").unwrap();
        assert!(!encrypted.contains("Fictional Person"));
        assert!(encrypted.contains(ENVELOPE_FORMAT));

        let decrypted = decrypt_json(&encrypted, "correct-horse-battery").unwrap();
        assert_eq!(decrypted, secret_project);
    }

    #[test]
    fn wrong_passphrase_fails() {
        let encrypted = encrypt_json("{\"hello\":\"world\"}", "strongpass123").unwrap();
        let err = decrypt_json(&encrypted, "wrongpass123").unwrap_err();
        assert!(matches!(err, CryptoError::DecryptionFailed));
    }

    #[test]
    fn weak_passphrase_rejected() {
        let err = encrypt_json("{}", "short").unwrap_err();
        assert!(matches!(err, CryptoError::WeakPassphrase));
    }

    #[test]
    fn tampered_ciphertext_fails() {
        let encrypted = encrypt_json("{\"sensitive\":true}", "strongpass123").unwrap();
        let mut env: EncryptedEnvelope = serde_json::from_str(&encrypted).unwrap();
        let mut bytes = BASE64.decode(&env.ciphertext_b64).unwrap();
        bytes[0] ^= 0xff;
        env.ciphertext_b64 = BASE64.encode(bytes);
        let tampered = serde_json::to_string(&env).unwrap();

        let err = decrypt_json(&tampered, "strongpass123").unwrap_err();
        assert!(matches!(err, CryptoError::DecryptionFailed));
    }
}
