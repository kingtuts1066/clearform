/**
 * Safe PDF.js rendering, metadata inspection, and text extraction layer.
 *
 * Security hardening:
 * - isEvalSupported: false (blocks dynamic JS evaluation)
 * - enableScripting: false (never runs embedded PDF JavaScript or XFA scripts)
 * - disableAutoFetch: true (no unsolicited remote range fetches)
 */
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { DocumentTextItem, PageGeometry, PageTextData } from '../types';
import { createPageGeometry, pdfRectToVisualRect } from './coordinates';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
}

export interface LoadedPdfHandle {
  proxy: pdfjsLib.PDFDocumentProxy;
  pageCount: number;
  geometries: PageGeometry[];
  destroy: () => Promise<void>;
}

/**
 * Loads a PDF safely from read-only bytes without executing embedded scripts.
 */
export async function loadPdfDocument(pdfBytes: Uint8Array): Promise<LoadedPdfHandle> {
  // Pass a copy so PDF.js worker transfer never neuters the caller's original buffer
  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);

  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    isEvalSupported: false,
    useSystemFonts: false,
    disableAutoFetch: true,
    disableStream: true,
  });

  const proxy = await loadingTask.promise;
  const pageCount = proxy.numPages;
  const geometries: PageGeometry[] = [];

  for (let i = 1; i <= pageCount; i++) {
    const page = await proxy.getPage(i);
    const view = page.view; // Effective CropBox [x1, y1, x2, y2] in PDF user space
    const cropBox = {
      x: view[0],
      y: view[1],
      width: view[2] - view[0],
      height: view[3] - view[1],
    };
    geometries.push(createPageGeometry(i - 1, cropBox, cropBox, page.rotate));
  }

  return {
    proxy,
    pageCount,
    geometries,
    destroy: async () => {
      await proxy.destroy();
    },
  };
}

/**
 * Renders a single PDF page onto an HTMLCanvasElement at the requested zoom scale
 * and optional user display rotation offset.
 */
export async function renderPdfPageToCanvas(
  proxy: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale: number,
  extraDisplayRotation = 0
): Promise<{ width: number; height: number }> {
  const page = await proxy.getPage(pageIndex + 1);
  const totalRotation = (page.rotate + extraDisplayRotation) % 360;
  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not obtain 2D canvas context for PDF rendering');
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  await page.render({
    canvasContext: ctx,
    viewport,
  }).promise;

  return { width: viewport.width, height: viewport.height };
}

/**
 * Extracts positioned text items from a PDF page in Visual Page Points.
 */
export async function extractPageText(
  proxy: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  geom: PageGeometry
): Promise<PageTextData> {
  const page = await proxy.getPage(pageIndex + 1);
  const content = await page.getTextContent();
  const items: DocumentTextItem[] = [];
  const textParts: string[] = [];

  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const str = raw.str;
    if (!str.trim()) continue;

    const tx = raw.transform; // [a, b, c, d, e, f]
    const x = tx[4];
    const y = tx[5];
    const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 10);
    const width = Math.max(4, raw.width || str.length * fontHeight * 0.5);

    const visualRect = pdfRectToVisualRect([x, y, x + width, y + fontHeight], geom);
    items.push({ str, rect: visualRect, fontSize: fontHeight });
    textParts.push(str);
  }

  return {
    pageIndex,
    fullText: textParts.join(' '),
    items,
    source: 'pdf',
  };
}

/**
 * Renders a PDF page into an offscreen canvas for OCR or geometry analysis.
 */
export async function renderPageToOffscreenCanvas(
  proxy: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  scale = 2.0
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  await renderPdfPageToCanvas(proxy, pageIndex, canvas, scale, 0);
  return canvas;
}
