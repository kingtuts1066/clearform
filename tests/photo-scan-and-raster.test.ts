import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  applyScanFilter,
  perspectiveWarpPixels,
  type QuadCorners,
  type RawPixelBuffer,
} from '../src/scan/imageEnhance';
import { buildPdfFromScannedPages } from '../src/scan/photoToPdf';
import { detectRasterPrimitivesFromPixels } from '../src/detection/rasterGeometry';
import { buildOverlayFieldsFromGeometry } from '../src/detection/geometry';
import { createPageGeometry } from '../src/pdf/coordinates';
import { exportCompletedPdf } from '../src/pdf/exporter';
import type { DocumentTextItem } from '../src/types';

/** Helper: draw a dark rectangle border onto a white RGBA bitmap */
function drawBitmapRect(
  buf: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
  rw: number,
  rh: number,
  thickness = 2
) {
  const setDark = (px: number, py: number) => {
    const idx = (py * w + px) * 4;
    buf[idx] = 20;
    buf[idx + 1] = 20;
    buf[idx + 2] = 20;
    buf[idx + 3] = 255;
  };
  for (let t = 0; t < thickness; t++) {
    for (let px = x; px <= x + rw; px++) {
      setDark(px, y + t);
      setDark(px, y + rh - t);
    }
    for (let py = y; py <= y + rh; py++) {
      setDark(x + t, py);
      setDark(x + rw - t, py);
    }
  }
}

/** Helper: draw a dark horizontal line onto a white RGBA bitmap */
function drawBitmapHLine(
  buf: Uint8ClampedArray,
  w: number,
  x1: number,
  x2: number,
  y: number,
  thickness = 2
) {
  for (let t = 0; t < thickness; t++) {
    for (let px = x1; px <= x2; px++) {
      const idx = ((y + t) * w + px) * 4;
      buf[idx] = 20;
      buf[idx + 1] = 20;
      buf[idx + 2] = 20;
      buf[idx + 3] = 255;
    }
  }
}

/** Minimal valid 1x1 PNG binary for photo-to-PDF unit testing */
const TINY_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
  0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 255, 255, 63, 0, 5, 254,
  2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

describe('Feature 1 — Photo Scan Cleanup, Perspective Warp & Photo-to-PDF', () => {
  it('performs 4-corner perspective warp cleanly without NaN or out-of-bounds pixels', () => {
    const src: RawPixelBuffer = {
      width: 100,
      height: 100,
      data: new Uint8ClampedArray(100 * 100 * 4).fill(240),
    };
    const tiltedQuad: QuadCorners = [
      { x: 0.1, y: 0.12 },
      { x: 0.9, y: 0.08 },
      { x: 0.95, y: 0.92 },
      { x: 0.05, y: 0.9 },
    ];
    const warped = perspectiveWarpPixels(src, tiltedQuad, 80, 80);
    expect(warped.width).toBe(80);
    expect(warped.height).toBe(80);
    expect(warped.data[0]).toBeGreaterThan(200);
    expect(warped.data[3]).toBe(255);
  });

  it('lifts shadowed paper backgrounds to white while preserving dark ink in document-scan and B&W modes', () => {
    const w = 64;
    const h = 64;
    const data = new Uint8ClampedArray(w * h * 4);
    // Dim shadowed paper (grey 140) with a dark ink stroke (20) in the centre
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 140;
      data[i * 4 + 1] = 140;
      data[i * 4 + 2] = 140;
      data[i * 4 + 3] = 255;
    }
    drawBitmapHLine(data, w, 10, 54, 32, 2);

    const cleaned = applyScanFilter({ data, width: w, height: h }, 'document-scan');
    // Shadowed background pixel (5,5) lifted to pure white
    expect(cleaned.data[(5 * w + 5) * 4]).toBe(255);
    // Ink pixel on line (32, 32) stays dark
    expect(cleaned.data[(32 * w + 32) * 4]).toBeLessThan(90);

    const bw = applyScanFilter({ data, width: w, height: h }, 'high-contrast-bw');
    expect(bw.data[(5 * w + 5) * 4]).toBe(255);
    expect(bw.data[(32 * w + 32) * 4]).toBeLessThan(50);
  });

  it('builds a printable multi-page A4 PDF from photographed pages and supports non-destructive overlay export', async () => {
    const pdfBytes = await buildPdfFromScannedPages(
      [
        { bytes: TINY_PNG, mimeType: 'image/png' },
        { bytes: TINY_PNG, mimeType: 'image/png' },
      ],
      'a4'
    );
    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBe(2);
    expect(parsed.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
    expect(parsed.getPage(0).getHeight()).toBeCloseTo(841.89, 1);

    const exported = await exportCompletedPdf(pdfBytes, [
      {
        id: 'scan-fld-1',
        pageIndex: 0,
        kind: 'text',
        rect: { x: 80, y: 120, width: 220, height: 26 },
        label: 'Full Name',
        value: 'Arthur Fictional',
        fontSize: 12,
        autoFit: true,
        fontFamily: 'helvetica',
        textAlign: 'left',
        color: '#0f172a',
        source: 'geometry',
        category: 'name',
      },
    ]);
    expect(exported.byteLength).toBeGreaterThan(pdfBytes.byteLength);
  });
});

