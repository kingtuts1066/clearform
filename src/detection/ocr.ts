/**
 * Local OCR Engine powered by Tesseract.js Web Worker.
 *
 * Automatically detects scanned/image-only PDF pages (pages with very few native
 * PDF text characters) and runs local OCR without uploading any page image to the cloud.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentTextItem, PageGeometry, PageTextData } from '../types';
import { renderPageToOffscreenCanvas } from '../pdf/renderer';

export interface OcrProgressEvent {
  pageIndex: number;
  status: string;
  progress: number; // 0..1
}

/**
 * Heuristic: returns true when a PDF page appears to be a scanned image lacking embedded text.
 */
export function pageLikelyNeedsOcr(existingText: PageTextData | undefined): boolean {
  if (!existingText) return true;
  const alnum = existingText.fullText.replace(/[^a-zA-Z0-9]/g, '');
  return alnum.length < 25;
}

/**
 * Runs local Tesseract.js OCR on a single rendered PDF page and maps recognized words
 * back to Visual Page Points.
 */
export async function runLocalOcrOnPage(
  pdfProxy: PDFDocumentProxy,
  pageIndex: number,
  geom: PageGeometry,
  language = 'eng',
  onProgress?: (ev: OcrProgressEvent) => void
): Promise<PageTextData> {
  const renderScale = 2.0;
  onProgress?.({ pageIndex, status: 'Rendering page for local OCR...', progress: 0.05 });
  const canvas = await renderPageToOffscreenCanvas(pdfProxy, pageIndex, renderScale);

  const Tesseract = await import('tesseract.js');
  const worker = await Tesseract.createWorker(language, 1, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        onProgress?.({
          pageIndex,
          status: m.status || 'Running local OCR...',
          progress: Math.min(0.99, 0.1 + m.progress * 0.88),
        });
      }
    },
  });

  try {
    const result = await worker.recognize(canvas);
    const items: DocumentTextItem[] = [];
    const scaleX = geom.visualWidth / Math.max(1, canvas.width);
    const scaleY = geom.visualHeight / Math.max(1, canvas.height);

    // Extract word-level bounding boxes from Tesseract blocks/paragraphs/lines/words
    const blocks = result.data.blocks ?? [];
    for (const block of blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          for (const word of line.words ?? []) {
            const text = (word.text ?? '').trim();
            if (!text) continue;
            const b = word.bbox;
            const x = b.x0 * scaleX;
            const y = b.y0 * scaleY;
            const width = Math.max(4, (b.x1 - b.x0) * scaleX);
            const height = Math.max(6, (b.y1 - b.y0) * scaleY);
            items.push({
              str: text,
              rect: { x, y, width, height },
              fontSize: Math.max(7, Math.round(height * 0.85)),
            });
          }
        }
      }
    }

    onProgress?.({ pageIndex, status: 'OCR complete', progress: 1 });
    return {
      pageIndex,
      fullText: result.data.text?.trim() ?? items.map((i) => i.str).join(' '),
      items,
      source: 'ocr',
    };
  } finally {
    await worker.terminate();
  }
}
