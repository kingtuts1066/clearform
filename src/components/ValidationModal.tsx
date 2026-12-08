import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sparkles,
  Download,
  ExternalLink,
} from 'lucide-react';
import type { ValidationIssue } from '../types';
import { useProjectStore } from '../state/projectStore';
import { useSettingsStore } from '../state/settingsStore';
import { runDeterministicValidation } from '../validation/validator';
import { runAiConsistencyReview } from '../ai/client';

interface ValidationModalProps {
  open: boolean;
  onClose: () => void;
  onExportConfirmed: () => void;
}

export const ValidationModal: React.FC<ValidationModalProps> = ({
  open,
  onClose,
  onExportConfirmed,
}) => {
  const overlays = useProjectStore((s) => s.overlays);
  const pageCount = useProjectStore((s) => s.pageCount);
  const pageTexts = useProjectStore((s) => s.pageTexts);
  const setCurrentPage = useProjectStore((s) => s.setCurrentPage);
  const selectField = useProjectStore((s) => s.selectField);

  const ai = useSettingsStore((s) => s.ai);

  const [aiIssues, setAiIssues] = useState<ValidationIssue[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  if (!open) return null;

  const deterministicIssues = runDeterministicValidation({ overlays, pageCount, pageTexts });
  const errors = deterministicIssues.filter((i) => i.severity === 'error');
  const warnings = deterministicIssues.filter((i) => i.severity !== 'error');

  const handleRunAiReview = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await runAiConsistencyReview({ ai, overlays });
      setAiIssues(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiBusy(false);
    }
  };

  const jumpTo = (issue: ValidationIssue) => {
    setCurrentPage(issue.pageIndex);
    if (issue.fieldId) selectField(issue.fieldId);
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="val-title">
      <div className="modal-dialog">
        <h2 id="val-title" style={{ margin: 0 }}>
          Pre-Export Document Review
        </h2>
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Review confirmed formatting checks below before exporting. Remember: this check helps
          catch missing boxes and formatting mistakes, and is <strong>not</strong> legal advice or a
          guarantee of official acceptance.
        </p>

        {/* Deterministic Confirmed Checks */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Confirmed Formatting &amp; Completeness Checks (Offline)</strong>
            <span className={`badge ${errors.length > 0 ? 'badge-danger' : 'badge-success'}`}>
              {errors.length} errors · {warnings.length} notices
            </span>
          </div>

          {deterministicIssues.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)' }}>
              <CheckCircle2 size={20} />
              <span>No formatting problems detected across {overlays.length} fields.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {deterministicIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="card card-subtle"
                  style={{
                    borderColor:
                      issue.severity === 'error'
                        ? 'var(--danger)'
                        : issue.severity === 'warning'
                          ? 'var(--warning)'
                          : 'var(--border-color)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: '0.88rem' }}>
                      {issue.severity === 'error' ? (
                        <XCircle size={15} style={{ verticalAlign: 'middle', marginRight: 5, color: 'var(--danger)' }} />
                      ) : (
                        <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 5, color: 'var(--warning)' }} />
                      )}
                      {issue.title}
                    </strong>
                    <button type="button" className="btn btn-compact" onClick={() => jumpTo(issue)}>
                      <ExternalLink size={14} />
                      Page {issue.pageIndex + 1}
                    </button>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.84rem' }}>{issue.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Optional AI Consistency Suggestions */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong>Optional AI Consistency Suggestions (Not Legal Validation)</strong>
            <button
              type="button"
              className="btn btn-compact"
              disabled={aiBusy || !ai.enabled}
              onClick={handleRunAiReview}
            >
              <Sparkles size={15} />
              {aiBusy ? 'Checking…' : 'Run Local AI Review'}
            </button>
          </div>
          {aiError && <p style={{ margin: 0, color: 'var(--danger)', fontSize: '0.84rem' }}>{aiError}</p>}
          {aiIssues.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Run the optional local AI check to look for contradictory answers or inconsistent dates
              across pages.
            </p>
          ) : (
            aiIssues.map((issue) => (
              <div key={issue.id} className="card card-subtle">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.88rem' }}>{issue.title}</strong>
                  <button type="button" className="btn btn-compact" onClick={() => jumpTo(issue)}>
                    Page {issue.pageIndex + 1}
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem' }}>{issue.detail}</p>
              </div>
            ))
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button type="button" className="btn" onClick={onClose}>
            Keep Editing
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onClose();
              onExportConfirmed();
            }}
          >
            <Download size={18} aria-hidden="true" />
            Export Printable PDF
          </button>
        </div>
      </div>
    </div>
  );
};
