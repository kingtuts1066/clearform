import React from 'react';
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Lock,
  Unlock,
  Volume2,
  Mic,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { useProjectStore } from '../state/projectStore';
import { useSettingsStore } from '../state/settingsStore';
import { matchGuidanceForField } from '../guidance/matcher';
import type { CheckboxStyle, FontFamilyId, OverlayKind, TextAlignment } from '../types';

interface FieldInspectorProps {
  onSpeakField?: (text: string) => void;
  onDictateToField?: () => void;
  onAskAiForField?: () => void;
  isDictating?: boolean;
}

export const FieldInspector: React.FC<FieldInspectorProps> = ({
  onSpeakField,
  onDictateToField,
  onAskAiForField,
  isDictating = false,
}) => {
  const overlays = useProjectStore((s) => s.overlays);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const guidanceDocs = useProjectStore((s) => s.guidanceDocs);
  const updateOverlay = useProjectStore((s) => s.updateOverlay);
  const nudgeOverlay = useProjectStore((s) => s.nudgeOverlay);
  const resizeOverlayBy = useProjectStore((s) => s.resizeOverlayBy);
  const deleteOverlay = useProjectStore((s) => s.deleteOverlay);

  const nudgeStep = useSettingsStore((s) => s.accessibility.tremorNudgeStepPt);
  const confirmDestructive = useSettingsStore((s) => s.accessibility.confirmDestructive);

  const field = overlays.find((f) => f.id === selectedFieldId);
  const fieldGuidance = matchGuidanceForField(field, guidanceDocs, 1);

  if (!field) {
    return (
      <div className="card card-subtle">
        <h3 style={{ margin: 0, fontSize: '1rem' }}>Field Editor</h3>
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Select any overlay field on the document (or in the left panel) to type, dictate, resize,
          or nudge its position with tremor-friendly buttons.
        </p>
      </div>
    );
  }

  const handleDelete = () => {
    if (confirmDestructive && !window.confirm(`Delete field "${field.label}"? (You can still Undo.)`)) {
      return;
    }
    deleteOverlay(field.id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <span className="badge">
            Page {field.pageIndex + 1} · {field.source}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-compact"
              onClick={() => updateOverlay(field.id, { locked: !field.locked }, true)}
              title={field.locked ? 'Unlock position' : 'Lock position against accidental drags'}
            >
              {field.locked ? <Lock size={15} /> : <Unlock size={15} />}
              {field.locked ? 'Locked' : 'Lock'}
            </button>
            <button type="button" className="btn btn-compact btn-danger" onClick={handleDelete}>
              <Trash2 size={15} aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="fld-label" className="field-label">
            Field Label / Question
          </label>
          <input
            id="fld-label"
            className="input"
            value={field.label}
            onChange={(e) => updateOverlay(field.id, { label: e.target.value }, false)}
          />
        </div>

        {field.kind === 'signature_marker' ? (
          <div
            className="card card-subtle"
            style={{ borderColor: 'var(--danger)', background: 'var(--danger-soft)' }}
          >
            <strong style={{ color: 'var(--danger)' }}>Physical Signature / Witness Area</strong>
            <p style={{ margin: 0, fontSize: '0.85rem' }}>
              This marker reminds you where to sign by hand in ink after printing. ClearForm will
              never generate or embed an automatic signature.
            </p>
          </div>
        ) : field.kind === 'checkbox' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(field.checked)}
                onChange={(e) => updateOverlay(field.id, { checked: e.target.checked }, true)}
                style={{ width: 24, height: 24 }}
              />
              Mark this box as checked
            </label>
            <div>
              <label htmlFor="fld-chk-style" className="field-label">
                Mark Style
              </label>
              <select
                id="fld-chk-style"
                className="select"
                value={field.checkboxStyle ?? 'check'}
                onChange={(e) =>
                  updateOverlay(field.id, { checkboxStyle: e.target.value as CheckboxStyle }, true)
                }
              >
                <option value="check">Checkmark (✓)</option>
                <option value="cross">Cross (✕)</option>
                <option value="dot">Filled Dot (●)</option>
              </select>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="fld-value" className="field-label">
              Your Answer {field.kind === 'comb' ? `(max ${field.combCount ?? 8} characters)` : ''}
            </label>
            {field.kind === 'multiline' ? (
              <textarea
                id="fld-value"
                className="textarea"
                value={field.value}
                placeholder="Type or dictate your answer..."
                onChange={(e) => updateOverlay(field.id, { value: e.target.value }, false)}
              />
            ) : (
              <input
                id="fld-value"
                className="input"
                value={field.value}
                maxLength={field.kind === 'comb' ? field.combCount ?? 8 : undefined}
                placeholder={
                  field.kind === 'date'
                    ? field.dateFormat ?? 'DD/MM/YYYY'
                    : 'Type or dictate your answer...'
                }
                onChange={(e) => updateOverlay(field.id, { value: e.target.value }, false)}
              />
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
              {onDictateToField && (
                <button
                  type="button"
                  className={`btn btn-compact ${isDictating ? 'btn-danger' : 'btn-primary'}`}
                  onClick={onDictateToField}
                >
                  <Mic size={16} aria-hidden="true" />
                  {isDictating ? 'Stop Dictation' : 'Dictate Answer'}
                </button>
              )}
              {onSpeakField && (
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() =>
                    onSpeakField(
                      `${field.label}. ${field.value ? `Current answer: ${field.value}` : 'Currently empty.'}`
                    )
                  }
                >
                  <Volume2 size={16} aria-hidden="true" />
                  Read Aloud
                </button>
              )}
              {onAskAiForField && (
                <button type="button" className="btn btn-compact" onClick={onAskAiForField}>
                  <Sparkles size={16} aria-hidden="true" />
                  Explain Field
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Auto-Linked Official Guidance (works 100% offline) */}
      {fieldGuidance.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--success)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <strong style={{ fontSize: '0.88rem', color: 'var(--success)' }}>
              <BookOpen size={15} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Official Guidance ({fieldGuidance[0].matchReason})
            </strong>
            {onSpeakField && (
              <button
                type="button"
                className="btn btn-compact"
                onClick={() =>
                  onSpeakField(
                    `${fieldGuidance[0].chunk.sectionHeading}. ${fieldGuidance[0].chunk.text}`
                  )
                }
              >
                <Volume2 size={14} aria-hidden="true" />
                Read
              </button>
            )}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {fieldGuidance[0].chunk.docName} · Page {fieldGuidance[0].chunk.pageNumber} ·{' '}
            {fieldGuidance[0].chunk.sectionHeading}
          </div>
          <p style={{ margin: 0, fontSize: '0.84rem', whiteSpace: 'pre-wrap' }}>
            {fieldGuidance[0].chunk.text}
          </p>
        </div>
      )}

      {/* Field Type & Typography */}
      <div className="card">
        <strong style={{ fontSize: '0.9rem' }}>Field Type &amp; Appearance</strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <div>
            <label htmlFor="fld-kind" className="field-label">
              Type
            </label>
            <select
              id="fld-kind"
              className="select"
              value={field.kind}
              onChange={(e) => updateOverlay(field.id, { kind: e.target.value as OverlayKind }, true)}
            >
              <option value="text">Single-line Text</option>
              <option value="multiline">Multiline Text</option>
              <option value="comb">Character Boxes</option>
              <option value="date">Date</option>
              <option value="checkbox">Checkbox</option>
              <option value="signature_marker">Signature Reminder</option>
            </select>
          </div>

          <div>
            <label htmlFor="fld-font" className="field-label">
              Font
            </label>
            <select
              id="fld-font"
              className="select"
              value={field.fontFamily}
              onChange={(e) =>
                updateOverlay(field.id, { fontFamily: e.target.value as FontFamilyId }, true)
              }
            >
              <option value="helvetica">Sans (Helvetica)</option>
              <option value="times">Serif (Times)</option>
              <option value="courier">Monospace (Courier)</option>
            </select>
          </div>

          <div>
            <label htmlFor="fld-size" className="field-label">
              Font Size ({field.fontSize} pt)
            </label>
            <input
              id="fld-size"
              type="number"
              min={6}
              max={36}
              className="input"
              value={field.fontSize}
              onChange={(e) =>
                updateOverlay(field.id, { fontSize: Math.max(6, Number(e.target.value) || 12) }, true)
              }
            />
          </div>

          <div>
            <label htmlFor="fld-align" className="field-label">
              Alignment
            </label>
            <select
              id="fld-align"
              className="select"
              value={field.textAlign}
              onChange={(e) =>
                updateOverlay(field.id, { textAlign: e.target.value as TextAlignment }, true)
              }
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </div>
        </div>

        {field.kind === 'comb' && (
          <div>
            <label htmlFor="fld-comb" className="field-label">
              Number of Character Boxes
            </label>
            <input
              id="fld-comb"
              type="number"
              min={2}
              max={32}
              className="input"
              value={field.combCount ?? 8}
              onChange={(e) =>
                updateOverlay(
                  field.id,
                  { combCount: Math.max(2, Math.min(32, Number(e.target.value) || 8)) },
                  true
                )
              }
            />
          </div>
        )}

        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem' }}>
          <input
            type="checkbox"
            checked={field.autoFit}
            onChange={(e) => updateOverlay(field.id, { autoFit: e.target.checked }, true)}
            style={{ width: 20, height: 20 }}
          />
          Auto-fit text size inside box on export
        </label>
      </div>

      {/* Tremor-Friendly Precision Position & Size Controls */}
      <div className="card">
        <strong style={{ fontSize: '0.9rem' }}>Position &amp; Size (No Fine Mouse Needed)</strong>
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Nudge by {nudgeStep} pt steps — or focus the box and use keyboard Arrow keys.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div className="nudge-grid" role="group" aria-label="Nudge field position">
            <div />
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => nudgeOverlay(field.id, 0, -nudgeStep)}
              aria-label="Move field up"
            >
              <ArrowUp size={16} />
            </button>
            <div />
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => nudgeOverlay(field.id, -nudgeStep, 0)}
              aria-label="Move field left"
            >
              <ArrowLeft size={16} />
            </button>
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => nudgeOverlay(field.id, 0, nudgeStep)}
              aria-label="Move field down"
            >
              <ArrowDown size={16} />
            </button>
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => nudgeOverlay(field.id, nudgeStep, 0)}
              aria-label="Move field right"
            >
              <ArrowRight size={16} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', flex: 1 }}>
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => resizeOverlayBy(field.id, nudgeStep * 2, 0)}
            >
              Wider +
            </button>
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => resizeOverlayBy(field.id, -nudgeStep * 2, 0)}
            >
              Narrower -
            </button>
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => resizeOverlayBy(field.id, 0, nudgeStep * 2)}
            >
              Taller +
            </button>
            <button
              type="button"
              className="btn btn-compact"
              disabled={field.locked}
              onClick={() => resizeOverlayBy(field.id, 0, -nudgeStep * 2)}
            >
              Shorter -
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
