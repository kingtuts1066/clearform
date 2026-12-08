import { create } from 'zustand';
import type { AccessibilitySettings, AiSettings, SpeechSettings } from '../types';

const SETTINGS_STORAGE_KEY = 'clearform_settings_v1';

export const AI_PROVIDER_PRESETS: Record<
  AiSettings['providerPreset'],
  { label: string; baseUrl: string; defaultModel: string; hint: string }
> = {
  ollama: {
    label: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    hint: 'Runs locally via Ollama. In the browser edition, start Ollama with OLLAMA_ORIGINS=* if CORS blocks requests.',
  },
  lmstudio: {
    label: 'LM Studio (Local)',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    hint: 'Enable Local Server and CORS inside LM Studio Developer tab.',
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
  providerPreset: 'ollama',
  baseUrl: 'http://localhost:11434/v1',
  model: 'llama3.2',
  contextLength: 8192,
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
    const next: AiSettings = {
      ...get().ai,
      providerPreset: preset,
      baseUrl: cfg.baseUrl,
      model: cfg.defaultModel || get().ai.model,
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
