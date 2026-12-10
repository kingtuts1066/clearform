import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileUp,
  Camera,
  BookOpen,
  FolderOpen,
  Save,
  Download,
  ScanSearch,
  Sparkles,
  Settings,
  Compass,
  ShieldCheck,
  ShieldAlert,
  Eye,
  Lock,
} from 'lucide-react';
import { useProjectStore } from './state/projectStore';
import { useSettingsStore } from './state/settingsStore';
import { computeSha256Hex, isEncryptedEnvelope } from './platform/webCrypto';
import { isLoopbackEndpoint, platform } from './platform/adapter';
import {
  extractPageText,
  loadPdfDocument,
  renderPageToOffscreenCanvas,
  type LoadedPdfHandle,
} from './pdf/renderer';
import { exportCompletedPdf } from './pdf/exporter';
import { createSamplePracticePoaPdf } from './pdf/samplePoa';
import { detectAllFormFields } from './detection/pipeline';
import { pageLikelyNeedsOcr, runLocalOcrOnPage } from './detection/ocr';
import { askDocumentQuestionWithAi, explainFieldWithAi, isBuiltInBrowserAi } from './ai/client';
import { startDictationSession, type ActiveDictationSession } from './speech/stt';
import { parseVoiceUtterance } from './speech/commands';
import { speakTextAloud } from './speech/tts';
import { LeftSidebar } from './components/LeftSidebar';
import { PdfWorkspace } from './components/PdfWorkspace';
import { FieldInspector } from './components/FieldInspector';
import { GuidanceHubPanel } from './components/GuidanceHubPanel';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { GuidedModeView } from './components/GuidedModeView';
import { ValidationModal } from './components/ValidationModal';
import { SettingsModal } from './components/SettingsModal';
import { DisclaimerModal } from './components/DisclaimerModal';
import { PhotoCaptureModal } from './components/PhotoCaptureModal';
import { LandingPage } from './components/LandingPage';
import type { AiExplanationResult, ProjectFile } from './types';

