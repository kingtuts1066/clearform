import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Upload,
  Trash2,
  Pin,
  PinOff,
  Volume2,
  Search,
  Sparkles,
  FileText,
} from 'lucide-react';
import { useProjectStore } from '../state/projectStore';
import { useSettingsStore } from '../state/settingsStore';
import { createSamplePoaGuidanceDoc, importGuidanceFile } from '../guidance/importers';
import { matchGuidanceForField, searchGuidanceChunks } from '../guidance/matcher';
import { speakTextAloud } from '../speech/tts';

interface GuidanceHubPanelProps {
  onAskAiSimplify?: (guidanceText: string, sectionHeading: string) => void;
}

export const GuidanceHubPanel: React.FC<GuidanceHubPanelProps> = ({ onAskAiSimplify }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyStatus, setBusyStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDocFilter, setSelectedDocFilter] = useState<string>('all');

  const overlays = useProjectStore((s) => s.overlays);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const guidanceDocs = useProjectStore((s) => s.guidanceDocs);
  const addGuidanceDoc = useProjectStore((s) => s.addGuidanceDoc);
  const removeGuidanceDoc = useProjectStore((s) => s.removeGuidanceDoc);
  const updateOverlay = useProjectStore((s) => s.updateOverlay);
  const announce = useProjectStore((s) => s.announce);

  const speech = useSettingsStore((s) => s.speech);
  const aiEnabled = useSettingsStore((s) => s.ai.enabled);

  const selectedField = overlays.find((f) => f.id === selectedFieldId);
  const matchedForField = matchGuidanceForField(selectedField, guidanceDocs, 3);

  const filteredDocs =
    selectedDocFilter === 'all'
      ? guidanceDocs
      : guidanceDocs.filter((d) => d.id === selectedDocFilter);

  const browseChunks = searchGuidanceChunks(searchQuery, filteredDocs, 30);

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMsg(null);
    try {
      for (const file of files) {
        setBusyStatus(`Importing "${file.name}" locally…`);
        const doc = await importGuidanceFile(file, {
          enableOcrFallback: true,
          onStatus: (msg) => setBusyStatus(msg),
        });
        addGuidanceDoc(doc);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyStatus(null);
      e.target.value = '';
    }
  };

  const handleLoadSampleGuide = () => {
    const alreadyLoaded = guidanceDocs.some((d) =>
      d.name.includes('How-to-Fill-In-Practice-POA-Guide')
    );
    if (alreadyLoaded) {
      announce('Sample POA guidance guide is already connected.');
      return;
    }
    const sample = createSamplePoaGuidanceDoc();
    addGuidanceDoc(sample);
  };

  const togglePinChunk = (chunkId: string) => {
    if (!selectedField) return;
    const current = selectedField.linkedGuidanceChunkIds ?? [];
    const exists = current.includes(chunkId);
    const next = exists ? current.filter((id) => id !== chunkId) : [...current, chunkId];
    updateOverlay(selectedField.id, { linkedGuidanceChunkIds: next }, true);
    announce(exists ? 'Unpinned guidance section from field.' : 'Pinned guidance section to field.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {/* Importer Card */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <strong style={{ fontSize: '0.94rem' }}>
            <BookOpen size={16} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Connected Guidance Docs ({guidanceDocs.length})
          </strong>
        </div>

        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          Import accompanying “How to fill in this form” guides (<strong>PDF</strong>,{' '}
          <strong>Word .docx</strong>, <strong>HTML</strong>, <strong>TXT/MD</strong>). ClearForm
          automatically links sections to your form fields — even 100% offline.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <button
            type="button"
            className="btn btn-compact btn-primary"
            onClick={() => fileInputRef.current?.click()}
            disabled={Boolean(busyStatus)}
          >
            <Upload size={15} aria-hidden="true" />
            Import Guidance Doc(s)
          </button>
          <button
            type="button"
            className="btn btn-compact"
            onClick={handleLoadSampleGuide}
            disabled={Boolean(busyStatus)}
          >
            <FileText size={15} aria-hidden="true" />
            Load Sample POA Guide
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.html,.htm,.txt,.md,application/pdf"
            hidden
            onChange={handleImportFiles}
          />
        </div>

        {busyStatus && (
          <p role="status" style={{ margin: 0, fontSize: '0.82rem', color: 'var(--accent)', fontWeight: 700 }}>
            {busyStatus}
          </p>
        )}
        {errorMsg && (
          <p role="alert" style={{ margin: 0, fontSize: '0.82rem', color: 'var(--danger)', fontWeight: 700 }}>
            {errorMsg}
          </p>
        )}

        {guidanceDocs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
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
                  fontSize: '0.8rem',
                }}
              >
                <div>
                  <strong>{doc.name}</strong>
                  <div style={{ color: 'var(--text-muted)' }}>
                    {(doc.sourceFormat ?? 'pdf').toUpperCase()} · {doc.pageCount}p · {doc.chunks.length} sections
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-compact btn-danger"
                  aria-label={`Remove connected document ${doc.name}`}
                  onClick={() => removeGuidanceDoc(doc.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Auto-Synced Guidance for Selected Field (Works 100% Offline) */}
      {selectedField && guidanceDocs.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--success)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <strong style={{ fontSize: '0.9rem', color: 'var(--success)' }}>
              Instructions for: {selectedField.label}
            </strong>
            <span className="badge badge-success">Auto-Matched</span>
          </div>

          {matchedForField.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No direct section match yet. Search below and click <strong>Pin to Field</strong> to
              connect a section manually.
            </p>
          ) : (
            matchedForField.map((m) => (
              <div key={m.chunk.id} className="card card-subtle" style={{ fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <strong>
                    {m.chunk.sectionHeading} (P{m.chunk.pageNumber})
                  </strong>
                  <span className="badge">{m.matchReason}</span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{m.chunk.docName}</div>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{m.chunk.text}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-compact"
                    onClick={() =>
                      speakTextAloud(`${m.chunk.sectionHeading}. ${m.chunk.text}`, {
                        rate: speech.ttsRate,
                        voiceName: speech.ttsVoiceName,
                      })
                    }
                  >
                    <Volume2 size={14} aria-hidden="true" />
                    Read Aloud
                  </button>
                  <button
                    type="button"
                    className="btn btn-compact"
                    onClick={() => togglePinChunk(m.chunk.id)}
                  >
                    {m.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                    {m.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  {aiEnabled && onAskAiSimplify && (
                    <button
                      type="button"
                      className="btn btn-compact"
                      onClick={() => onAskAiSimplify(m.chunk.text, m.chunk.sectionHeading)}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      Simplify (AI)
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Searchable Connected Documentation Browser */}
      {guidanceDocs.length > 0 && (
        <div className="card">
          <strong style={{ fontSize: '0.9rem' }}>
            <Search size={15} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Browse &amp; Search Connected Docs
          </strong>

          {guidanceDocs.length > 1 && (
            <select
              aria-label="Filter by connected guidance document"
              className="select"
              value={selectedDocFilter}
              onChange={(e) => setSelectedDocFilter(e.target.value)}
            >
              <option value="all">All Connected Documents ({guidanceDocs.length})</option>
              {guidanceDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <input
            type="search"
            className="input"
            aria-label="Search connected guidance documentation"
            placeholder="Search sections, rules, witness, dates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 360, overflowY: 'auto' }}>
            {browseChunks.map((chunk) => {
              const isPinned = Boolean(
                selectedField?.linkedGuidanceChunkIds?.includes(chunk.id)
              );
              return (
                <div key={chunk.id} className="card card-subtle" style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong>{chunk.sectionHeading}</strong>
                    <span className="badge">P{chunk.pageNumber}</span>
                  </div>
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{chunk.text}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-compact"
                      onClick={() =>
                        speakTextAloud(`${chunk.sectionHeading}. ${chunk.text}`, {
                          rate: speech.ttsRate,
                          voiceName: speech.ttsVoiceName,
                        })
                      }
                    >
                      <Volume2 size={14} />
                      Read
                    </button>
                    {selectedField && (
                      <button
                        type="button"
                        className={`btn btn-compact ${isPinned ? 'btn-active' : ''}`}
                        onClick={() => togglePinChunk(chunk.id)}
                      >
                        {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
                        {isPinned ? 'Pinned to Field' : 'Pin to Current Field'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
