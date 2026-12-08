import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  MicOff,
  Volume2,
  Sparkles,
  LayoutPanelLeft,
  PenTool,
} from 'lucide-react';
import { useProjectStore } from '../state/projectStore';
import { useSettingsStore } from '../state/settingsStore';
import { renderPdfPageToCanvas } from '../pdf/renderer';
import { visualRectToScreenRect } from '../pdf/coordinates';
import { matchGuidanceForField } from '../guidance/matcher';
import { speakTextAloud } from '../speech/tts';
import type { AiExplanationResult } from '../types';

interface GuidedModeViewProps {
  pdfProxy: PDFDocumentProxy | null;
  isDictating: boolean;
  onToggleDictation: () => void;
  explanation: AiExplanationResult | null;
  onExplainCurrent: () => void;
  onExitGuidedMode: () => void;
}

export const GuidedModeView: React.FC<GuidedModeViewProps> = ({
  pdfProxy,
  isDictating,
  onToggleDictation,
  explanation,
  onExplainCurrent,
  onExitGuidedMode,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewScale = 0.85;

  const overlays = useProjectStore((s) => s.overlays);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const guidanceDocs = useProjectStore((s) => s.guidanceDocs);
  const selectField = useProjectStore((s) => s.selectField);
  const setCurrentPage = useProjectStore((s) => s.setCurrentPage);
  const updateOverlay = useProjectStore((s) => s.updateOverlay);

  const speech = useSettingsStore((s) => s.speech);
  const aiEnabled = useSettingsStore((s) => s.ai.enabled);

  const currentIdx = Math.max(
    0,
    overlays.findIndex((o) => o.id === selectedFieldId)
  );
  const field = overlays[currentIdx];

  useEffect(() => {
    if (field) {
      if (selectedFieldId !== field.id) selectField(field.id);
      setCurrentPage(field.pageIndex);
    }
  }, [field, selectedFieldId, selectField, setCurrentPage]);

  useEffect(() => {
    if (!pdfProxy || !field || !previewCanvasRef.current) return;
    renderPdfPageToCanvas(pdfProxy, field.pageIndex, previewCanvasRef.current, previewScale, 0).catch(
      () => {}
    );
  }, [pdfProxy, field?.pageIndex]);

  if (!field) {
    return (
      <main id="main-workspace" className="guided-shell">
        <div className="empty-dropzone" style={{ gridColumn: '1 / -1' }}>
          <h2 style={{ margin: 0 }}>No Form Fields Detected Yet</h2>
          <p style={{ margin: 0 }}>
            Return to the full document editor and click <strong>Detect Fields</strong> (or place a
            few fields manually) to walk through your form one question at a time.
          </p>
          <button type="button" className="btn btn-primary" onClick={onExitGuidedMode}>
            <LayoutPanelLeft size={18} aria-hidden="true" />
            Return to Full Document Editor
          </button>
        </div>
      </main>
    );
  }

  const localGuidance = matchGuidanceForField(field, guidanceDocs, 2);
  const activeExplanation = explanation?.fieldId === field.id ? explanation : null;
  const goToIndex = (idx: number) => {
    const next = overlays[idx];
    if (!next) return;
    selectField(next.id);
    setCurrentPage(next.pageIndex);
  };

  const screenBox = visualRectToScreenRect(field.rect, previewScale);

  return (
    <main id="main-workspace" className="guided-shell" aria-label="Guided form completion mode">
      {/* Left: Big accessible question card */}
      <section
        className="card"
        style={{ padding: '1.25rem', justifyContent: 'space-between', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span className="badge">
              Question {currentIdx + 1} of {overlays.length} · Page {field.pageIndex + 1}
            </span>
            <button type="button" className="btn btn-compact" onClick={onExitGuidedMode}>
              <LayoutPanelLeft size={16} aria-hidden="true" />
              Switch to Full Editor
            </button>
          </div>

          <h2 style={{ margin: 0, fontSize: '1.45rem', lineHeight: 1.3 }}>{field.label}</h2>

          {field.helperHint && (
            <p style={{ margin: 0, fontSize: '1rem', color: 'var(--text-secondary)' }}>
              {field.helperHint}
            </p>
          )}

          {/* Audio & AI Helper Row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            <button
              type="button"
              className="btn"
              onClick={() =>
                speakTextAloud(
                  `${field.label}. ${
                    activeExplanation?.plainLanguageExplanation ?? field.helperHint ?? ''
                  }. ${field.value ? `Your current answer is: ${field.value}` : ''}`,
                  { rate: speech.ttsRate, voiceName: speech.ttsVoiceName }
                )
              }
            >
              <Volume2 size={20} aria-hidden="true" />
              Read Question Aloud
            </button>
            {aiEnabled && (
              <button type="button" className="btn" onClick={onExplainCurrent}>
                <Sparkles size={20} aria-hidden="true" />
                Explain Simply (AI)
              </button>
            )}
          </div>

          {/* Plain-language AI explanation if fetched */}
          {activeExplanation && (
            <div className="card card-subtle">
              <span className="badge">Plain-Language Explanation (AI — Not Legal Advice)</span>
              <p style={{ margin: 0 }}>{activeExplanation.plainLanguageExplanation}</p>
              <p style={{ margin: 0, fontSize: '0.92rem' }}>
                <strong>Format:</strong> {activeExplanation.formattingSuggestion}
              </p>
              {activeExplanation.exampleAnswer && (
                <p style={{ margin: 0, fontSize: '0.92rem' }}>
                  <strong>Fictional example:</strong> {activeExplanation.exampleAnswer}
                </p>
              )}
            </div>
          )}

          {/* Cited official guidance (auto-matched by question/section ID or pinned) */}
          {localGuidance.length > 0 && (
            <div className="card" style={{ borderColor: 'var(--success)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span className="badge badge-success">Official Connected Guidance</span>
                <span className="badge">{localGuidance[0].matchReason}</span>
              </div>
              {localGuidance.map((hit) => (
                <div key={hit.chunk.id} style={{ fontSize: '0.9rem' }}>
                  <strong>
                    {hit.chunk.docName} — Page {hit.chunk.pageNumber} ({hit.chunk.sectionHeading})
                  </strong>
                  <p style={{ margin: '0.2rem 0 0', whiteSpace: 'pre-wrap' }}>{hit.chunk.text}</p>
                </div>
              ))}
            </div>
          )}

          {/* Answer Input Area */}
          {field.kind === 'signature_marker' ? (
            <div
              className="card"
              style={{ borderColor: 'var(--danger)', background: 'var(--danger-soft)' }}
            >
              <strong style={{ color: 'var(--danger)', fontSize: '1.05rem' }}>
                <PenTool size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Physical Signature Required After Printing
              </strong>
              <p style={{ margin: 0 }}>
                Leave this blank on screen. After exporting and printing the PDF, sign here in ink
                {field.category === 'witness' ? ' with your independent adult witness.' : '.'}
              </p>
            </div>
          ) : field.kind === 'checkbox' ? (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.85rem',
                padding: '0.9rem',
                border: '2px solid var(--border-strong)',
                borderRadius: '0.6rem',
                fontSize: '1.1rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(field.checked)}
                onChange={(e) => updateOverlay(field.id, { checked: e.target.checked }, true)}
                style={{ width: 28, height: 28 }}
              />
              Tick this option on the form
            </label>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <label htmlFor="guided-answer-input" className="field-label" style={{ fontSize: '1rem' }}>
                Your Answer {field.kind === 'comb' ? `(up to ${field.combCount ?? 8} characters)` : ''}
              </label>
              {field.kind === 'multiline' ? (
                <textarea
                  id="guided-answer-input"
                  className="textarea"
                  style={{ fontSize: '1.15rem', minHeight: 130 }}
                  value={field.value}
                  placeholder="Type or click Dictate Answer..."
                  onChange={(e) => updateOverlay(field.id, { value: e.target.value }, false)}
                />
              ) : (
                <input
                  id="guided-answer-input"
                  className="input"
                  style={{ fontSize: '1.2rem', minHeight: 54 }}
                  value={field.value}
                  maxLength={field.kind === 'comb' ? field.combCount ?? 8 : undefined}
                  placeholder={field.dateFormat ?? 'Type or dictate your answer...'}
                  onChange={(e) => updateOverlay(field.id, { value: e.target.value }, false)}
                />
              )}

              <button
                type="button"
                className={`btn ${isDictating ? 'btn-danger' : 'btn-primary'}`}
                style={{ alignSelf: 'flex-start' }}
                onClick={onToggleDictation}
              >
                {isDictating ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
                {isDictating ? 'Stop & Insert Dictation' : 'Speak Your Answer (Microphone)'}
              </button>
            </div>
          )}
        </div>

        {/* Previous / Next Navigation */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: '0.75rem',
            paddingTop: '1rem',
            borderTop: '2px solid var(--border-color)',
          }}
        >
          <button
            type="button"
            className="btn"
            disabled={currentIdx <= 0}
            onClick={() => goToIndex(currentIdx - 1)}
          >
            <ChevronLeft size={20} aria-hidden="true" />
            Previous Question
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={currentIdx >= overlays.length - 1}
            onClick={() => goToIndex(currentIdx + 1)}
          >
            Next Question
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Right: Live PDF preview highlighting exact answer placement */}
      <section
        className="card"
        style={{ overflow: 'auto', alignItems: 'center', background: 'var(--bg-canvas)' }}
        aria-label="Live PDF preview of current field"
      >
        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
          Live Document Preview — Page {field.pageIndex + 1}
        </div>
        <div className="pdf-stage" style={{ position: 'relative' }}>
          <canvas ref={previewCanvasRef} style={{ display: 'block' }} />
          <div
            className={`overlay-box selected ${
              field.kind === 'signature_marker' ? 'signature-marker' : ''
            }`}
            style={{
              left: screenBox.x,
              top: screenBox.y,
              width: screenBox.width,
              height: screenBox.height,
              fontSize: `${Math.max(9, field.fontSize * previewScale)}px`,
              padding: '2px 4px',
            }}
          >
            {field.kind === 'signature_marker'
              ? 'SIGN IN INK'
              : field.kind === 'checkbox'
                ? field.checked
                  ? '✓'
                  : ''
                : field.value || field.label}
          </div>
        </div>
      </section>
    </main>
  );
};
