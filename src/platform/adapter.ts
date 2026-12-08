/**
 * Unified PlatformAdapter that transparently uses:
 * - Rust / Tauri v2 native commands on Windows & macOS Desktop
 * - Pure local Web APIs (IndexedDB, WebCrypto, File/Blob, Fetch) in the Browser Edition
 */
import { idbDeleteDraft, idbListDrafts, idbLoadDraft, idbSaveDraft } from './indexedDb';
import { webDecryptJson, webEncryptJson } from './webCrypto';

export interface PlatformDraftInfo {
  id: string;
  modifiedEpochMs: number;
  sizeBytes: number;
}

export interface ChatRequestPayload {
  baseUrl: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  temperature?: number;
  maxTokens?: number;
  apiKey?: string;
  allowExternal: boolean;
}

export interface ChatResponsePayload {
  content: string;
  model: string;
  isLocal: boolean;
}

export interface WhisperHttpPayload {
  endpointUrl: string;
  wavBase64: string;
  language?: string;
  model?: string;
  apiKey?: string;
  allowExternal: boolean;
}

export interface WhisperCliPayload {
  binaryPath: string;
  modelPath: string;
  wavBase64: string;
  language?: string;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

/**
 * Pure URL loopback check matching the Rust backend's strict privacy policy.
 */
export function isLoopbackEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const platform = {
  isDesktop(): boolean {
    return isTauriRuntime();
  },

  async saveBinaryFile(bytes: Uint8Array, defaultName: string, filterName: string, extensions: string[]): Promise<boolean> {
    if (isTauriRuntime()) {
      const [{ save }, { invoke }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/api/core'),
      ]);
      const targetPath = await save({
        defaultPath: defaultName,
        filters: [{ name: filterName, extensions }],
      });
      if (!targetPath) return false;
      await invoke('write_binary_file', {
        path: targetPath,
        dataBase64: uint8ToBase64(bytes),
      });
      return true;
    }

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    triggerBrowserDownload(new Blob([copy.buffer], { type: 'application/pdf' }), defaultName);
    return true;
  },

  async saveTextFile(content: string, defaultName: string, filterName: string, extensions: string[]): Promise<boolean> {
    if (isTauriRuntime()) {
      const [{ save }, { invoke }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/api/core'),
      ]);
      const targetPath = await save({
        defaultPath: defaultName,
        filters: [{ name: filterName, extensions }],
      });
      if (!targetPath) return false;
      await invoke('write_text_file', { path: targetPath, content });
      return true;
    }

