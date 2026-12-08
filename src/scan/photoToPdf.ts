/**
 * Multi-Page Photo-to-PDF Converter (Feature 1).
 *
 * Wraps one or more cleaned paper-form photographs (PNG or JPEG) into a standard
 * printable multi-page PDF document (A4, US Letter, or Auto aspect ratio) using pdf-lib.
 */
import { PDFDocument } from 'pdf-lib';

export type PaperSizePreset = 'a4' | 'letter' | 'auto';

export interface ScannedPageInput {
  bytes: Uint8Array;
  mimeType: 'image/jpeg' | 'image/png';
}

const PAPER_POINTS: Record<'a4' | 'letter', { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

export function dataUrlToBytes(dataUrl: string): {
  bytes: Uint8Array;
  mimeType: 'image/jpeg' | 'image/png';
} {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/i);
  if (!match) {
    throw new Error('Expected a PNG or JPEG image data URL');
  }
  const mimeType = match[1].toLowerCase() as 'image/jpeg' | 'image/png';
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { bytes, mimeType };
}

export async function buildPdfFromScannedPages(
  pages: ScannedPageInput[],
  paperSize: PaperSizePreset = 'a4'
): Promise<Uint8Array> {
  if (pages.length === 0) {
    throw new Error('Add at least one photographed page before creating a PDF.');
  }

  const doc = await PDFDocument.create();
  doc.setTitle('ClearForm Scanned Paper Form');
  doc.setCreator('ClearForm Accessible PDF Reader & Overwriter');

  for (const item of pages) {
    const img =
      item.mimeType === 'image/png'
        ? await doc.embedPng(item.bytes)
        : await doc.embedJpg(item.bytes);

    const isLandscape = img.width > img.height;
    let pageW: number;
    let pageH: number;

    if (paperSize === 'auto') {
      // Scale to ~595 pt width preserving exact image aspect ratio
      pageW = isLandscape ? 841.89 : 595.28;
      pageH = pageW * (img.height / Math.max(1, img.width));
    } else {
      const base = PAPER_POINTS[paperSize];
      pageW = isLandscape ? base.height : base.width;
      pageH = isLandscape ? base.width : base.height;
    }

    const page = doc.addPage([pageW, pageH]);
    const margin = 12;
    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;
    const fitScale = Math.min(availW / img.width, availH / img.height);
    const drawW = img.width * fitScale;
    const drawH = img.height * fitScale;

    page.drawImage(img, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  return doc.save();
}
