import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Undo2,
  Redo2,
  Copy,
  ClipboardPaste,
  Type,
  AlignLeft,
  Grid,
  CheckSquare,
  Calendar,
  PenTool,
  MousePointer2,
  Upload,
  Camera,
} from 'lucide-react';
import { useProjectStore } from '../state/projectStore';
import { useSettingsStore } from '../state/settingsStore';
import { renderPdfPageToCanvas } from '../pdf/renderer';
import { clampVisualRect, screenPointToVisualPoint, visualRectToScreenRect } from '../pdf/coordinates';
import type { OverlayField, OverlayKind } from '../types';

interface PdfWorkspaceProps {
  pdfProxy: PDFDocumentProxy | null;
  onOpenPdfTrigger: () => void;
  onScanPhotoTrigger: () => void;
  onLoadSamplePoa: () => void;
}

const TOOL_BUTTONS: Array<{
  id: 'select' | OverlayKind;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'select', label: 'Select', icon: <MousePointer2 size={17} aria-hidden="true" /> },
  { id: 'text', label: 'Text', icon: <Type size={17} aria-hidden="true" /> },
  { id: 'multiline', label: 'Multiline', icon: <AlignLeft size={17} aria-hidden="true" /> },
  { id: 'comb', label: 'Char Boxes', icon: <Grid size={17} aria-hidden="true" /> },
  { id: 'checkbox', label: 'Checkbox', icon: <CheckSquare size={17} aria-hidden="true" /> },
  { id: 'date', label: 'Date', icon: <Calendar size={17} aria-hidden="true" /> },
  { id: 'signature_marker', label: 'Sign Here', icon: <PenTool size={17} aria-hidden="true" /> },
];

