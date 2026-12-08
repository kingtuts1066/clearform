/**
 * Non-Destructive PDF Export Engine.
 *
 * Clones the original PDF bytes (never mutating the source document) and embeds
 * every completed overlay (text, multiline, comb character boxes, checkmarks/crosses/dots,
 * formatted dates) at exact Visual-to-PDF transformed coordinates across all rotations
 * (0°, 90°, 180°, 270°) and CropBox offsets.
 *
 * Signature markers are intentionally NOT drawn as fake signatures — honoring
 * legal requirements for physical wet-ink signatures and witness declarations.
 */
import { PDFDocument, PDFFont, PDFPage, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { FontFamilyId, OverlayField, PageGeometry } from '../types';
import {
  createPageGeometry,
  pdfTextRotationDegrees,
  visualPointToPdfPoint,
} from './coordinates';

function parseHexColor(hex: string) {
  const clean = hex.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  return rgb(0.05, 0.08, 0.16);
}

/**
 * Strips or transliterates characters outside WinAnsi when standard PDF fonts are used,
 * so export never crashes on uncommon Unicode symbols while preserving readability.
 */
export function sanitizeForWinAnsi(input: string): string {
  const replacements: Record<string, string> = {
    '\u2018': "'",
    '\u2019': "'",
    '\u201C': '"',
    '\u201D': '"',
    '\u2013': '-',
    '\u2014': '-',
    '\u2026': '...',
    '\u00A0': ' ',
    '\u2713': 'X',
    '\u2714': 'X',
  };
  let out = '';
  for (const ch of input) {
    if (replacements[ch]) {
      out += replacements[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || ch === '\n') {
      out += ch;
    } else {
      // Normalize accented characters to Latin base when possible
      const decomposed = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      out += decomposed.replace(/[^\x20-\x7e]/g, '?');
    }
  }
  return out;
}

/**
 * Wraps text into lines fitting within `maxWidth` points using exact font metrics.
 */
export function wrapTextToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safeMax = Math.max(20, maxWidth);
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= safeMax) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
        }
        // Break oversized single word if needed
        if (font.widthOfTextAtSize(word, fontSize) <= safeMax) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= safeMax) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Computes auto-fitted font size so single-line text stays inside the box width & height.
 */
export function computeAutoFitFontSize(
  text: string,
  font: PDFFont,
  preferredSize: number,
  maxWidth: number,
  maxHeight: number,
  minSize = 6
): number {
  let size = Math.min(preferredSize, Math.max(minSize, maxHeight * 0.8));
  if (!text) return size;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) {
    size = Math.max(minSize, Number((size - 0.5).toFixed(1)));
  }
  return size;
}

function extractPageGeometryFromPdfLib(page: PDFPage, pageIndex: number): PageGeometry {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const rot = page.getRotation().angle;
  return createPageGeometry(pageIndex, media, crop, rot);
}

function drawVisualLine(
  page: PDFPage,
  geom: PageGeometry,
  vx1: number,
  vy1: number,
  vx2: number,
  vy2: number,
  thickness: number,
  color: ReturnType<typeof rgb>
) {
  const start = visualPointToPdfPoint({ x: vx1, y: vy1 }, geom);
  const end = visualPointToPdfPoint({ x: vx2, y: vy2 }, geom);
  page.drawLine({ start, end, thickness, color });
}

function drawCheckboxOverlay(
  page: PDFPage,
  geom: PageGeometry,
  field: OverlayField,
  color: ReturnType<typeof rgb>
) {
  if (!field.checked) return;
  const { x, y, width, height } = field.rect;
  const pad = Math.max(2, Math.min(width, height) * 0.18);
  const style = field.checkboxStyle ?? 'check';
  const stroke = Math.max(1.2, Math.min(width, height) * 0.12);

  if (style === 'cross') {
    drawVisualLine(page, geom, x + pad, y + pad, x + width - pad, y + height - pad, stroke, color);
    drawVisualLine(page, geom, x + width - pad, y + pad, x + pad, y + height - pad, stroke, color);
  } else if (style === 'dot') {
    const center = visualPointToPdfPoint({ x: x + width / 2, y: y + height / 2 }, geom);
    const radius = Math.max(2, Math.min(width, height) * 0.28);
    page.drawCircle({ x: center.x, y: center.y, size: radius, color });
  } else {
    // Crisp vector checkmark ✓
    const p1x = x + pad;
    const p1y = y + height * 0.54;
    const p2x = x + width * 0.42;
    const p2y = y + height - pad;
    const p3x = x + width - pad;
    const p3y = y + pad;
    drawVisualLine(page, geom, p1x, p1y, p2x, p2y, stroke, color);
    drawVisualLine(page, geom, p2x, p2y, p3x, p3y, stroke, color);
  }
}

