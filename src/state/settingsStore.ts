import { create } from 'zustand';
import type { AccessibilitySettings, AiSettings, SpeechSettings } from '../types';
import { BUILTIN_BROWSER_MODELS } from '../ai/browserLlmClient';

const SETTINGS_STORAGE_KEY = 'clearform_settings_v1';

export const AI_PROVIDER_PRESETS: Record<
  AiSettings['providerPreset'],
  { label: string; baseUrl: string; defaultModel: string; hint: string }
> = {
  'browser-builtin': {
    label: 'Built-In Browser AI (No Install Required — Recommended)',
    baseUrl: 'browser://local-webgpu-wasm',
    defaultModel: BUILTIN_BROWSER_MODELS[0].id,
    hint: 'Runs 100% locally inside your browser (WebGPU or CPU fallback). Zero setup, zero CORS issues, and your document data never leaves your device.',
  },
  ollama: {
    label: 'Ollama (Local Server)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    hint: 'Desktop app connects automatically. In a web browser, allow ClearForm in Ollama first — in Windows PowerShell: [Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS","https://clear-form.uk,http://localhost:*","User") then restart Ollama.',
  },
  lmstudio: {
    label: 'LM Studio (Local Server)',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    hint: 'Turn on Local Server and switch on "Enable CORS" inside LM Studio Developer settings (no terminal needed).',
  },
  llamacpp: {
    label: 'llama.cpp Server (Local)',
    baseUrl: 'http://localhost:8080/v1',
    defaultModel: 'default',
    hint: 'Start llama-server with --port 8080.',
  },
  wici: {
    label: 'WiCi Infer (Local)',
    baseUrl: 'http://localhost:8000/v1',
    defaultModel: 'default',
    hint: 'Configure the local WiCi Infer OpenAI-compatible port.',
  },
  custom: {
    label: 'Custom OpenAI-Compatible Endpoint',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: '',
    hint: 'Local loopback endpoints work offline. Non-local endpoints require explicit privacy opt-in.',
  },
};

export interface SettingsState {
  accessibility: AccessibilitySettings;
  ai: AiSettings;
  speech: SpeechSettings;
  updateAccessibility: (patch: Partial<AccessibilitySettings>) => void;
  updateAi: (patch: Partial<AiSettings>) => void;
  applyAiPreset: (preset: AiSettings['providerPreset']) => void;
  updateSpeech: (patch: Partial<SpeechSettings>) => void;
  acceptDisclaimer: () => void;
  resetDefaults: () => void;
}

const DEFAULT_ACCESSIBILITY: AccessibilitySettings = {
  theme: 'light',
  uiScale: 1.0,
  readableFont: 'system',
  largeTargets: true,
  confirmDestructive: true,
  tremorNudgeStepPt: 4,
  reduceMotion: false,
  disclaimerAccepted: false,
};

const DEFAULT_AI: AiSettings = {
  enabled: true,
  providerPreset: 'browser-builtin',
  baseUrl: 'http://localhost:11434/v1',
  model: 'llama3.2',
  browserModelId: BUILTIN_BROWSER_MODELS[0].id,
  contextLength: 4096,
  apiKey: '',
  allowExternalEndpoint: false,
};

const DEFAULT_SPEECH: SpeechSettings = {
  sttEngine: 'local-whisper-http',
  whisperEndpointUrl: 'http://localhost:8178/inference',
  whisperModel: 'whisper-1',
  whisperCliPath: '',
  whisperModelPath: '',
  allowExternalWhisper: false,
  ttsEnabled: true,
  ttsRate: 0.95,
  ttsVoiceName: '',
  dictationLanguage: 'en',
  documentLanguage: 'en',
};

function loadPersisted(): {
  accessibility: AccessibilitySettings;
  ai: AiSettings;
  speech: SpeechSettings;
} {
  try {
    if (typeof localStorage === 'undefined') {
      return { accessibility: DEFAULT_ACCESSIBILITY, ai: DEFAULT_AI, speech: DEFAULT_SPEECH };
    }
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { accessibility: DEFAULT_ACCESSIBILITY, ai: DEFAULT_AI, speech: DEFAULT_SPEECH };
    }
    const parsed = JSON.parse(raw) as Partial<{
      accessibility: Partial<AccessibilitySettings>;
      ai: Partial<AiSettings>;
      speech: Partial<SpeechSettings>;
    }>;
    return {
      accessibility: { ...DEFAULT_ACCESSIBILITY, ...(parsed.accessibility ?? {}) },
      ai: { ...DEFAULT_AI, ...(parsed.ai ?? {}) },
      speech: { ...DEFAULT_SPEECH, ...(parsed.speech ?? {}) },
    };
  } catch {
    return { accessibility: DEFAULT_ACCESSIBILITY, ai: DEFAULT_AI, speech: DEFAULT_SPEECH };
  }
}

function persist(state: {
  accessibility: AccessibilitySettings;
  ai: AiSettings;
  speech: SpeechSettings;
}): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const initial = loadPersisted();

export const useSettingsStore = create<SettingsState>((set, get) => ({
  accessibility: initial.accessibility,
  ai: initial.ai,
  speech: initial.speech,

  updateAccessibility: (patch) => {
    const next = { ...get().accessibility, ...patch };
    set({ accessibility: next });
    persist({ accessibility: next, ai: get().ai, speech: get().speech });
  },

  updateAi: (patch) => {
    const next = { ...get().ai, ...patch };
    set({ ai: next });
    persist({ accessibility: get().accessibility, ai: next, speech: get().speech });
  },

  applyAiPreset: (preset) => {
    const cfg = AI_PROVIDER_PRESETS[preset];
    const current = get().ai;
    const next: AiSettings =
      preset === 'browser-builtin'
        ? {
            ...current,
            providerPreset: preset,
            browserModelId: current.browserModelId || BUILTIN_BROWSER_MODELS[0].id,
          }
        : {
            ...current,
            providerPreset: preset,
            baseUrl: cfg.baseUrl,
            model: cfg.defaultModel || current.model,
          };
    set({ ai: next });
    persist({ accessibility: get().accessibility, ai: next, speech: get().speech });
  },

  updateSpeech: (patch) => {
    const next = { ...get().speech, ...patch };
    set({ speech: next });
    persist({ accessibility: get().accessibility, ai: get().ai, speech: next });
  },

  acceptDisclaimer: () => {
    const next = { ...get().accessibility, disclaimerAccepted: true };
    set({ accessibility: next });
    persist({ accessibility: next, ai: get().ai, speech: get().speech });
  },

  resetDefaults: () => {
    set({
      accessibility: { ...DEFAULT_ACCESSIBILITY, disclaimerAccepted: true },
      ai: DEFAULT_AI,
      speech: DEFAULT_SPEECH,
    });
    persist({
      accessibility: { ...DEFAULT_ACCESSIBILITY, disclaimerAccepted: true },
      ai: DEFAULT_AI,
      speech: DEFAULT_SPEECH,
    });
  },
}));
