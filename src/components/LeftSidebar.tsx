import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { FileText, ListChecks, Search, CheckCircle, Circle, PenTool } from 'lucide-react';
import { useProjectStore } from '../state/projectStore';
import { renderPdfPageToCanvas } from '../pdf/renderer';
import type { OverlayField } from '../types';

interface LeftSidebarProps {
  pdfProxy: PDFDocumentProxy | null;
}

const PageThumbnail: React.FC<{
  proxy: PDFDocumentProxy;
  pageIndex: number;
  active: boolean;
  fieldCount: number;
  onSelect: () => void;
}> = ({ proxy, pageIndex, active, fieldCount, onSelect }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderPdfPageToCanvas(proxy, pageIndex, canvas, 0.28, 0).catch(() => {
      if (!cancelled) {
        // Ignore thumbnail cancellation during fast reload
      }
    });
    return () => {
      cancelled = true;
    };
  }, [proxy, pageIndex]);

  return (
    <button
      type="button"
      className={`field-list-item ${active ? 'selected' : ''}`}
      onClick={onSelect}
      aria-current={active ? 'page' : undefined}
      style={{ alignItems: 'center', gap: '0.4rem' }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          maxWidth: '100%',
          height: 'auto',
          border: '1px solid var(--border-color)',
          background: '#fff',
        }}
      />
      <div
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.84rem',
          fontWeight: 700,
        }}
      >
        <span>Page {pageIndex + 1}</span>
        {fieldCount > 0 && <span className="badge">{fieldCount} fields</span>}
      </div>
    </button>
  );
};

function isFieldComplete(field: OverlayField): boolean {
  if (field.kind === 'signature_marker') return true;
  if (field.kind === 'checkbox') return Boolean(field.checked);
  return field.value.trim().length > 0;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({ pdfProxy }) => {
  const [tab, setTab] = useState<'fields' | 'pages' | 'search'>('fields');
  const [searchQuery, setSearchQuery] = useState('');

  const pageCount = useProjectStore((s) => s.pageCount);
  const currentPage = useProjectStore((s) => s.currentPage);
  const overlays = useProjectStore((s) => s.overlays);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const pageTexts = useProjectStore((s) => s.pageTexts);
  const setCurrentPage = useProjectStore((s) => s.setCurrentPage);
  const selectField = useProjectStore((s) => s.selectField);

  const fillable = overlays.filter((f) => f.kind !== 'signature_marker');
  const completedCount = fillable.filter(isFieldComplete).length;
  const pct = fillable.length > 0 ? Math.round((completedCount / fillable.length) * 100) : 0;

  const searchMatches = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ pageIndex: number; snippet: string }> = [];
    for (let i = 0; i < pageCount; i++) {
      const txt = pageTexts[i]?.fullText ?? '';
      const idx = txt.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const start = Math.max(0, idx - 35);
        const end = Math.min(txt.length, idx + q.length + 55);
        results.push({ pageIndex: i, snippet: txt.slice(start, end) });
      }
    }
    return results;
  }, [searchQuery, pageCount, pageTexts]);

  return (
    <aside className="panel panel-left" aria-label="Document navigation and detected fields">
      <div className="panel-tabs" role="tablist" aria-label="Document sidebar sections">
        <button
          type="button"
          role="tab"
          className="panel-tab"
          aria-selected={tab === 'fields'}
          onClick={() => setTab('fields')}
        >
          <ListChecks size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Fields ({overlays.length})
        </button>
        <button
          type="button"
          role="tab"
          className="panel-tab"
          aria-selected={tab === 'pages'}
          onClick={() => setTab('pages')}
        >
          <FileText size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Pages ({pageCount})
        </button>
        <button
          type="button"
          role="tab"
          className="panel-tab"
          aria-selected={tab === 'search'}
          onClick={() => setTab('search')}
        >
          <Search size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Find
        </button>
      </div>

      {/* Completion progress bar */}
      <div style={{ padding: '0.6rem 0.75rem', borderBottom: '1.5px solid var(--border-color)' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.82rem',
            fontWeight: 700,
            marginBottom: '0.3rem',
          }}
        >
          <span>Completion Progress</span>
          <span>
            {completedCount}/{fillable.length} ({pct}%)
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Form completion progress"
          style={{
            height: 10,
            borderRadius: 999,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: 'var(--success)',
              transition: 'width 0.2s ease',
            }}
          />
        </div>
      </div>

      <div className="panel-scroll">
        {tab === 'fields' && (
          <>
            {overlays.length === 0 ? (
              <div className="card card-subtle">
                <p style={{ margin: 0, fontSize: '0.88rem' }}>
                  No fields yet. Click <strong>Detect Fields</strong> in the toolbar or pick an
                  overlay tool (Text, Comb Boxes, Checkbox) and click on the document.
                </p>
              </div>
            ) : (
              overlays.map((field) => {
                const done = isFieldComplete(field);
                const isSig = field.kind === 'signature_marker';
                return (
                  <button
                    key={field.id}
                    type="button"
                    className={`field-list-item ${selectedFieldId === field.id ? 'selected' : ''}`}
                    onClick={() => {
                      setCurrentPage(field.pageIndex);
                      selectField(field.id);
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.4rem',
                        width: '100%',
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                        {isSig ? (
                          <PenTool
                            size={14}
                            aria-hidden="true"
                            style={{ marginRight: 5, verticalAlign: 'middle', color: 'var(--danger)' }}
                          />
                        ) : done ? (
                          <CheckCircle
                            size={14}
                            aria-hidden="true"
                            style={{ marginRight: 5, verticalAlign: 'middle', color: 'var(--success)' }}
                          />
                        ) : (
                          <Circle
                            size={14}
                            aria-hidden="true"
                            style={{ marginRight: 5, verticalAlign: 'middle', color: 'var(--text-muted)' }}
                          />
                        )}
                        {field.label}
                      </span>
                      <span className="badge">P{field.pageIndex + 1}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>
                        {isSig
                          ? 'Sign physically in ink'
                          : field.kind === 'checkbox'
                            ? field.checked
                              ? 'Checked'
                              : 'Unchecked'
                            : field.value.trim() || 'Empty'}
                      </span>
                      <span>{field.source}</span>
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}

        {tab === 'pages' && (
          <>
            {!pdfProxy ? (
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Open a PDF to view page thumbnails.
              </p>
            ) : (
              Array.from({ length: pageCount }, (_, i) => (
                <PageThumbnail
                  key={i}
                  proxy={pdfProxy}
                  pageIndex={i}
                  active={currentPage === i}
                  fieldCount={overlays.filter((o) => o.pageIndex === i).length}
                  onSelect={() => setCurrentPage(i)}
                />
              ))
            )}
          </>
        )}

        {tab === 'search' && (
          <>
            <label htmlFor="pdf-text-search" className="field-label">
              Search extracted document text
            </label>
            <input
              id="pdf-text-search"
              type="search"
              className="input"
              placeholder="Type a word or phrase..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery.trim() && searchMatches.length === 0 && (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                No matches found. If this is a scanned PDF, run OCR first.
              </p>
            )}
            {searchMatches.map((m, idx) => (
              <button
                key={`${m.pageIndex}-${idx}`}
                type="button"
                className="field-list-item"
                onClick={() => setCurrentPage(m.pageIndex)}
              >
                <span className="badge">Page {m.pageIndex + 1}</span>
                <span style={{ fontSize: '0.82rem' }}>…{m.snippet}…</span>
              </button>
            ))}
          </>
        )}
      </div>
    </aside>
  );
};
