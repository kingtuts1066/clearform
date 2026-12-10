import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, AlertTriangle, Trash2, Download, Cpu } from 'lucide-react';
import { AI_PROVIDER_PRESETS, useSettingsStore } from '../state/settingsStore';
import { discoverModels, isBuiltInBrowserAi } from '../ai/client';
import {
  BUILTIN_BROWSER_MODELS,
  browserLlm,
  type BrowserLlmProgress,
} from '../ai/browserLlmClient';
import { isLoopbackEndpoint, platform, type PlatformDraftInfo } from '../platform/adapter';
import { listLocalTtsVoices } from '../speech/tts';
import type { AiSettings, SpeechSettings, ThemeId } from '../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onRestoreDraft: (draftId: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose, onRestoreDraft }) => {
  const [tab, setTab] = useState<'a11y' | 'ai' | 'speech' | 'drafts'>('a11y');
  const [models, setModels] = useState<string[]>([]);
  const [modelStatus, setModelStatus] = useState('');
  const [drafts, setDrafts] = useState<PlatformDraftInfo[]>([]);
  const [browserAiProgress, setBrowserAiProgress] = useState<BrowserLlmProgress>(
    browserLlm.getProgress()
  );

  const accessibility = useSettingsStore((s) => s.accessibility);
  const ai = useSettingsStore((s) => s.ai);
  const speech = useSettingsStore((s) => s.speech);
  const updateAccessibility = useSettingsStore((s) => s.updateAccessibility);
  const updateAi = useSettingsStore((s) => s.updateAi);
  const applyAiPreset = useSettingsStore((s) => s.applyAiPreset);
  const updateSpeech = useSettingsStore((s) => s.updateSpeech);

  useEffect(() => {
    return browserLlm.subscribe(setBrowserAiProgress);
  }, []);

  useEffect(() => {
    if (open && tab === 'drafts') {
      platform.listDrafts().then(setDrafts).catch(() => setDrafts([]));
    }
  }, [open, tab]);

  if (!open) return null;

  const usingBuiltinAi = isBuiltInBrowserAi(ai);
  const aiIsLocal = usingBuiltinAi || isLoopbackEndpoint(ai.baseUrl);
  const voices = listLocalTtsVoices();

  const handleDiscoverModels = async () => {
    setModelStatus('Checking local endpoint…');
    try {
      const list = await discoverModels(ai);
      setModels(list);
      if (list.length > 0 && !list.includes(ai.model)) {
        updateAi({ model: list[0] });
      }
      setModelStatus(list.length > 0 ? `Found ${list.length} model(s).` : 'Connected, no models returned.');
    } catch (err) {
      setModelStatus(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="modal-dialog">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="settings-title" style={{ margin: 0 }}>
            ClearForm Settings
          </h2>
          <button type="button" className="btn btn-compact" onClick={onClose}>
            Done
          </button>
        </div>

        <div className="panel-tabs" role="tablist">
          <button type="button" role="tab" className="panel-tab" aria-selected={tab === 'a11y'} onClick={() => setTab('a11y')}>
            Accessibility
          </button>
          <button type="button" role="tab" className="panel-tab" aria-selected={tab === 'ai'} onClick={() => setTab('ai')}>
            Local AI
          </button>
          <button type="button" role="tab" className="panel-tab" aria-selected={tab === 'speech'} onClick={() => setTab('speech')}>
            Voice &amp; Speech
          </button>
          <button type="button" role="tab" className="panel-tab" aria-selected={tab === 'drafts'} onClick={() => setTab('drafts')}>
            Recovery Drafts
          </button>
        </div>

        {tab === 'a11y' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div>
              <label htmlFor="set-theme" className="field-label">
                Theme &amp; Contrast
              </label>
              <select
                id="set-theme"
                className="select"
                value={accessibility.theme}
                onChange={(e) => updateAccessibility({ theme: e.target.value as ThemeId })}
              >
                <option value="light">Light (WCAG AA)</option>
                <option value="dark">Dark (WCAG AA)</option>
                <option value="high-contrast-light">High-Contrast Light</option>
                <option value="high-contrast-dark">High-Contrast Dark</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-scale" className="field-label">
                Interface Size Scaling: {Math.round(accessibility.uiScale * 100)}%
              </label>
              <input
                id="set-scale"
                type="range"
                min={1}
                max={1.75}
                step={0.125}
                value={accessibility.uiScale}
                onChange={(e) => updateAccessibility({ uiScale: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label htmlFor="set-font" className="field-label">
                Readable Interface Font
              </label>
              <select
                id="set-font"
                className="select"
                value={accessibility.readableFont}
                onChange={(e) =>
                  updateAccessibility({ readableFont: e.target.value as 'system' | 'hyperlegible' })
                }
              >
                <option value="system">System Accessible Sans</option>
                <option value="hyperlegible">High-Legibility Wide-Spaced</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-nudge" className="field-label">
                Tremor-Friendly Nudge Step ({accessibility.tremorNudgeStepPt} PDF points)
              </label>
              <input
                id="set-nudge"
                type="number"
                min={1}
                max={20}
                className="input"
                value={accessibility.tremorNudgeStepPt}
                onChange={(e) =>
                  updateAccessibility({ tremorNudgeStepPt: Math.max(1, Number(e.target.value) || 4) })
                }
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="checkbox"
                checked={accessibility.largeTargets}
                onChange={(e) => updateAccessibility({ largeTargets: e.target.checked })}
                style={{ width: 22, height: 22 }}
              />
              Use extra-large 48px+ clickable buttons (recommended for tremors / motor difficulty)
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="checkbox"
                checked={accessibility.confirmDestructive}
                onChange={(e) => updateAccessibility({ confirmDestructive: e.target.checked })}
                style={{ width: 22, height: 22 }}
              />
              Ask confirmation before deleting fields (protects against accidental clicks)
            </label>
          </div>
        )}

        {tab === 'ai' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={ai.enabled}
                onChange={(e) => updateAi({ enabled: e.target.checked })}
                style={{ width: 22, height: 22 }}
              />
              Enable optional AI Assistant (ClearForm works 100% offline even when disabled)
            </label>

            <div>
              <label htmlFor="ai-preset" className="field-label">
                Inference Backend Preset
              </label>
              <select
                id="ai-preset"
                className="select"
                value={ai.providerPreset}
                onChange={(e) => applyAiPreset(e.target.value as AiSettings['providerPreset'])}
              >
                {Object.entries(AI_PROVIDER_PRESETS).map(([key, cfg]) => (
                  <option key={key} value={key}>
                    {cfg.label}
                  </option>
                ))}
              </select>
              <p style={{ margin: '0.3rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {AI_PROVIDER_PRESETS[ai.providerPreset].hint}
              </p>
            </div>

            {usingBuiltinAi ? (
              <div className="card card-subtle" style={{ borderColor: 'var(--success)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ color: 'var(--success)' }}>
                    <Cpu size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 6 }} />
                    100% On-Device Browser AI (Zero Setup)
                  </strong>
                  {browserAiProgress.backend && (
                    <span className="badge badge-success">
                      {browserAiProgress.backend.toUpperCase()}
                    </span>
                  )}
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  No Ollama, no PowerShell, and no external server needed. ClearForm downloads a
                  compact open-source model once into your browser cache and runs it privately on
                  your own device — your forms never leave your computer.
                </p>

                <div>
                  <label htmlFor="builtin-model-select" className="field-label">
                    Choose On-Device Model
                  </label>
                  <select
                    id="builtin-model-select"
                    className="select"
                    value={ai.browserModelId || BUILTIN_BROWSER_MODELS[0].id}
                    onChange={(e) => updateAi({ browserModelId: e.target.value })}
                  >
                    {BUILTIN_BROWSER_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.sizeHint})
                      </option>
                    ))}
                  </select>
                  <p style={{ margin: '0.3rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {BUILTIN_BROWSER_MODELS.find((m) => m.id === ai.browserModelId)?.description ??
                      BUILTIN_BROWSER_MODELS[0].description}
                  </p>
                </div>

                {/* Live Download / Ready Progress */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    Status: {browserAiProgress.status}
                    {browserAiProgress.state === 'loading'
                      ? ` (${Math.round(browserAiProgress.progress * 100)}%)`
                      : ''}
                  </div>
                  {browserAiProgress.state === 'loading' && (
                    <div
                      role="progressbar"
                      aria-valuenow={Math.round(browserAiProgress.progress * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      style={{
                        height: 10,
                        borderRadius: 999,
                        background: 'var(--bg-panel)',
                        border: '1px solid var(--border-color)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.round(browserAiProgress.progress * 100)}%`,
                          height: '100%',
                          background: 'var(--accent)',
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-compact btn-primary"
                    disabled={browserAiProgress.state === 'loading' || browserAiProgress.state === 'generating'}
                    onClick={() => {
                      void browserLlm
                        .preload(ai.browserModelId || BUILTIN_BROWSER_MODELS[0].id)
                        .catch(() => {});
                    }}
                  >
                    <Download size={15} aria-hidden="true" />
                    {browserAiProgress.state === 'ready'
                      ? 'Model Ready (Cached Locally)'
                      : browserAiProgress.state === 'loading'
                        ? 'Downloading…'
                        : 'Download & Prepare Model Now'}
                  </button>
                  {browserAiProgress.state === 'ready' && (
                    <button
                      type="button"
                      className="btn btn-compact"
                      onClick={() => {
                        void browserLlm.unload();
                      }}
                    >
                      Unload from Memory
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="ai-url" className="field-label">
                    OpenAI-Compatible Base URL
                  </label>
                  <input
                    id="ai-url"
                    className="input"
                    value={ai.baseUrl}
                    onChange={(e) => updateAi({ baseUrl: e.target.value })}
                  />
                  <div style={{ marginTop: 6, fontSize: '0.82rem' }}>
                    {aiIsLocal ? (
                      <span style={{ color: 'var(--success)', fontWeight: 700 }}>
                        <ShieldCheck size={16} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Local loopback address — document data never leaves this device.
                      </span>
                    ) : (
                      <div
                        className="card card-subtle"
                        style={{ borderColor: 'var(--warning)', background: 'var(--warning-soft)' }}
                      >
                        <strong style={{ color: 'var(--warning)' }}>
                          <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                          External Network Endpoint Detected
                        </strong>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <input
                            type="checkbox"
                            checked={ai.allowExternalEndpoint}
                            onChange={(e) => updateAi({ allowExternalEndpoint: e.target.checked })}
                            style={{ width: 20, height: 20 }}
                          />
                          I explicitly consent to send document excerpts to this non-local server.
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.5rem', alignItems: 'end' }}>
                  <div>
                    <label htmlFor="ai-model" className="field-label">
                      Model Name
                    </label>
                    <input
                      id="ai-model"
                      className="input"
                      value={ai.model}
                      onChange={(e) => updateAi({ model: e.target.value })}
                      list="discovered-models-list"
                    />
                    <datalist id="discovered-models-list">
                      {models.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                  <button type="button" className="btn" onClick={handleDiscoverModels}>
                    <RefreshCw size={16} />
                    Check &amp; List Models
                  </button>
                </div>
                {modelStatus && <p style={{ margin: 0, fontSize: '0.82rem' }}>{modelStatus}</p>}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <div>
                    <label htmlFor="ai-ctx" className="field-label">
                      Context Length (tokens)
                    </label>
                    <input
                      id="ai-ctx"
                      type="number"
                      min={2048}
                      max={131072}
                      className="input"
                      value={ai.contextLength}
                      onChange={(e) => updateAi({ contextLength: Number(e.target.value) || 8192 })}
                    />
                  </div>
                  <div>
                    <label htmlFor="ai-key" className="field-label">
                      Optional Auth Token / API Key
                    </label>
                    <input
                      id="ai-key"
                      type="password"
                      className="input"
                      value={ai.apiKey}
                      placeholder="Leave blank for local Ollama"
                      onChange={(e) => updateAi({ apiKey: e.target.value })}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'speech' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div>
              <label htmlFor="stt-engine" className="field-label">
                Speech-to-Text Engine
              </label>
              <select
                id="stt-engine"
                className="select"
                value={speech.sttEngine}
                onChange={(e) =>
                  updateSpeech({ sttEngine: e.target.value as SpeechSettings['sttEngine'] })
                }
              >
                <option value="local-whisper-http">Local Whisper HTTP Server (whisper.cpp / Faster-Whisper)</option>
                <option value="local-whisper-cli">Local Whisper CLI Binary (Desktop Edition)</option>
                <option value="browser-speech">OS / Browser Speech Recognition (may use OS cloud service)</option>
              </select>
            </div>

            {speech.sttEngine === 'local-whisper-http' && (
              <div>
                <label htmlFor="whisper-url" className="field-label">
                  Local Whisper Server URL
                </label>
                <input
                  id="whisper-url"
                  className="input"
                  value={speech.whisperEndpointUrl}
                  onChange={(e) => updateSpeech({ whisperEndpointUrl: e.target.value })}
                />
              </div>
            )}

            {speech.sttEngine === 'local-whisper-cli' && (
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <div>
                  <label htmlFor="whisper-bin" className="field-label">
                    whisper-cli Binary Path
                  </label>
                  <input
                    id="whisper-bin"
                    className="input"
                    placeholder="e.g., C:\tools\whisper\whisper-cli.exe or /opt/homebrew/bin/whisper-cli"
                    value={speech.whisperCliPath}
                    onChange={(e) => updateSpeech({ whisperCliPath: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="whisper-model-path" className="field-label">
                    GGML Whisper Model File Path
                  </label>
                  <input
                    id="whisper-model-path"
                    className="input"
                    placeholder="e.g., C:\tools\whisper\ggml-base.bin"
                    value={speech.whisperModelPath}
                    onChange={(e) => updateSpeech({ whisperModelPath: e.target.value })}
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="tts-rate" className="field-label">
                Read-Aloud Speed: {speech.ttsRate.toFixed(2)}x
              </label>
              <input
                id="tts-rate"
                type="range"
                min={0.6}
                max={1.4}
                step={0.05}
                value={speech.ttsRate}
                onChange={(e) => updateSpeech({ ttsRate: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>

            {voices.length > 0 && (
              <div>
                <label htmlFor="tts-voice" className="field-label">
                  Local Read-Aloud Voice
                </label>
                <select
                  id="tts-voice"
                  className="select"
                  value={speech.ttsVoiceName}
                  onChange={(e) => updateSpeech({ ttsVoiceName: e.target.value })}
                >
                  <option value="">System Default Voice</option>
                  {voices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {tab === 'drafts' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              ClearForm automatically saves local recovery drafts so work is never lost after an
              accidental close or power interruption. Deleting a draft on Desktop securely overwrites
              the file with zeros before removing it.
            </p>
            {drafts.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                No saved local recovery drafts found.
              </p>
            ) : (
              drafts.map((d) => (
                <div
                  key={d.id}
                  className="card card-subtle"
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div style={{ fontSize: '0.84rem' }}>
                    <strong>{d.id}</strong>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {new Date(d.modifiedEpochMs).toLocaleString()} · {(d.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-compact btn-primary"
                      onClick={() => {
                        onRestoreDraft(d.id);
                        onClose();
                      }}
                    >
                      Restore Overlays
                    </button>
                    <button
                      type="button"
                      className="btn btn-compact btn-danger"
                      onClick={async () => {
                        await platform.deleteDraft(d.id);
                        setDrafts((prev) => prev.filter((x) => x.id !== d.id));
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