export const PdfWorkspace: React.FC<PdfWorkspaceProps> = ({
  pdfProxy,
  onOpenPdfTrigger,
  onScanPhotoTrigger,
  onLoadSamplePoa,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 595, height: 842 });
  const [dragState, setDragState] = useState<{
    mode: 'move' | 'resize';
    fieldId: string;
    startClientX: number;
    startClientY: number;
    originRect: OverlayField['rect'];
  } | null>(null);

  const pageCount = useProjectStore((s) => s.pageCount);
  const currentPage = useProjectStore((s) => s.currentPage);
  const geometries = useProjectStore((s) => s.geometries);
  const zoom = useProjectStore((s) => s.zoom);
  const viewRotations = useProjectStore((s) => s.viewRotations);
  const overlays = useProjectStore((s) => s.overlays);
  const selectedFieldId = useProjectStore((s) => s.selectedFieldId);
  const activeTool = useProjectStore((s) => s.activeTool);
  const canUndo = useProjectStore((s) => s.past.length > 0);
  const canRedo = useProjectStore((s) => s.future.length > 0);
  const hasClipboard = useProjectStore((s) => Boolean(s.clipboardField));

  const setCurrentPage = useProjectStore((s) => s.setCurrentPage);
  const setZoom = useProjectStore((s) => s.setZoom);
  const rotatePageView = useProjectStore((s) => s.rotatePageView);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const selectField = useProjectStore((s) => s.selectField);
  const addOverlay = useProjectStore((s) => s.addOverlay);
  const moveOverlay = useProjectStore((s) => s.moveOverlay);
  const updateOverlay = useProjectStore((s) => s.updateOverlay);
  const nudgeOverlay = useProjectStore((s) => s.nudgeOverlay);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const copySelectedField = useProjectStore((s) => s.copySelectedField);
  const pasteField = useProjectStore((s) => s.pasteField);

  const nudgeStep = useSettingsStore((s) => s.accessibility.tremorNudgeStepPt);

  const currentGeom = geometries[currentPage];
  const extraRotation = viewRotations[currentPage] ?? 0;
  const pageOverlays = overlays.filter((o) => o.pageIndex === currentPage);

  useEffect(() => {
    if (!pdfProxy || !canvasRef.current) return;
    let cancelled = false;
    renderPdfPageToCanvas(pdfProxy, currentPage, canvasRef.current, zoom, extraRotation)
      .then((dims) => {
        if (!cancelled) setStageSize(dims);
      })
      .catch(() => {
        // Ignore render interruption when switching pages quickly
      });
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, currentPage, zoom, extraRotation]);

  // Global mouse move / up for dragging or resizing an overlay
  useEffect(() => {
    if (!dragState || !currentGeom) return;

    const handleMove = (e: MouseEvent) => {
      const dxPt = (e.clientX - dragState.startClientX) / zoom;
      const dyPt = (e.clientY - dragState.startClientY) / zoom;
      if (dragState.mode === 'move') {
        const nextRect = clampVisualRect(
          {
            ...dragState.originRect,
            x: dragState.originRect.x + dxPt,
            y: dragState.originRect.y + dyPt,
          },
          currentGeom
        );
        moveOverlay(dragState.fieldId, nextRect, false);
      } else {
        const nextRect = clampVisualRect(
          {
            ...dragState.originRect,
            width: Math.max(14, dragState.originRect.width + dxPt),
            height: Math.max(14, dragState.originRect.height + dyPt),
          },
          currentGeom
        );
        moveOverlay(dragState.fieldId, nextRect, false);
      }
    };

    const handleUp = () => {
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragState, currentGeom, zoom, moveOverlay]);

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentGeom || !stageRef.current) return;
    if (activeTool === 'select') {
      if (e.target === stageRef.current || e.target === canvasRef.current) {
        selectField(null);
      }
      return;
    }

    const bounds = stageRef.current.getBoundingClientRect();
    const clickVisual = screenPointToVisualPoint(
      { x: e.clientX - bounds.left, y: e.clientY - bounds.top },
      zoom
    );

    const defaultsByKind: Record<
      OverlayKind,
      { width: number; height: number; label: string; combCount?: number; category: OverlayField['category'] }
    > = {
      text: { width: 210, height: 26, label: 'Text Field', category: 'general' },
      multiline: { width: 320, height: 84, label: 'Multiline Text', category: 'address' },
      comb: { width: 192, height: 26, label: 'Character Boxes', combCount: 8, category: 'date' },
      checkbox: { width: 18, height: 18, label: 'Checkbox', category: 'checkbox' },
      date: { width: 130, height: 26, label: 'Date', category: 'date' },
      signature_marker: {
        width: 220,
        height: 44,
        label: 'Physical Signature Required (Sign in Ink)',
        category: 'signature',
      },
    };

    const cfg = defaultsByKind[activeTool];
    const rect = clampVisualRect(
      {
        x: clickVisual.x,
        y: clickVisual.y - cfg.height / 2,
        width: cfg.width,
        height: cfg.height,
      },
      currentGeom
    );

    addOverlay({
      pageIndex: currentPage,
      kind: activeTool,
      rect,
      label: `${cfg.label} ${overlays.length + 1}`,
      value: '',
      checked: activeTool === 'checkbox',
      checkboxStyle: 'check',
      combCount: cfg.combCount,
      dateFormat: activeTool === 'date' ? 'DD/MM/YYYY' : undefined,
      fontSize: 12,
      autoFit: true,
      fontFamily: activeTool === 'comb' ? 'courier' : 'helvetica',
      textAlign: activeTool === 'comb' ? 'center' : 'left',
      color: '#0f172a',
      source: 'manual',
      category: cfg.category,
    });
  };

  const handleOverlayKeyDown = (e: React.KeyboardEvent, field: OverlayField) => {
    if (field.locked) return;
    const step = e.shiftKey ? nudgeStep * 3 : nudgeStep;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nudgeOverlay(field.id, -step, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      nudgeOverlay(field.id, step, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nudgeOverlay(field.id, 0, -step);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nudgeOverlay(field.id, 0, step);
    } else if (e.key === ' ' && field.kind === 'checkbox') {
      e.preventDefault();
      updateOverlay(field.id, { checked: !field.checked }, true);
    }
  };

  return (
    <main id="main-workspace" className="centre-column" aria-label="PDF document canvas and overlay editor">
      {/* Editor Toolbar */}
      <div className="editor-toolbar" role="toolbar" aria-label="Document and overlay tools">
        <div className="top-bar-group">
          {TOOL_BUTTONS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className={`btn btn-compact ${activeTool === tool.id ? 'btn-active' : ''}`}
              aria-pressed={activeTool === tool.id}
              disabled={!pdfProxy}
              onClick={() => setActiveTool(tool.id)}
              title={`Tool: ${tool.label}`}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          ))}
        </div>

        <div className="top-bar-group">
          <button
            type="button"
            className="btn btn-compact"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-compact"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-compact"
            onClick={copySelectedField}
            disabled={!selectedFieldId}
            aria-label="Copy selected field"
            title="Copy selected field"
          >
            <Copy size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-compact"
            onClick={pasteField}
            disabled={!hasClipboard || !pdfProxy}
            aria-label="Paste field"
            title="Paste field on current page"
          >
            <ClipboardPaste size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="top-bar-group">
          <button
            type="button"
            className="btn btn-compact"
            disabled={!pdfProxy || currentPage <= 0}
            onClick={() => setCurrentPage(currentPage - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span style={{ fontWeight: 700, fontSize: '0.88rem', minWidth: 82, textAlign: 'center' }}>
            {pdfProxy ? `Page ${currentPage + 1} / ${pageCount}` : 'No PDF'}
          </span>
          <button
            type="button"
            className="btn btn-compact"
            disabled={!pdfProxy || currentPage >= pageCount - 1}
            onClick={() => setCurrentPage(currentPage + 1)}
            aria-label="Next page"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn btn-compact"
            disabled={!pdfProxy}
            onClick={() => setZoom(zoom - 0.15)}
            aria-label="Zoom out"
          >
            <ZoomOut size={17} aria-hidden="true" />
          </button>
          <span style={{ fontWeight: 700, fontSize: '0.85rem', minWidth: 46, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="btn btn-compact"
            disabled={!pdfProxy}
            onClick={() => setZoom(zoom + 0.15)}
            aria-label="Zoom in"
          >
            <ZoomIn size={17} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn btn-compact"
            disabled={!pdfProxy}
            onClick={() => rotatePageView(currentPage, 90)}
            aria-label="Rotate page view 90 degrees"
            title="Rotate page view (display only — original PDF remains untouched)"
          >
            <RotateCw size={17} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Canvas + Overlays Area */}
      <div className="canvas-scroll-area">
        {!pdfProxy ? (
          <div className="empty-dropzone">
            <Upload size={44} aria-hidden="true" color="var(--accent)" />
            <h2 style={{ margin: 0 }}>Open a PDF Form to Get Started</h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: 460 }}>
              ClearForm keeps your original PDF completely unchanged and places a clean,
              accessible, printable overlay on top. Everything stays private on your computer.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={onOpenPdfTrigger}>
                <Upload size={18} aria-hidden="true" />
                Open PDF Document
              </button>
              <button type="button" className="btn btn-primary" onClick={onScanPhotoTrigger}>
                <Camera size={18} aria-hidden="true" />
                Scan Paper Form (Photo / Camera)
              </button>
              <button type="button" className="btn" onClick={onLoadSamplePoa}>
                Try Built-In Practice Form (Fictional POA)
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={stageRef}
            className="pdf-stage"
            onClick={handleStageClick}
            style={{
              width: stageSize.width,
              height: stageSize.height,
              cursor: activeTool === 'select' ? 'default' : 'crosshair',
            }}
          >
            <canvas ref={canvasRef} style={{ display: 'block' }} />

            {/* Overlay layer (rendered at exact zoom scale from canonical visual points) */}
            {extraRotation === 0 &&
              pageOverlays.map((field) => {
                const screen = visualRectToScreenRect(field.rect, zoom);
                const isSelected = selectedFieldId === field.id;
                const fontSizePx = Math.max(9, field.fontSize * zoom);

                return (
                  <div
                    key={field.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${field.label} (${field.kind}) on page ${field.pageIndex + 1}. ${
                      field.kind === 'checkbox'
                        ? field.checked
                          ? 'Checked'
                          : 'Unchecked'
                        : field.value || 'Empty'
                    }`}
                    className={`overlay-box ${isSelected ? 'selected' : ''} ${
                      field.kind === 'signature_marker' ? 'signature-marker' : ''
                    }`}
                    style={{
                      left: screen.x,
                      top: screen.y,
                      width: screen.width,
                      height: screen.height,
                      fontSize: `${fontSizePx}px`,
                      fontFamily:
                        field.fontFamily === 'courier'
                          ? 'Courier New, monospace'
                          : field.fontFamily === 'times'
                            ? 'Georgia, Times New Roman, serif'
                            : 'Arial, Helvetica, sans-serif',
                      color: field.kind === 'signature_marker' ? undefined : field.color,
                      textAlign: field.textAlign,
                      padding: field.kind === 'comb' || field.kind === 'checkbox' ? 0 : '2px 4px',
                      alignItems: field.kind === 'multiline' ? 'flex-start' : 'center',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectField(field.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (field.kind === 'checkbox') {
                        updateOverlay(field.id, { checked: !field.checked }, true);
                      }
                    }}
                    onMouseDown={(e) => {
                      if (activeTool !== 'select' || field.locked) return;
                      e.stopPropagation();
                      selectField(field.id);
                      // Record undo snapshot before starting drag
                      moveOverlay(field.id, field.rect, true);
                      setDragState({
                        mode: 'move',
                        fieldId: field.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        originRect: { ...field.rect },
                      });
                    }}
                    onKeyDown={(e) => handleOverlayKeyDown(e, field)}
                  >
                    {field.kind === 'signature_marker' ? (
                      <span style={{ fontSize: `${Math.max(10, 10 * zoom)}px`, padding: '0 4px' }}>
                        SIGN IN INK HERE (Not auto-filled)
                      </span>
                    ) : field.kind === 'checkbox' ? (
                      <span
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          fontWeight: 800,
                          lineHeight: 1,
                        }}
                      >
                        {field.checked
                          ? field.checkboxStyle === 'cross'
                            ? '✕'
                            : field.checkboxStyle === 'dot'
                              ? '●'
                              : '✓'
                          : ''}
                      </span>
                    ) : field.kind === 'comb' ? (
                      <div
                        className="comb-grid"
                        style={{
                          gridTemplateColumns: `repeat(${Math.max(1, field.combCount ?? 8)}, 1fr)`,
                        }}
                      >
                        {Array.from({ length: Math.max(1, field.combCount ?? 8) }, (_, idx) => (
                          <span key={idx} className="comb-cell">
                            {field.value[idx] ?? ''}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span
                        style={{
                          width: '100%',
                          whiteSpace: field.kind === 'multiline' ? 'pre-wrap' : 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          lineHeight: 1.25,
                        }}
                      >
                        {field.value || (
                          <span style={{ opacity: 0.48, fontStyle: 'italic' }}>{field.label}</span>
                        )}
                      </span>
                    )}

                    {isSelected && !field.locked && (
                      <div
                        className="overlay-resize-handle"
                        title="Drag to resize field"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          moveOverlay(field.id, field.rect, true);
                          setDragState({
                            mode: 'resize',
                            fieldId: field.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            originRect: { ...field.rect },
                          });
                        }}
                      />
                    )}
                  </div>
                );
              })}

            {extraRotation !== 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: 12,
                  left: 12,
                  background: 'var(--warning-soft)',
                  color: 'var(--warning)',
                  border: '2px solid var(--warning)',
                  borderRadius: 8,
                  padding: '0.4rem 0.75rem',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                }}
              >
                Viewing rotated {extraRotation}°. Reset rotation to 0° to edit overlay positions.
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
};