describe('Feature 1 — Raster Bitmap Form Field Detection (Photographed / Scanned Forms)', () => {
  it('detects blank lines, 8-box comb grids, rectangular boxes, and checkboxes directly from bitmap pixels', () => {
    // 1 px = 1 pt A4 bitmap (595 x 842)
    const w = 595;
    const h = 842;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
    const geom = createPageGeometry(0, { x: 0, y: 0, width: w, height: h }, undefined, 0);

    // 1. Blank line for Donor Name
    drawBitmapHLine(rgba, w, 200, 520, 120, 2);

    // 2. 8-cell Comb grid for Date of Birth (each cell 24x24)
    for (let i = 0; i < 8; i++) {
      drawBitmapRect(rgba, w, 200 + i * 24, 160, 24, 24, 2);
    }

    // 3. Multiline Address box
    drawBitmapRect(rgba, w, 50, 230, 480, 75, 2);

    // 4. Two square checkboxes (16x16)
    drawBitmapRect(rgba, w, 54, 350, 16, 16, 2);
    drawBitmapRect(rgba, w, 54, 382, 16, 16, 2);

    const primitives = detectRasterPrimitivesFromPixels(rgba, w, h, geom);

    const ocrItems: DocumentTextItem[] = [
      { str: '1.1 Full legal name of donor:', rect: { x: 48, y: 102, width: 145, height: 12 }, fontSize: 10 },
      { str: '1.2 Date of birth (DDMMYYYY):', rect: { x: 48, y: 164, width: 145, height: 12 }, fontSize: 10 },
      { str: '1.3 Current residential address:', rect: { x: 48, y: 210, width: 160, height: 12 }, fontSize: 10 },
      { str: 'As soon as registered', rect: { x: 80, y: 352, width: 150, height: 12 }, fontSize: 10 },
      { str: 'Only without mental capacity', rect: { x: 80, y: 384, width: 170, height: 12 }, fontSize: 10 },
    ];

    const fields = buildOverlayFieldsFromGeometry(0, primitives, ocrItems, []);

    expect(fields.some((f) => f.kind === 'text' && /donor/i.test(f.label))).toBe(true);
    const comb = fields.find((f) => f.kind === 'comb');
    expect(comb).toBeDefined();
    expect(comb?.combCount).toBe(8);
    expect(comb?.category).toBe('date');
    expect(fields.some((f) => f.kind === 'multiline' && /address/i.test(f.label))).toBe(true);
    expect(fields.filter((f) => f.kind === 'checkbox').length).toBe(2);
  });
});
