import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  BookOpen,
  Languages,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Upload,
  Trash2,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { useProjectStore } from '../state/projectStore';
import { useSettingsStore } from '../state/settingsStore';
import { askDocumentQuestionWithAi, explainFieldWithAi, isBuiltInBrowserAi } from '../ai/client';
import { browserLlm, type BrowserLlmProgress } from '../ai/browserLlmClient';
import { createGuidanceDocumentFromPages } from '../ai/guidanceIndex';
import { loadPdfDocument, extractPageText } from '../pdf/renderer';
import {
  SUPPORTED_LANGUAGES,
  VerifiedTranslationResult,
  languageNameForCode,
  translateTextForUser,
} from '../speech/translator';
import { speakTextAloud, stopSpeaking } from '../speech/tts';
import type { AiExplanationResult } from '../types';
import { isLoopbackEndpoint } from '../platform/adapter';

interface AiAssistantPanelProps {
  isDictating: boolean;
  dictationStatus: string;
  lastTranscript: string;
  onToggleDictation: () => void;
  explanation: AiExplanationResult | null;
  onSetExplanation: (res: AiExplanationResult | null) => void;
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  isDictating,
  dictationStatus,
  lastTranscript,
  onToggleDictation,
  explanation,
  onSetExplanation,
}) => {
  const guidanceInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [questionInput, setQuestionInput] = useState('');
  const [qaReply, setQaReply] = useState<{
    answer: string;
    citations: Array<{ docName: string; pageNumber: number; sectionHeading: string; quote: string }>;
  } | null>(null);

  // Multilingual state
  const [draftInUserLang, setDraftInUserLang] = useState('');
  const [translationReview, setTranslationReview] = useState<VerifiedTranslationResult | null>(null);
  const [translatedQuestion, setTranslatedQuestion] = useState<string | null>(null);
  const [browserAiProgress, setBrowserAiProgress] = useState<BrowserLlmProgress>(
    browserLlm.getProgress()
  );

  useEffect(() => browserLlm.subscribe(setBrowserAiProgress), []);

  const overlays = useProjectStore((s) => s.overlays);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const currentPage = useProjectStore((s) => s.currentPage);
  const pageTexts = useProjectStore((s) => s.pageTexts);
  const guidanceDocs = useProjectStore((s) => s.guidanceDocs);
  const addGuidanceDoc = useProjectStore((s) => s.addGuidanceDoc);
  const removeGuidanceDoc = useProjectStore((s) => s.removeGuidanceDoc);
  const updateOverlay = useProjectStore((s) => s.updateOverlay);
  const announce = useProjectStore((s) => s.announce);

  const ai = useSettingsStore((s) => s.ai);
  const speech = useSettingsStore((s) => s.speech);
  const updateSpeech = useSettingsStore((s) => s.updateSpeech);

  const selectedField = overlays.find((f) => f.id === selectedFieldId);
  const usingBuiltinAi = isBuiltInBrowserAi(ai);
  const isLocalAi = usingBuiltinAi || isLoopbackEndpoint(ai.baseUrl);

  const handleExplainSelected = async () => {
    if (!selectedField) {
      setErrorMsg('Select a field on the document first to get an explanation.');
      return;
    }
    if (!ai.enabled) {
      setErrorMsg('AI Assistant is disabled in Settings.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await explainFieldWithAi({
        ai,
        field: selectedField,
        pageText: pageTexts[selectedField.pageIndex],
        guidanceDocs,
        targetLanguage: speech.dictationLanguage !== 'auto' ? speech.dictationLanguage : 'en',
      });
      onSetExplanation(res);
      announce(`Received explanation for ${selectedField.label}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await askDocumentQuestionWithAi({
        ai,
        question: questionInput.trim(),
        pageText: pageTexts[currentPage],
        guidanceDocs,
        activeField: selectedField,
      });
      setQaReply({ answer: res.answer, citations: res.citations });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGuidanceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const handle = await loadPdfDocument(bytes);
      const pages: Array<{ pageNumber: number; text: string }> = [];
      for (let i = 0; i < handle.pageCount; i++) {
        const txt = await extractPageText(handle.proxy, i, handle.geometries[i]);
        pages.push({ pageNumber: i + 1, text: txt.fullText });
      }
      await handle.destroy();
      const doc = createGuidanceDocumentFromPages(file.name, pages);
      addGuidanceDoc(doc);
    } catch (err) {
      setErrorMsg(`Failed to index guidance PDF: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleTranslateQuestion = async () => {
    if (!selectedField) {
      setErrorMsg('Select a field first to translate its question.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await translateTextForUser({
        ai,
        text: selectedField.questionText || selectedField.label,
        sourceLanguage: speech.documentLanguage,
        targetLanguage: speech.dictationLanguage === 'auto' ? 'en' : speech.dictationLanguage,
        contextLabel: selectedField.label,
      });
      setTranslatedQuestion(res.translatedText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTranslateAnswerDraft = async () => {
    if (!draftInUserLang.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await translateTextForUser({
        ai,
        text: draftInUserLang.trim(),
        sourceLanguage: speech.dictationLanguage === 'auto' ? 'en' : speech.dictationLanguage,
        targetLanguage: speech.documentLanguage,
        contextLabel: selectedField?.label,
      });
      setTranslationReview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApproveTranslation = () => {
    if (!selectedField || !translationReview) return;
    if (selectedField.kind === 'signature_marker') return;
    updateOverlay(
      selectedField.id,
      {
        value: translationReview.translatedText,
        sourceLanguageDraft: translationReview.originalText,
      },
      true
    );
    announce(`Inserted verified translation into ${selectedField.label}.`);
    setTranslationReview(null);
    setDraftInUserLang('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {/* Voice & Read-Aloud Controls */}
      <div className="card">
        <strong style={{ fontSize: '0.92rem' }}>Voice Dictation &amp; Read Aloud</strong>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <button
            type="button"
            className={`btn btn-compact ${isDictating ? 'btn-danger' : 'btn-primary'}`}
            onClick={onToggleDictation}
          >
            {isDictating ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
            {isDictating ? 'Stop & Transcribe' : 'Start Dictation'}
          </button>
          <button
            type="button"
            className="btn btn-compact"
            onClick={() => {
              const txt = explanation
                ? `${selectedField?.label ?? ''}. ${explanation.plainLanguageExplanation}. ${explanation.formattingSuggestion}`
                : selectedField
                  ? `${selectedField.label}. Current answer: ${selectedField.value || 'empty'}.`
                  : 'Select a form field to read it aloud.';
              speakTextAloud(txt, { rate: speech.ttsRate, voiceName: speech.ttsVoiceName });
            }}
          >
            <Volume2 size={16} aria-hidden="true" />
            Read Aloud
          </button>
          <button type="button" className="btn btn-compact" onClick={stopSpeaking}>
            <VolumeX size={16} aria-hidden="true" />
            Stop
          </button>
        </div>
        {dictationStatus && (
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--accent)', fontWeight: 600 }}>
            {dictationStatus}
          </p>
        )}
        {lastTranscript && (
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Last recognized: “{lastTranscript}”
          </p>
        )}
        <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          Voice commands: “next field”, “previous field”, “explain this field”, “read question”,
          “tick box”, “clear field”, “undo”.
        </p>
      </div>

      {/* Local AI Field Assistant */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <strong style={{ fontSize: '0.92rem' }}>
            <Sparkles size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 5 }} />
            AI Document Assistant
          </strong>
          <span className={`badge ${isLocalAi ? 'badge-success' : 'badge-warning'}`}>
            {usingBuiltinAi ? 'Built-In On-Device AI' : isLocalAi ? 'Local Endpoint' : 'External Endpoint'}
          </span>
        </div>

        {usingBuiltinAi &&
          (browserAiProgress.state === 'loading' || browserAiProgress.state === 'generating') && (
            <div className="card card-subtle" style={{ fontSize: '0.82rem' }}>
              <strong>
                {browserAiProgress.status}
                {browserAiProgress.state === 'loading'
                  ? ` (${Math.round(browserAiProgress.progress * 100)}%)`
                  : ''}
              </strong>
              {browserAiProgress.state === 'loading' && (
                <div
                  role="progressbar"
                  aria-valuenow={Math.round(browserAiProgress.progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    height: 8,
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
                    }}
                  />
                </div>
              )}
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                First-time model download is cached locally — future visits start instantly offline.
              </span>
            </div>
          )}

        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !selectedField || !ai.enabled}
          onClick={handleExplainSelected}
        >
          <Sparkles size={17} aria-hidden="true" />
          {busy ? 'Thinking locally…' : 'Explain Selected Field in Plain Language'}
        </button>

        {errorMsg && (
          <div
            role="alert"
            className="card card-subtle"
            style={{ borderColor: 'var(--danger)', background: 'var(--danger-soft)', fontSize: '0.84rem' }}
          >
            <strong style={{ color: 'var(--danger)' }}>
              <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Notice:
            </strong>{' '}
            {errorMsg}
          </div>
        )}

        {explanation && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div className="card card-subtle">
              <span className="badge">AI Interpretation (Verify Independently — Not Legal Advice)</span>
              <p style={{ margin: 0, fontSize: '0.88rem' }}>{explanation.plainLanguageExplanation}</p>
              <p style={{ margin: 0, fontSize: '0.84rem' }}>
                <strong>What to provide:</strong> {explanation.requiredInformation}
              </p>
              <p style={{ margin: 0, fontSize: '0.84rem' }}>
                <strong>Suggested format:</strong> {explanation.formattingSuggestion}
              </p>
              {explanation.exampleAnswer && (
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  <strong>Fictional example:</strong> {explanation.exampleAnswer}
                </p>
              )}
            </div>

            {explanation.officialGuidanceQuotes.length > 0 && (
              <div className="card" style={{ borderColor: 'var(--success)' }}>
                <span className="badge badge-success">Official Supporting Guidance</span>
                {explanation.officialGuidanceQuotes.map((q, idx) => (
                  <div key={idx} style={{ fontSize: '0.82rem' }}>
                    <strong>
                      {q.docName} — Page {q.pageNumber} ({q.sectionHeading})
                    </strong>
                    <p style={{ margin: '0.2rem 0 0' }}>{q.quote}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleAskQuestion} style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <label htmlFor="ai-question" className="field-label">
            Ask a question about this document or guidance
          </label>
          <textarea
            id="ai-question"
            className="textarea"
            style={{ minHeight: 68 }}
            placeholder="e.g., Who is allowed to act as a witness on this page?"
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
          />
          <button type="submit" className="btn btn-compact" disabled={busy || !ai.enabled || !questionInput.trim()}>
            Ask Local AI
          </button>
        </form>

        {qaReply && (
          <div className="card card-subtle" style={{ fontSize: '0.85rem' }}>
            <span className="badge">AI Response (Not Legal Advice)</span>
            <div style={{ whiteSpace: 'pre-wrap' }}>{qaReply.answer}</div>
            {qaReply.citations.length > 0 && (
              <div style={{ marginTop: 4, borderTop: '1px solid var(--border-color)', paddingTop: 6 }}>
                <strong>Referenced Guidance:</strong>
                {qaReply.citations.map((c, i) => (
                  <div key={i} style={{ fontSize: '0.78rem', marginTop: 3 }}>
                    • {c.docName}, Page {c.pageNumber} — {c.sectionHeading}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Supporting Official Guidance Documents */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '0.92rem' }}>
            <BookOpen size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Supporting Guidance Docs ({guidanceDocs.length})
          </strong>
          <button
            type="button"
            className="btn btn-compact"
            onClick={() => guidanceInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            Add PDF
          </button>
          <input
            ref={guidanceInputRef}
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={handleGuidanceFile}
          />
        </div>
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Load official government guidance booklets so the AI can cite exact pages and sections.
        </p>
        {guidanceDocs.map((doc) => (
          <div
            key={doc.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 6,
              padding: '0.4rem 0.55rem',
              background: 'var(--bg-subtle)',
              borderRadius: 6,
              fontSize: '0.82rem',
            }}
          >
            <span>
              <strong>{doc.name}</strong> ({doc.pageCount}p, {doc.chunks.length} sections)
            </span>
            <button
              type="button"
              className="btn btn-compact btn-danger"
              aria-label={`Remove guidance document ${doc.name}`}
              onClick={() => removeGuidanceDoc(doc.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      {/* Multilingual Translation & Verification */}
      <div className="card">
        <strong style={{ fontSize: '0.92rem' }}>
          <Languages size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Multilingual Helper
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
          <div>
            <label htmlFor="lang-user" className="field-label">
              Your Language
            </label>
            <select
              id="lang-user"
              className="select"
              value={speech.dictationLanguage}
              onChange={(e) => updateSpeech({ dictationLanguage: e.target.value })}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lang-doc" className="field-label">
              Document Language
            </label>
            <select
              id="lang-doc"
              className="select"
              value={speech.documentLanguage}
              onChange={(e) => updateSpeech({ documentLanguage: e.target.value })}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-compact"
          disabled={busy || !selectedField || !ai.enabled}
          onClick={handleTranslateQuestion}
        >
          Translate Selected Question to {languageNameForCode(speech.dictationLanguage)}
        </button>

        {translatedQuestion && (
          <div className="card card-subtle" style={{ fontSize: '0.84rem' }}>
            <div>
              <strong>Original:</strong> {selectedField?.label}
            </div>
            <div>
              <strong>Translated:</strong> {translatedQuestion}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="ml-answer" className="field-label">
            Type/dictate answer in your language, then verify translation:
          </label>
          <textarea
            id="ml-answer"
            className="textarea"
            style={{ minHeight: 62 }}
            value={draftInUserLang}
            onChange={(e) => setDraftInUserLang(e.target.value)}
            placeholder="Write your answer in your preferred language..."
          />
          <button
            type="button"
            className="btn btn-compact"
            style={{ marginTop: 6 }}
            disabled={busy || !draftInUserLang.trim() || !ai.enabled}
            onClick={handleTranslateAnswerDraft}
          >
            Translate to {languageNameForCode(speech.documentLanguage)} for Review
          </button>
        </div>

        {translationReview && (
          <div className="card" style={{ borderColor: 'var(--accent)', fontSize: '0.84rem' }}>
            <strong>Review Translation Before Inserting</strong>
            <div>
              <strong>Your text:</strong> {translationReview.originalText}
            </div>
            <div>
              <strong>Document language:</strong> {translationReview.translatedText}
            </div>
            {translationReview.backTranslation && (
              <div>
                <strong>Meaning check (back-translation):</strong> {translationReview.backTranslation}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-compact btn-primary"
                disabled={!selectedField || selectedField.kind === 'signature_marker'}
                onClick={handleApproveTranslation}
              >
                <Check size={15} aria-hidden="true" />
                Approve &amp; Insert into Field
              </button>
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => setTranslationReview(null)}
              >
                Discard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