export const App: React.FC = () => {
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const pdfHandleRef = useRef<LoadedPdfHandle | null>(null);
  const dictationRef = useRef<ActiveDictationSession | null>(null);

  const [viewMode, setViewMode] = useState<'home' | 'workspace'>('home');
  const [pdfReadyVersion, setPdfReadyVersion] = useState(0);
  const [rightTab, setRightTab] = useState<'field' | 'guidance' | 'assistant'>('field');
  const [guidedMode, setGuidedMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [validationOpen, setValidationOpen] = useState(false);
  const [disclaimerOpen, setDisclaimerOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);

  const [busyBanner, setBusyBanner] = useState<string | null>(null);
  const [isDictating, setIsDictating] = useState(false);
  const [dictationStatus, setDictationStatus] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [explanation, setExplanation] = useState<AiExplanationResult | null>(null);

  const documentName = useProjectStore((s) => s.documentName);
  const documentSha256 = useProjectStore((s) => s.documentSha256);
  const originalPdfBytes = useProjectStore((s) => s.originalPdfBytes);
  const geometries = useProjectStore((s) => s.geometries);
  const currentPage = useProjectStore((s) => s.currentPage);
  const pageTexts = useProjectStore((s) => s.pageTexts);
  const overlays = useProjectStore((s) => s.overlays);
  const guidanceDocs = useProjectStore((s) => s.guidanceDocs);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const dirty = useProjectStore((s) => s.dirty);
  const lastSavedAt = useProjectStore((s) => s.lastSavedAt);
  const statusAnnouncement = useProjectStore((s) => s.statusAnnouncement);

  const loadDocument = useProjectStore((s) => s.loadDocument);
  const setPageText = useProjectStore((s) => s.setPageText);
  const addDetectedOverlays = useProjectStore((s) => s.addDetectedOverlays);
  const selectField = useProjectStore((s) => s.selectField);
  const setCurrentPage = useProjectStore((s) => s.setCurrentPage);
  const updateOverlay = useProjectStore((s) => s.updateOverlay);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const toProjectFile = useProjectStore((s) => s.toProjectFile);
  const applyProjectFile = useProjectStore((s) => s.applyProjectFile);
  const markSaved = useProjectStore((s) => s.markSaved);
  const announce = useProjectStore((s) => s.announce);

  const accessibility = useSettingsStore((s) => s.accessibility);
  const ai = useSettingsStore((s) => s.ai);
  const speech = useSettingsStore((s) => s.speech);
  const acceptDisclaimer = useSettingsStore((s) => s.acceptDisclaimer);

  // Sync WCAG theme, scale, font, and target sizes onto <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', accessibility.theme);
    root.setAttribute('data-readable-font', accessibility.readableFont);
    root.setAttribute('data-large-targets', String(accessibility.largeTargets));
    root.style.setProperty('--ui-scale', String(accessibility.uiScale));
  }, [accessibility]);

  // Automatic local draft recovery save when document changes
  useEffect(() => {
    if (!dirty || !documentSha256) return;
    const timer = window.setTimeout(() => {
      const draftId = `doc_${documentSha256.slice(0, 16)}`;
      const json = JSON.stringify(toProjectFile());
      platform
        .saveDraft(draftId, json)
        .then(() => markSaved())
        .catch(() => {});
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [dirty, documentSha256, overlays, toProjectFile, markSaved]);

  // Global keyboard shortcuts (Undo / Redo)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && !inInput) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          undo();
        } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
          e.preventDefault();
          redo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const openPdfFromBytes = useCallback(
    async (name: string, bytes: Uint8Array) => {
      setBusyBanner(`Loading "${name}" locally…`);
      try {
        if (pdfHandleRef.current) {
          await pdfHandleRef.current.destroy();
          pdfHandleRef.current = null;
        }
        const sha256 = await computeSha256Hex(bytes);
        const handle = await loadPdfDocument(bytes);
        pdfHandleRef.current = handle;

        loadDocument({ name, bytes, sha256, geometries: handle.geometries });
        setViewMode('workspace');
        setPdfReadyVersion((v) => v + 1);
        setExplanation(null);

        // Extract text from all pages in background for search, detection, and AI context
        for (let i = 0; i < handle.pageCount; i++) {
          const textData = await extractPageText(handle.proxy, i, handle.geometries[i]);
          setPageText(i, textData);
        }

        // Check if a local recovery draft exists for this exact document SHA-256
        const draftId = `doc_${sha256.slice(0, 16)}`;
        const draftJson = await platform.loadDraft(draftId);
        if (draftJson) {
          try {
            const parsed = JSON.parse(draftJson) as ProjectFile;
            if (parsed.overlays?.length > 0) {
              const restore = window.confirm(
                `A local auto-saved draft with ${parsed.overlays.length} fields was found for "${name}". Would you like to restore it?`
              );
              if (restore) {
                applyProjectFile(parsed);
              }
            }
          } catch {
            // Ignore malformed draft
          }
        }
      } catch (err) {
        window.alert(
          `Could not open PDF safely: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setBusyBanner(null);
      }
    },
    [loadDocument, setPageText, applyProjectFile]
  );

  const handleOpenPdfTrigger = async () => {
    if (platform.isDesktop()) {
      const picked = await platform.openBinaryFile('PDF Documents', ['pdf']);
      if (picked) {
        await openPdfFromBytes(picked.name, picked.bytes);
      }
      return;
    }
    pdfInputRef.current?.click();
  };

  const handleLoadSamplePoa = async () => {
    const bytes = await createSamplePracticePoaPdf();
    await openPdfFromBytes('Practice-Power-of-Attorney-Sample.pdf', bytes);
  };

  const handleDetectFields = async () => {
    const bytes = useProjectStore.getState().originalPdfBytes;
    const handle = pdfHandleRef.current;
    if (!bytes) return;
    setBusyBanner('Detecting form fields (AcroForm + Vector + Scanned Image Geometry)…');
    try {
      const latestTexts = useProjectStore.getState().pageTexts;
      const latestGeoms = useProjectStore.getState().geometries;
      const summary = await detectAllFormFields(bytes, latestTexts, {
        geometries: latestGeoms,
        renderPageCanvas: handle
          ? (pageIndex) => renderPageToOffscreenCanvas(handle.proxy, pageIndex, 1.8)
          : undefined,
      });
      addDetectedOverlays(summary.fields, true);
      announce(
        `Detected ${summary.fields.length} fields (${summary.acroFormCount} native AcroForm, ${summary.geometryCount} vector, ${summary.rasterCount} scanned image).`
      );
    } catch (err) {
      window.alert(`Field detection failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyBanner(null);
    }
  };

  const handleScannedPhotoPdfReady = async (params: {
    fileName: string;
    pdfBytes: Uint8Array;
    autoOcrAndDetect: boolean;
  }) => {
    await openPdfFromBytes(params.fileName, params.pdfBytes);
    if (!params.autoOcrAndDetect) return;

    const handle = pdfHandleRef.current;
    const geoms = useProjectStore.getState().geometries;
    if (!handle) return;

    try {
      for (let i = 0; i < handle.pageCount; i++) {
        setBusyBanner(`Running local OCR on photographed page ${i + 1} of ${handle.pageCount}…`);
        const ocrData = await runLocalOcrOnPage(handle.proxy, i, geoms[i], 'eng', (ev) => {
          setBusyBanner(
            `Local OCR (Page ${ev.pageIndex + 1}/${handle.pageCount}): ${ev.status} (${Math.round(
              ev.progress * 100
            )}%)`
          );
        });
        setPageText(i, ocrData);
      }
      await handleDetectFields();
    } catch (err) {
      window.alert(
        `Scanned PDF loaded, but automatic OCR/detection encountered an error: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    } finally {
      setBusyBanner(null);
    }
  };

  const handleSimplifyGuidanceRule = async (guidanceText: string, sectionHeading: string) => {
    setRightTab('assistant');
    setBusyBanner('Asking local AI to simplify official guidance rule…');
    try {
      const res = await askDocumentQuestionWithAi({
        ai,
        question: `Explain this official form guidance rule ("${sectionHeading}") in very simple, short everyday language: ${guidanceText.slice(0, 900)}`,
        pageText: pageTexts[currentPage],
        guidanceDocs,
        activeField: overlays.find((f) => f.id === selectedFieldId),
      });
      setExplanation({
        fieldId: selectedFieldId ?? undefined,
        plainLanguageExplanation: res.answer,
        requiredInformation: `Based on official guidance section: ${sectionHeading}`,
        formattingSuggestion: 'Check the original official guidance wording before completing.',
        exampleAnswer: '',
        officialGuidanceQuotes: [
          {
            docName: 'Connected Guidance',
            pageNumber: 1,
            sectionHeading,
            quote: guidanceText,
          },
        ],
        aiInterpretationNote: 'Plain-language summary generated locally — not legal advice.',
        rawText: res.answer,
        model: res.model,
        isLocal: res.isLocal,
      });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyBanner(null);
    }
  };

  const handleRunOcrCurrentPage = async () => {
    const handle = pdfHandleRef.current;
    const geom = geometries[currentPage];
    if (!handle || !geom) return;
    setBusyBanner(`Running local Tesseract OCR on Page ${currentPage + 1}…`);
    try {
      const ocrData = await runLocalOcrOnPage(handle.proxy, currentPage, geom, 'eng', (ev) => {
        setBusyBanner(`Local OCR (Page ${ev.pageIndex + 1}): ${ev.status} (${Math.round(ev.progress * 100)}%)`);
      });
      setPageText(currentPage, ocrData);
      announce(`Local OCR extracted ${ocrData.items.length} words on page ${currentPage + 1}.`);
    } catch (err) {
      window.alert(`OCR failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyBanner(null);
    }
  };

  const handleSaveProject = async (encrypt: boolean) => {
    if (!documentName) return;
    const rawJson = JSON.stringify(toProjectFile(), null, 2);
    let output = rawJson;
    let ext = 'clearform.json';

    if (encrypt) {
      const pass = window.prompt(
        'Enter an encryption passphrase (at least 8 characters). Keep it safe — ClearForm cannot recover lost passphrases:'
      );
      if (!pass) return;
      try {
        output = await platform.encryptProject(rawJson, pass);
        ext = 'clearform.enc';
      } catch (err) {
        window.alert(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    const baseName = documentName.replace(/\.pdf$/i, '');
    const saved = await platform.saveTextFile(
      output,
      `${baseName}.${ext}`,
      encrypt ? 'Encrypted ClearForm Project' : 'ClearForm Project',
      [encrypt ? 'enc' : 'json']
    );
    if (saved) {
      markSaved();
      announce(`Project saved (${encrypt ? 'encrypted' : 'standard'}).`);
    }
  };

  const handleOpenProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let text = await file.text();
      if (isEncryptedEnvelope(text)) {
        const pass = window.prompt('This project file is encrypted. Enter its passphrase:');
        if (!pass) return;
        text = await platform.decryptProject(text, pass);
      }
      const parsed = JSON.parse(text) as ProjectFile;
      if (documentSha256 && parsed.documentSha256 && parsed.documentSha256 !== documentSha256) {
        const proceed = window.confirm(
          `This project was saved for "${parsed.documentName}", which differs from the currently open PDF. Apply overlays anyway?`
        );
        if (!proceed) return;
      }
      applyProjectFile(parsed);
    } catch (err) {
      window.alert(`Could not load project: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleExportPdf = async () => {
    if (!originalPdfBytes) return;
    setBusyBanner('Exporting printable PDF (original document remains untouched)…');
    try {
      const exportedBytes = await exportCompletedPdf(originalPdfBytes, overlays);
      const outName = `${documentName.replace(/\.pdf$/i, '')}-completed.pdf`;
      const saved = await platform.saveBinaryFile(exportedBytes, outName, 'PDF Document', ['pdf']);
      if (saved) {
        announce(`Exported printable PDF ${outName}. Remember to sign physically in ink where required.`);
      }
    } catch (err) {
      window.alert(`PDF export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyBanner(null);
    }
  };

  const handleExplainCurrentField = async () => {
    const field = overlays.find((f) => f.id === selectedFieldId);
    if (!field) return;
    setRightTab('assistant');
    try {
      const res = await explainFieldWithAi({
        ai,
        field,
        pageText: pageTexts[field.pageIndex],
        guidanceDocs: useProjectStore.getState().guidanceDocs,
        targetLanguage: speech.dictationLanguage !== 'auto' ? speech.dictationLanguage : 'en',
      });
      setExplanation(res);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleDictation = async () => {
    if (isDictating && dictationRef.current) {
      setDictationStatus('Transcribing speech locally…');
      setIsDictating(false);
      try {
        const res = await dictationRef.current.stopAndTranscribe();
        dictationRef.current = null;
        setLastTranscript(res.text);
        setDictationStatus('');
        if (!res.text) return;

        const cmd = parseVoiceUtterance(res.text);
        const state = useProjectStore.getState();
        const idx = state.overlays.findIndex((f) => f.id === state.selectedFieldId);
        const active = idx >= 0 ? state.overlays[idx] : undefined;

        switch (cmd.type) {
          case 'next_field':
            if (state.overlays[idx + 1]) {
              selectField(state.overlays[idx + 1].id);
              setCurrentPage(state.overlays[idx + 1].pageIndex);
            }
            break;
          case 'previous_field':
            if (idx > 0 && state.overlays[idx - 1]) {
              selectField(state.overlays[idx - 1].id);
              setCurrentPage(state.overlays[idx - 1].pageIndex);
            }
            break;
          case 'explain_field':
            await handleExplainCurrentField();
            break;
          case 'read_question':
            if (active) speakTextAloud(active.label, { rate: speech.ttsRate });
            break;
          case 'read_answer':
            if (active) speakTextAloud(active.value || 'This field is currently empty.', { rate: speech.ttsRate });
            break;
          case 'clear_field':
            if (active && active.kind !== 'signature_marker') updateOverlay(active.id, { value: '' }, true);
            break;
          case 'undo':
            undo();
            break;
          case 'check_box':
            if (active && active.kind === 'checkbox') updateOverlay(active.id, { checked: true }, true);
            break;
          case 'uncheck_box':
            if (active && active.kind === 'checkbox') updateOverlay(active.id, { checked: false }, true);
            break;
          case 'open_guided_mode':
            setGuidedMode(true);
            break;
          case 'dictate_text':
            if (active && active.kind !== 'signature_marker' && active.kind !== 'checkbox') {
              const combined = active.value ? `${active.value} ${cmd.text}` : cmd.text;
              updateOverlay(active.id, { value: combined }, true);
              announce(`Inserted dictated text into ${active.label}.`);
            }
            break;
        }
      } catch (err) {
        setDictationStatus('');
        window.alert(`Dictation failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    try {
      const session = await startDictationSession(speech);
      dictationRef.current = session;
      setIsDictating(true);
      setDictationStatus('Listening… speak clearly, then click Stop & Transcribe.');
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestoreDraft = async (draftId: string) => {
    const raw = await platform.loadDraft(draftId);
    if (!raw) return;
    try {
      applyProjectFile(JSON.parse(raw) as ProjectFile);
    } catch {
      window.alert('Selected draft could not be parsed.');
    }
  };

  const currentPageNeedsOcr = Boolean(originalPdfBytes) && pageLikelyNeedsOcr(pageTexts[currentPage]);
  const usingBuiltinAi = isBuiltInBrowserAi(ai);
  const aiIsLocal = usingBuiltinAi || isLoopbackEndpoint(ai.baseUrl);
  const privacyLabel = !ai.enabled
    ? '100% Local Offline'
    : usingBuiltinAi
      ? 'Built-In Local AI (On-Device)'
      : aiIsLocal
        ? 'Local AI (localhost)'
        : ai.allowExternalEndpoint
          ? 'External AI (Opted In)'
          : '100% Local (External Blocked)';

  return (
    <div className={viewMode === 'home' ? 'landing-root' : 'app-shell'} data-pdf-rev={pdfReadyVersion}>
      {/* Live region for NVDA, JAWS, Narrator, and VoiceOver */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {statusAnnouncement}
      </div>

      {/* Shared hidden PDF input so Home page and Workspace both open PDFs seamlessly */}
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setViewMode('workspace');
          await openPdfFromBytes(f.name, new Uint8Array(await f.arrayBuffer()));
          e.target.value = '';
        }}
      />

      {viewMode === 'home' ? (
        <LandingPage
          hasOpenDocument={Boolean(originalPdfBytes)}
          openDocumentName={documentName}
          onEnterWorkspace={() => setViewMode('workspace')}
          onOpenPdf={() => {
            void handleOpenPdfTrigger();
          }}
          onScanPhoto={() => setPhotoModalOpen(true)}
          onTryPracticeForm={() => {
            setViewMode('workspace');
            void handleLoadSamplePoa();
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenDisclaimer={() => setDisclaimerOpen(true)}
        />
      ) : (
        <>
          {/* Top Application Header */}
          <header className="top-bar">
            <div className="top-bar-group">
              <button
                type="button"
                className="brand-logo-btn"
                onClick={() => setViewMode('home')}
                aria-label="ClearForm — Return to Home page"
                title="Return to ClearForm Home page"
              >
                <img src="/clearform-logo.png" alt="ClearForm" className="brand-logo-img" />
              </button>
              <span
                className={`privacy-badge ${!aiIsLocal && ai.enabled && ai.allowExternalEndpoint ? 'external' : ''}`}
                title="Where your document data is processed"
              >
                <ShieldCheck size={14} aria-hidden="true" />
                {privacyLabel}
              </span>
              {documentName && (
                <span className="badge" title={documentName}>
                  {documentName}
                </span>
              )}
            </div>

            <div className="top-bar-group">
              <button type="button" className="btn btn-primary" onClick={handleOpenPdfTrigger}>
                <FileUp size={17} aria-hidden="true" />
                Open PDF
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setPhotoModalOpen(true)}
                title="Take a photo of a physical paper form or import photos to detect and fill it in"
              >
                <Camera size={17} aria-hidden="true" />
                Scan Photo
              </button>
              <button
                type="button"
                className={`btn ${rightTab === 'guidance' ? 'btn-active' : ''}`}
                onClick={() => {
                  setGuidedMode(false);
                  setRightTab('guidance');
                }}
                title="Import & browse connected 'How to fill in this form' guidance documents"
              >
                <BookOpen size={17} aria-hidden="true" />
                Guidance ({guidanceDocs.length})
              </button>

              <button
                type="button"
                className="btn"
                disabled={!originalPdfBytes}
                onClick={handleDetectFields}
                title="Automatically detect boxes, blank lines, checkboxes, comb grids, and AcroForm fields"
              >
                <ScanSearch size={17} aria-hidden="true" />
                Detect Fields
              </button>

              <button
                type="button"
                className={`btn ${currentPageNeedsOcr ? 'btn-active' : ''}`}
                disabled={!originalPdfBytes}
                onClick={handleRunOcrCurrentPage}
                title="Run local Tesseract OCR on scanned pages"
              >
                <Eye size={17} aria-hidden="true" />
                {currentPageNeedsOcr ? 'Run OCR (Scanned Page)' : 'OCR Page'}
              </button>

              <button
                type="button"
                className={`btn ${guidedMode ? 'btn-active' : ''}`}
                disabled={!originalPdfBytes}
                onClick={() => setGuidedMode((g) => !g)}
                title="Switch between Full Editor and simplified one-question-at-a-time Guided Mode"
              >
                <Compass size={17} aria-hidden="true" />
                {guidedMode ? 'Full Editor' : 'Guided Mode'}
              </button>

              <button
                type="button"
                className="btn"
                disabled={!originalPdfBytes}
                onClick={() => projectInputRef.current?.click()}
                title="Reopen a saved ClearForm project (.json or encrypted .enc)"
              >
                <FolderOpen size={17} aria-hidden="true" />
                Load Project
              </button>
              <input
                ref={projectInputRef}
                type="file"
                accept=".json,.enc"
                hidden
                onChange={handleOpenProjectFile}
              />

              <button
                type="button"
                className="btn"
                disabled={!originalPdfBytes}
                onClick={() => handleSaveProject(false)}
                title="Save editable ClearForm project"
              >
                <Save size={17} aria-hidden="true" />
                Save
              </button>

              <button
                type="button"
                className="btn"
                disabled={!originalPdfBytes}
                onClick={() => handleSaveProject(true)}
                title="Save passphrase-encrypted ClearForm project (AES-256-GCM)"
              >
                <Lock size={17} aria-hidden="true" />
                Encrypt Save
              </button>

              <button
                type="button"
                className="btn btn-primary"
                disabled={!originalPdfBytes}
                onClick={() => setValidationOpen(true)}
              >
                <Download size={17} aria-hidden="true" />
                Review &amp; Export PDF
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => setSettingsOpen(true)}
                aria-label="Open Settings"
              >
                <Settings size={17} aria-hidden="true" />
                Settings
              </button>
            </div>
          </header>

          {/* Progress / Busy Status Banner */}
          {busyBanner && (
            <div
              role="status"
              style={{
                padding: '0.45rem 1rem',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontWeight: 700,
                borderBottom: '2px solid var(--accent)',
                fontSize: '0.9rem',
              }}
            >
              {busyBanner}
            </div>
          )}

          {/* Main Content: Guided Mode OR Standard 3-Panel Accessible Workspace */}
          {guidedMode ? (
            <GuidedModeView
              pdfProxy={pdfHandleRef.current?.proxy ?? null}
              isDictating={isDictating}
              onToggleDictation={handleToggleDictation}
              explanation={explanation}
              onExplainCurrent={handleExplainCurrentField}
              onExitGuidedMode={() => setGuidedMode(false)}
            />
          ) : (
            <div className="workspace-grid">
              <LeftSidebar pdfProxy={pdfHandleRef.current?.proxy ?? null} />

              <PdfWorkspace
                pdfProxy={pdfHandleRef.current?.proxy ?? null}
                onOpenPdfTrigger={handleOpenPdfTrigger}
                onScanPhotoTrigger={() => setPhotoModalOpen(true)}
                onLoadSamplePoa={handleLoadSamplePoa}
              />

              <aside className="panel panel-right" aria-label="Field editor, connected guidance, and AI assistant">
                <div className="panel-tabs" role="tablist" aria-label="Right inspector tabs">
                  <button
                    type="button"
                    role="tab"
                    className="panel-tab"
                    aria-selected={rightTab === 'field'}
                    onClick={() => setRightTab('field')}
                  >
                    Field
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="panel-tab"
                    aria-selected={rightTab === 'guidance'}
                    onClick={() => setRightTab('guidance')}
                  >
                    <BookOpen size={14} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    Guidance ({guidanceDocs.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="panel-tab"
                    aria-selected={rightTab === 'assistant'}
                    onClick={() => setRightTab('assistant')}
                  >
                    <Sparkles size={14} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    AI &amp; Voice
                  </button>
                </div>

                <div className="panel-scroll">
                  {rightTab === 'field' ? (
                    <FieldInspector
                      onSpeakField={(txt) =>
                        speakTextAloud(txt, { rate: speech.ttsRate, voiceName: speech.ttsVoiceName })
                      }
                      onDictateToField={handleToggleDictation}
                      onAskAiForField={handleExplainCurrentField}
                      isDictating={isDictating}
                    />
                  ) : rightTab === 'guidance' ? (
                    <GuidanceHubPanel onAskAiSimplify={handleSimplifyGuidanceRule} />
                  ) : (
                    <AiAssistantPanel
                      isDictating={isDictating}
                      dictationStatus={dictationStatus}
                      lastTranscript={lastTranscript}
                      onToggleDictation={handleToggleDictation}
                      explanation={explanation}
                      onSetExplanation={setExplanation}
                    />
                  )}
                </div>
              </aside>
            </div>
          )}

          {/* Footer with legal reminder, feedback link & auto-save indicator */}
          <footer className="footer-bar">
            <span>
              Original PDF is never altered.{' '}
              {lastSavedAt ? `Local draft saved at ${new Date(lastSavedAt).toLocaleTimeString()}.` : 'Local-first privacy — zero telemetry.'}
            </span>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <a
                href="/feedback.html"
                className="btn btn-compact"
                style={{ minHeight: 28, fontSize: '0.78rem' }}
              >
                Send Feedback
              </a>
              <a
                href="/privacy.html"
                className="btn btn-compact"
                style={{ minHeight: 28, fontSize: '0.78rem' }}
              >
                Privacy
              </a>
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => setDisclaimerOpen(true)}
                style={{ minHeight: 28, fontSize: '0.78rem' }}
              >
                <ShieldAlert size={14} aria-hidden="true" />
                Legal Disclaimer (Not Legal Advice)
              </button>
            </div>
          </footer>
        </>
      )}

      {/* Modals */}
      <DisclaimerModal
        open={(viewMode === 'workspace' && !accessibility.disclaimerAccepted) || disclaimerOpen}
        mustAcknowledge={viewMode === 'workspace' && !accessibility.disclaimerAccepted}
        onAccept={() => {
          acceptDisclaimer();
          setDisclaimerOpen(false);
        }}
        onClose={() => setDisclaimerOpen(false)}
      />

      <ValidationModal
        open={validationOpen}
        onClose={() => setValidationOpen(false)}
        onExportConfirmed={handleExportPdf}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onRestoreDraft={handleRestoreDraft}
      />

      <PhotoCaptureModal
        open={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        onCompletePdf={(params) => {
          setViewMode('workspace');
          void handleScannedPhotoPdfReady(params);
        }}
      />
    </div>
  );
};

export default App;