    triggerBrowserDownload(new Blob([content], { type: 'application/json;charset=utf-8' }), defaultName);
    return true;
  },

  async openBinaryFile(filterName: string, extensions: string[]): Promise<{ name: string; bytes: Uint8Array } | null> {
    if (isTauriRuntime()) {
      const [{ open }, { invoke }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/api/core'),
      ]);
      const selected = await open({
        multiple: false,
        filters: [{ name: filterName, extensions }],
      });
      if (!selected || Array.isArray(selected)) return null;
      const b64 = await invoke<string>('read_binary_file', { path: selected });
      const parts = selected.split(/[\\/]/);
      return { name: parts[parts.length - 1] || 'document.pdf', bytes: base64ToUint8(b64) };
    }
    return null; // Browser uses native <input type="file"> directly
  },

  async encryptProject(plaintextJson: string, passphrase: string): Promise<string> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<string>('encrypt_project_json', { plaintext: plaintextJson, passphrase });
    }
    return webEncryptJson(plaintextJson, passphrase);
  },

  async decryptProject(envelopeJson: string, passphrase: string): Promise<string> {
    const parsed = JSON.parse(envelopeJson) as { format?: string };
    if (parsed.format === 'clearform-aes256gcm-argon2id-v1') {
      if (!isTauriRuntime()) {
        throw new Error(
          'This project was encrypted with Desktop Argon2id encryption. Open it in the ClearForm Desktop app to decrypt.'
        );
      }
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<string>('decrypt_project_json', { envelopeJson, passphrase });
    }
    return webDecryptJson(envelopeJson, passphrase);
  },

  async saveDraft(id: string, jsonContent: string): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('save_recovery_draft', { id, jsonContent });
      return;
    }
    try {
      await idbSaveDraft(id, jsonContent);
    } catch {
      localStorage.setItem(`clearform_draft_${id}`, jsonContent);
    }
  },

  async loadDraft(id: string): Promise<string | null> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<string | null>('load_recovery_draft', { id });
    }
    try {
      return await idbLoadDraft(id);
    } catch {
      return localStorage.getItem(`clearform_draft_${id}`);
    }
  },

  async deleteDraft(id: string): Promise<void> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('delete_recovery_draft', { id });
      return;
    }
    try {
      await idbDeleteDraft(id);
    } catch {
      localStorage.removeItem(`clearform_draft_${id}`);
    }
  },

  async listDrafts(): Promise<PlatformDraftInfo[]> {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const raw = await invoke<Array<{ id: string; modified_epoch_ms: number; size_bytes: number }>>(
        'list_recovery_drafts'
      );
      return raw.map((r) => ({
        id: r.id,
        modifiedEpochMs: r.modified_epoch_ms,
        sizeBytes: r.size_bytes,
      }));
    }
    try {
      return await idbListDrafts();
    } catch {
      return [];
    }
  },

  async aiListModels(baseUrl: string, apiKey: string, allowExternal: boolean): Promise<string[]> {
    const isLocal = isLoopbackEndpoint(baseUrl);
    if (!isLocal && !allowExternal) {
      throw new Error(
        `External AI endpoint (${baseUrl}) is blocked by privacy policy until explicitly enabled in Settings.`
      );
    }

    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<string[]>('ai_list_models', {
        request: {
          base_url: baseUrl,
          api_key: apiKey || null,
          allow_external: allowExternal,
        },
      });
    }

    const clean = baseUrl.replace(/\/+$/, '');
    const headers: Record<string, string> = {};
    if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
    const resp = await fetch(`${clean}/models`, { headers });
    if (!resp.ok) {
      throw new Error(`Endpoint returned HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ name?: string }>;
    };
    if (Array.isArray(json.data)) {
      return json.data.map((m) => m.id ?? '').filter(Boolean);
    }
    if (Array.isArray(json.models)) {
      return json.models.map((m) => m.name ?? '').filter(Boolean);
    }
    return [];
  },

  async aiChatCompletion(payload: ChatRequestPayload): Promise<ChatResponsePayload> {
    const isLocal = isLoopbackEndpoint(payload.baseUrl);
    if (!isLocal && !payload.allowExternal) {
      throw new Error(
        `External AI endpoint (${payload.baseUrl}) is blocked by privacy policy until explicitly enabled in Settings.`
      );
    }

    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{ content: string; model: string; is_local: boolean }>(
        'ai_chat_completion',
        {
          request: {
            base_url: payload.baseUrl,
            model: payload.model,
            messages: payload.messages,
            temperature: payload.temperature ?? 0.2,
            max_tokens: payload.maxTokens ?? null,
            api_key: payload.apiKey || null,
            allow_external: payload.allowExternal,
            timeout_secs: 120,
          },
        }
      );
      return { content: res.content, model: res.model, isLocal: res.is_local };
    }

    const clean = payload.baseUrl.replace(/\/+$/, '');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (payload.apiKey?.trim()) headers.Authorization = `Bearer ${payload.apiKey.trim()}`;
    const resp = await fetch(`${clean}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: payload.model,
        messages: payload.messages,
        temperature: payload.temperature ?? 0.2,
        max_tokens: payload.maxTokens,
        stream: false,
      }),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`AI endpoint error (HTTP ${resp.status}): ${txt.slice(0, 300)}`);
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      model?: string;
    };
    return {
      content: json.choices?.[0]?.message?.content ?? '',
      model: json.model ?? payload.model,
      isLocal,
    };
  },

  async whisperTranscribeHttp(payload: WhisperHttpPayload): Promise<{ text: string; engine: string }> {
    const isLocal = isLoopbackEndpoint(payload.endpointUrl);
    if (!isLocal && !payload.allowExternal) {
      throw new Error(
        `External Whisper endpoint (${payload.endpointUrl}) is blocked until explicitly enabled in Settings.`
      );
    }
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<{ text: string; engine: string }>('whisper_transcribe_http', {
        request: {
          endpoint_url: payload.endpointUrl,
          wav_base64: payload.wavBase64,
          language: payload.language ?? null,
          model: payload.model ?? 'whisper-1',
          api_key: payload.apiKey ?? null,
          allow_external: payload.allowExternal,
        },
      });
    }

    const wavBytes = base64ToUint8(payload.wavBase64);
    const wavCopy = new Uint8Array(wavBytes.byteLength);
    wavCopy.set(wavBytes);
    const form = new FormData();
    form.append('file', new Blob([wavCopy.buffer], { type: 'audio/wav' }), 'dictation.wav');
    form.append('model', payload.model ?? 'whisper-1');
    form.append('response_format', 'json');
    if (payload.language && payload.language !== 'auto') {
      form.append('language', payload.language);
    }

    const clean = payload.endpointUrl.replace(/\/+$/, '');
    const url =
      clean.endsWith('/audio/transcriptions') || clean.endsWith('/inference')
        ? clean
        : `${clean}/audio/transcriptions`;
    const headers: Record<string, string> = {};
    if (payload.apiKey?.trim()) headers.Authorization = `Bearer ${payload.apiKey.trim()}`;

    const resp = await fetch(url, { method: 'POST', headers, body: form });
    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`Whisper endpoint HTTP ${resp.status}: ${body.slice(0, 200)}`);
    }
    const json = (await resp.json()) as { text?: string };
    return { text: (json.text ?? '').trim(), engine: 'local-whisper-http' };
  },

  async whisperTranscribeCli(payload: WhisperCliPayload): Promise<{ text: string; engine: string }> {
    if (!isTauriRuntime()) {
      throw new Error('Local Whisper CLI is available in the Desktop edition. Use Local Whisper HTTP or Browser Speech in the web edition.');
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<{ text: string; engine: string }>('whisper_transcribe_cli', {
      request: {
        binary_path: payload.binaryPath,
        model_path: payload.modelPath,
        wav_base64: payload.wavBase64,
        language: payload.language ?? null,
      },
    });
  },
};