function drawCombOverlay(
  page: PDFPage,
  geom: PageGeometry,
  field: OverlayField,
  font: PDFFont,
  color: ReturnType<typeof rgb>
) {
  const raw = sanitizeForWinAnsi(field.value);
  if (!raw) return;
  const count = Math.max(1, field.combCount ?? 8);
  const cellWidth = field.rect.width / count;
  const fontSize = Math.min(
    field.fontSize,
    Math.max(7, Math.min(field.rect.height * 0.72, cellWidth * 0.78))
  );
  const textRot = degrees(pdfTextRotationDegrees(geom));

  const chars = Array.from(raw).slice(0, count);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (!ch || ch === ' ') continue;
    const chWidth = font.widthOfTextAtSize(ch, fontSize);
    const vx = field.rect.x + i * cellWidth + Math.max(1, (cellWidth - chWidth) / 2);
    const baselineVy = field.rect.y + field.rect.height / 2 + fontSize * 0.34;
    const pdfPt = visualPointToPdfPoint({ x: vx, y: baselineVy }, geom);

    page.drawText(ch, {
      x: pdfPt.x,
      y: pdfPt.y,
      size: fontSize,
      font,
      color,
      rotate: textRot,
    });
  }
}

function drawTextOverlay(
  page: PDFPage,
  geom: PageGeometry,
  field: OverlayField,
  font: PDFFont,
  color: ReturnType<typeof rgb>
) {
  const clean = sanitizeForWinAnsi(field.value);
  if (!clean.trim()) return;

  const padX = 3;
  const padY = 3;
  const innerWidth = Math.max(12, field.rect.width - padX * 2);
  const innerHeight = Math.max(10, field.rect.height - padY * 2);
  const textRot = degrees(pdfTextRotationDegrees(geom));

  if (field.kind === 'multiline') {
    let fontSize = field.fontSize;
    let lines = wrapTextToWidth(clean, font, fontSize, innerWidth);
    const lineHeightFactor = 1.25;

    if (field.autoFit) {
      while (fontSize > 6 && lines.length * fontSize * lineHeightFactor > innerHeight) {
        fontSize = Math.max(6, Number((fontSize - 0.5).toFixed(1)));
        lines = wrapTextToWidth(clean, font, fontSize, innerWidth);
      }
    }

    const lineStep = fontSize * lineHeightFactor;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const lineW = font.widthOfTextAtSize(line, fontSize);
      let vx = field.rect.x + padX;
      if (field.textAlign === 'center') {
        vx = field.rect.x + Math.max(padX, (field.rect.width - lineW) / 2);
      } else if (field.textAlign === 'right') {
        vx = field.rect.x + Math.max(padX, field.rect.width - padX - lineW);
      }
      const baselineVy = field.rect.y + padY + fontSize * 0.88 + i * lineStep;
      const pdfPt = visualPointToPdfPoint({ x: vx, y: baselineVy }, geom);
      page.drawText(line, {
        x: pdfPt.x,
        y: pdfPt.y,
        size: fontSize,
        font,
        color,
        rotate: textRot,
      });
    }
    return;
  }

  // Single-line text or date field
  const singleLine = clean.replace(/\s+/g, ' ').trim();
  const fontSize = field.autoFit
    ? computeAutoFitFontSize(singleLine, font, field.fontSize, innerWidth, innerHeight)
    : field.fontSize;

  const textWidth = font.widthOfTextAtSize(singleLine, fontSize);
  let vx = field.rect.x + padX;
  if (field.textAlign === 'center') {
    vx = field.rect.x + Math.max(padX, (field.rect.width - textWidth) / 2);
  } else if (field.textAlign === 'right') {
    vx = field.rect.x + Math.max(padX, field.rect.width - padX - textWidth);
  }
  const baselineVy = field.rect.y + field.rect.height / 2 + fontSize * 0.34;
  const pdfPt = visualPointToPdfPoint({ x: vx, y: baselineVy }, geom);

  page.drawText(singleLine, {
    x: pdfPt.x,
    y: pdfPt.y,
    size: fontSize,
    font,
    color,
    rotate: textRot,
  });
}

export interface ExportPdfOptions {
  /** Keep original bytes immutable; returns a brand-new printable PDF Uint8Array. */
  flattenAcroForm?: boolean;
}

export async function exportCompletedPdf(
  originalPdfBytes: Uint8Array,
  overlays: OverlayField[],
  options: ExportPdfOptions = {}
): Promise<Uint8Array> {
  // Always work on a copy of the original bytes
  const cloned = new Uint8Array(originalPdfBytes.byteLength);
  cloned.set(originalPdfBytes);

  const pdfDoc = await PDFDocument.load(cloned, { ignoreEncryption: true });
  const fontMap: Record<FontFamilyId, PDFFont> = {
    helvetica: await pdfDoc.embedFont(StandardFonts.Helvetica),
    times: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    courier: await pdfDoc.embedFont(StandardFonts.Courier),
  };

  const pages = pdfDoc.getPages();

  for (const field of overlays) {
    // NEVER auto-draw signatures or witness certifications (Section 13)
    if (field.kind === 'signature_marker') continue;
    if (field.pageIndex < 0 || field.pageIndex >= pages.length) continue;

    const page = pages[field.pageIndex];
    const geom = extractPageGeometryFromPdfLib(page, field.pageIndex);
    const font = fontMap[field.fontFamily] ?? fontMap.helvetica;
    const color = parseHexColor(field.color);

    if (field.kind === 'checkbox') {
      drawCheckboxOverlay(page, geom, field, color);
    } else if (field.kind === 'comb') {
      drawCombOverlay(page, geom, field, font, color);
    } else {
      drawTextOverlay(page, geom, field, font, color);
    }
  }

  if (options.flattenAcroForm) {
    try {
      pdfDoc.getForm().flatten();
    } catch {
      // Document may not contain an AcroForm — safely ignore
    }
  }

  return pdfDoc.save();
}
