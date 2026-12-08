/**
 * Browser-compatible AES-256-GCM + PBKDF2-SHA256 encryption for ClearForm projects
 * when running in the static Browser Edition (Cloudflare Pages).
 */

const WEB_ENVELOPE_FORMAT = 'clearform-aes256gcm-pbkdf2-v1';

export interface WebEncryptedEnvelope {
  format: typeof WEB_ENVELOPE_FORMAT;
  kdf: 'pbkdf2-sha256';
  iterations: number;
  salt_b64: string;
  nonce_b64: string;
  ciphertext_b64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedEnvelope(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as { format?: string };
    return (
      typeof parsed?.format === 'string' &&
      (parsed.format.startsWith('clearform-aes256gcm-'))
    );
  } catch {
    return false;
  }
}

export async function webEncryptJson(plaintext: string, passphrase: string): Promise<string> {
  if ([...passphrase].length < 8) {
    throw new Error('Passphrase must be at least 8 characters long');
  }
  const iterations = 250_000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);

  const enc = new TextEncoder();
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(nonce) },
    key,
    enc.encode(plaintext)
  );

  const envelope: WebEncryptedEnvelope = {
    format: WEB_ENVELOPE_FORMAT,
    kdf: 'pbkdf2-sha256',
    iterations,
    salt_b64: bytesToBase64(salt),
    nonce_b64: bytesToBase64(nonce),
    ciphertext_b64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function webDecryptJson(envelopeJson: string, passphrase: string): Promise<string> {
  const envelope = JSON.parse(envelopeJson) as Partial<WebEncryptedEnvelope>;
  if (envelope.format !== WEB_ENVELOPE_FORMAT) {
    throw new Error(`Unsupported encrypted format: ${String(envelope.format ?? 'unknown')}`);
  }
  if (!envelope.salt_b64 || !envelope.nonce_b64 || !envelope.ciphertext_b64 || !envelope.iterations) {
    throw new Error('Encrypted project file is missing required fields');
  }

  const salt = base64ToBytes(envelope.salt_b64);
  const nonce = base64ToBytes(envelope.nonce_b64);
  const ciphertext = base64ToBytes(envelope.ciphertext_b64);
  const key = await deriveAesKey(passphrase, salt, envelope.iterations);

  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(nonce) },
      key,
      toArrayBuffer(ciphertext)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('Decryption failed — incorrect passphrase or corrupted project file');
  }
}

export async function computeSha256Hex(data: Uint8Array): Promise<string> {
  const hashBuf = await crypto.subtle.digest('SHA-256', toArrayBuffer(data));
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
