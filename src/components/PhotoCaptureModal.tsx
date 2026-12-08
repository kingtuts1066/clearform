import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  RotateCw,
  Trash2,
  Timer,
  CheckCircle2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Crop,
} from 'lucide-react';
import {
  DEFAULT_FULL_QUAD,
  renderEnhancedScanCanvas,
  type QuadCorners,
  type ScanFilterMode,
} from '../scan/imageEnhance';
import {
  buildPdfFromScannedPages,
  dataUrlToBytes,
  type PaperSizePreset,
  type ScannedPageInput,
} from '../scan/photoToPdf';

interface StagedPhotoPage {
  id: string;
  name: string;
  sourceDataUrl: string;
  rotationDeg: 0 | 90 | 180 | 270;
  corners: QuadCorners;
  filter: ScanFilterMode;
}

interface PhotoCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCompletePdf: (params: {
    fileName: string;
    pdfBytes: Uint8Array;
    autoOcrAndDetect: boolean;
  }) => void;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode photo image.'));
    img.src = src;
  });
}

function cloneQuad(q: QuadCorners): QuadCorners {
  return [
    { ...q[0] },
    { ...q[1] },
    { ...q[2] },
    { ...q[3] },
  ];
}

export const PhotoCaptureModal: React.FC<PhotoCaptureModalProps> = ({
  open,
  onClose,
  onCompletePdf,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<'upload' | 'camera'>('upload');
  const [cameraActive, setCameraActive] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [timerSeconds, setTimerSeconds] = useState<0 | 3>(3);
  const [countdown, setCountdown] = useState<number | null>(null);

  const [pages, setPages] = useState<StagedPhotoPage[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [editingCorners, setEditingCorners] = useState(false);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);

  const [paperSize, setPaperSize] = useState<PaperSizePreset>('a4');
  const [autoOcrAndDetect, setAutoOcrAndDetect] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePage = pages[activeIdx];

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
    setCountdown(null);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => stopCamera();
  }, [open]);

  const startCamera = async (deviceId?: string) => {
    setErrorMsg(null);
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera access is not available in this browser/WebView. You can still upload photo files below.');
      return;
    }
    try {
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 2400 }, height: { ideal: 1800 } }
          : { facingMode: { ideal: 'environment' }, width: { ideal: 2400 }, height: { ideal: 1800 } },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const cams = allDevices.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (!deviceId && cams[0]) setSelectedDeviceId(cams[0].deviceId);
    } catch (err) {
      setErrorMsg(
        `Could not start camera: ${err instanceof Error ? err.message : String(err)}. Check camera permission or upload photos from your device.`
      );
    }
  };

  const captureCameraFrameNow = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const nextPage: StagedPhotoPage = {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `Captured Page ${pages.length + 1}`,
      sourceDataUrl: dataUrl,
      rotationDeg: 0,
      corners: cloneQuad(DEFAULT_FULL_QUAD),
      filter: 'document-scan',
    };
    setPages((prev) => {
      const updated = [...prev, nextPage];
      setActiveIdx(updated.length - 1);
      return updated;
    });
    setMode('upload');
    stopCamera();
  };

  const triggerCapture = () => {
    if (timerSeconds === 0) {
      captureCameraFrameNow();
      return;
    }
    setCountdown(timerSeconds);
    let remaining = timerSeconds;
    const iv = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(iv);
        setCountdown(null);
        captureCameraFrameNow();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMsg(null);
    const added: StagedPhotoPage[] = [];
    for (const file of files) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
        reader.readAsDataURL(file);
      });
      added.push({
        id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        sourceDataUrl: dataUrl,
        rotationDeg: 0,
        corners: cloneQuad(DEFAULT_FULL_QUAD),
        filter: 'document-scan',
      });
    }
    setPages((prev) => {
      const next = [...prev, ...added];
      setActiveIdx(prev.length);
      return next;
    });
    e.target.value = '';
  };

  // Render live enhanced preview of the selected photo page
  useEffect(() => {
    if (!open || !activePage || !previewCanvasRef.current) return;
    let cancelled = false;
    loadImageElement(activePage.sourceDataUrl)
      .then((img) => {
        if (cancelled || !previewCanvasRef.current) return;
        const rendered = renderEnhancedScanCanvas(img, {
          rotationDeg: activePage.rotationDeg,
          // While dragging 4 corners, show unwarped rotated image so corners align with edges
          corners: editingCorners ? DEFAULT_FULL_QUAD : activePage.corners,
          filter: editingCorners ? 'original' : activePage.filter,
          maxDimension: 900,
        });
        const dst = previewCanvasRef.current;
        dst.width = rendered.width;
        dst.height = rendered.height;
        const ctx = dst.getContext('2d');
        ctx?.drawImage(rendered, 0, 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, activePage, editingCorners]);

  // Dragging 4-corner perspective handles
  useEffect(() => {
    if (draggingCorner === null || !activePage) return;
    const onMove = (e: MouseEvent) => {
      const box = cropBoxRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0 || box.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - box.top) / box.height));
      setPages((prev) =>
        prev.map((p, idx) => {
          if (idx !== activeIdx) return p;
          const nextQ = cloneQuad(p.corners);
          nextQ[draggingCorner] = { x: nx, y: ny };
          return { ...p, corners: nextQ };
        })
      );
    };
    const onUp = () => setDraggingCorner(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingCorner, activeIdx, activePage]);

  if (!open) return null;

  const updateActivePage = (patch: Partial<StagedPhotoPage>) => {
    setPages((prev) => prev.map((p, idx) => (idx === activeIdx ? { ...p, ...patch } : p)));
  };

  const movePageOrder = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setPages(next);
    setActiveIdx(target);
  };

  const handleBuildPdf = async () => {
    if (pages.length === 0) return;
    setErrorMsg(null);
    setBusyMsg('Cleaning photographed pages and building printable PDF locally…');
    try {
      const encodedPages: ScannedPageInput[] = [];
      for (let i = 0; i < pages.length; i++) {
        setBusyMsg(`Processing scanned page ${i + 1} of ${pages.length}…`);
        const p = pages[i];
        const img = await loadImageElement(p.sourceDataUrl);
        const fullCanvas = renderEnhancedScanCanvas(img, {
          rotationDeg: p.rotationDeg,
          corners: p.corners,
          filter: p.filter,
          maxDimension: 1800,
        });
        const dataUrl = fullCanvas.toDataURL('image/jpeg', 0.9);
        encodedPages.push(dataUrlToBytes(dataUrl));
      }

      const pdfBytes = await buildPdfFromScannedPages(encodedPages, paperSize);
      const stamp = new Date().toISOString().slice(0, 10);
      stopCamera();
      setPages([]);
      onCompletePdf({
        fileName: `Scanned-Paper-Form-${stamp}.pdf`,
        pdfBytes,
        autoOcrAndDetect,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="scan-modal-title">
      <div className="modal-dialog" style={{ width: 'min(920px, 96vw)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2 id="scan-modal-title" style={{ margin: 0 }}>
            <Camera size={22} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 8 }} />
            Scan Physical Paper Form (Photo or Camera)
          </h2>
          <button type="button" className="btn btn-compact" onClick={() => { stopCamera(); onClose(); }}>
            Cancel
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Take photos of a paper form with your webcam/document camera or upload phone photos.
          ClearForm cleans lighting shadows locally, converts pages to a printable PDF, and detects
          boxes, blank lines, and checkboxes automatically.
        </p>

        {/* Source Mode Selector */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className={`btn btn-compact ${mode === 'upload' ? 'btn-active' : ''}`}
            onClick={() => {
              stopCamera();
              setMode('upload');
              fileInputRef.current?.click();
            }}
          >
            <Upload size={16} aria-hidden="true" />
            Upload Photo(s) (JPG / PNG / WebP)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={handlePhotoUpload}
          />
          <button
            type="button"
            className={`btn btn-compact ${mode === 'camera' ? 'btn-active' : ''}`}
            onClick={() => {
              setMode('camera');
              void startCamera(selectedDeviceId || undefined);
            }}
          >
            <Camera size={16} aria-hidden="true" />
            Take Photo with Camera
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="card card-subtle" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
            {errorMsg}
          </div>
        )}

        {/* Live Camera Viewfinder */}
        {mode === 'camera' && (
          <div className="card" style={{ alignItems: 'center' }}>
            <div style={{ position: 'relative', width: '100%', maxWidth: 640, background: '#000', borderRadius: 8, overflow: 'hidden' }}>
              <video ref={videoRef} playsInline muted style={{ width: '100%', display: 'block' }} />
              {countdown !== null && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(0,0,0,0.45)',
                    color: '#fff',
                    fontSize: '4.5rem',
                    fontWeight: 900,
                  }}
                >
                  {countdown}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', justifyContent: 'center' }}>
              {devices.length > 1 && (
                <select
                  aria-label="Choose camera"
                  className="select"
                  style={{ width: 'auto' }}
                  value={selectedDeviceId}
                  onChange={(e) => {
                    setSelectedDeviceId(e.target.value);
                    void startCamera(e.target.value);
                  }}
                >
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className={`btn btn-compact ${timerSeconds === 3 ? 'btn-active' : ''}`}
                onClick={() => setTimerSeconds((t) => (t === 3 ? 0 : 3))}
                title="3-second delay helps keep the camera steady if you have hand tremors"
              >
                <Timer size={16} aria-hidden="true" />
                {timerSeconds === 3 ? '3s Steady Timer: ON' : 'Instant Shutter'}
              </button>

              <button
                type="button"
                className="btn btn-primary"
                disabled={!cameraActive || countdown !== null}
                onClick={triggerCapture}
              >
                <Camera size={18} aria-hidden="true" />
                {countdown !== null ? `Hold Steady (${countdown})…` : 'Capture Page'}
              </button>
            </div>
          </div>
        )}

        {/* Multi-Page Staged Photos Editor */}
        {pages.length > 0 && activePage && (
          <div style={{ display: 'grid', gridTemplateColumns: '210px 1fr', gap: '0.85rem' }}>
            {/* Page list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: 420, overflowY: 'auto' }}>
              <strong style={{ fontSize: '0.88rem' }}>Pages ({pages.length})</strong>
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  className={`card ${idx === activeIdx ? 'card-subtle' : ''}`}
                  style={{
                    padding: '0.45rem',
                    borderColor: idx === activeIdx ? 'var(--accent)' : undefined,
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    setActiveIdx(idx);
                    setEditingCorners(false);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                    <strong>Page {idx + 1}</strong>
                    <div style={{ display: 'flex', gap: 3 }}>
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ minHeight: 28, padding: '2px 5px' }}
                        disabled={idx === 0}
                        aria-label={`Move page ${idx + 1} up`}
                        onClick={(e) => { e.stopPropagation(); movePageOrder(idx, -1); }}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ minHeight: 28, padding: '2px 5px' }}
                        disabled={idx === pages.length - 1}
                        aria-label={`Move page ${idx + 1} down`}
                        onClick={(e) => { e.stopPropagation(); movePageOrder(idx, 1); }}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-compact btn-danger"
                        style={{ minHeight: 28, padding: '2px 5px' }}
                        aria-label={`Remove page ${idx + 1}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPages((prev) => prev.filter((_, i) => i !== idx));
                          setActiveIdx((cur) => Math.max(0, Math.min(cur, pages.length - 2)));
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.name}
                  </div>
                </div>
              ))}
            </div>

            {/* Active Page Cleanup & 4-Corner Straighten Preview */}
            <div className="card" style={{ gap: '0.6rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() =>
                    updateActivePage({
                      rotationDeg: ((activePage.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
                    })
                  }
                >
                  <RotateCw size={15} aria-hidden="true" />
                  Rotate 90°
                </button>

                <select
                  aria-label="Scan cleanup filter"
                  className="select"
                  style={{ width: 'auto', minHeight: 36 }}
                  value={activePage.filter}
                  onChange={(e) => updateActivePage({ filter: e.target.value as ScanFilterMode })}
                >
                  <option value="document-scan">Clean Document Scan (Remove Shadows)</option>
                  <option value="high-contrast-bw">High-Contrast Black &amp; White</option>
                  <option value="original">Original Colour Photo</option>
                </select>

                <button
                  type="button"
                  className={`btn btn-compact ${editingCorners ? 'btn-active' : ''}`}
                  onClick={() => setEditingCorners((v) => !v)}
                >
                  <Crop size={15} aria-hidden="true" />
                  {editingCorners ? 'Apply Straightened Corners' : 'Straighten 4 Corners'}
                </button>

                {editingCorners && (
                  <button
                    type="button"
                    className="btn btn-compact"
                    onClick={() => updateActivePage({ corners: cloneQuad(DEFAULT_FULL_QUAD) })}
                  >
                    <RefreshCw size={14} />
                    Reset Corners
                  </button>
                )}
              </div>

              {editingCorners && (
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--accent)', fontWeight: 700 }}>
                  Drag the 4 orange corner handles to the four corners of your paper sheet, then
                  click “Apply Straightened Corners”.
                </p>
              )}

              <div
                ref={cropBoxRef}
                style={{
                  position: 'relative',
                  alignSelf: 'center',
                  maxHeight: 360,
                  maxWidth: '100%',
                  border: '2px solid var(--border-color)',
                  background: '#111',
                  userSelect: 'none',
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  style={{ display: 'block', maxHeight: 356, maxWidth: '100%', height: 'auto' }}
                />

                {editingCorners && (
                  <>
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                    >
                      <polygon
                        points={activePage.corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                        fill="rgba(37, 99, 235, 0.16)"
                        stroke="#f59e0b"
                        strokeWidth="0.9"
                      />
                    </svg>
                    {activePage.corners.map((c, cIdx) => (
                      <button
                        key={cIdx}
                        type="button"
                        aria-label={`Corner handle ${cIdx + 1}`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setDraggingCorner(cIdx);
                        }}
                        style={{
                          position: 'absolute',
                          left: `${c.x * 100}%`,
                          top: `${c.y * 100}%`,
                          transform: 'translate(-50%, -50%)',
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          border: '3px solid #ffffff',
                          background: '#f59e0b',
                          cursor: 'grab',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.45)',
                        }}
                      />
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Output Options & Convert Button */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            paddingTop: '0.75rem',
            borderTop: '2px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.86rem', fontWeight: 700 }}>
              Paper Size:
              <select
                className="select"
                style={{ width: 'auto', minHeight: 36 }}
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PaperSizePreset)}
              >
                <option value="a4">A4 (UK / International)</option>
                <option value="letter">US Letter</option>
                <option value="auto">Original Photo Aspect</option>
              </select>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem' }}>
              <input
                type="checkbox"
                checked={autoOcrAndDetect}
                onChange={(e) => setAutoOcrAndDetect(e.target.checked)}
                style={{ width: 20, height: 20 }}
              />
              Auto-run Local OCR &amp; Detect Form Fields
            </label>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={pages.length === 0 || Boolean(busyMsg)}
            onClick={handleBuildPdf}
          >
            <CheckCircle2 size={18} aria-hidden="true" />
            {busyMsg ?? `Convert ${pages.length} Page${pages.length === 1 ? '' : 's'} to Fillable PDF`}
          </button>
        </div>
      </div>
    </div>
  );
};
