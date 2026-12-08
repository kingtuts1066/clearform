import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  clampVisualRect,
  createPageGeometry,
  pdfPointToVisualPoint,
  pdfRectToVisualRect,
  pdfTextRotationDegrees,
  screenPointToVisualPoint,
  visualPointToPdfPoint,
  visualRectToPdfBoundingBox,
  visualRectToScreenRect,
} from '../src/pdf/coordinates';
import { exportCompletedPdf, sanitizeForWinAnsi } from '../src/pdf/exporter';
import type { OverlayField, PageRotation } from '../src/types';

const FIXTURES_DIR = path.join(process.cwd(), 'tests', 'fixtures', 'generated');

describe('PDF coordinate transformations', () => {
  const rotations: PageRotation[] = [0, 90, 180, 270];

  for (const rot of rotations) {
    it(`round-trips points accurately at rotation ${rot}° with non-zero CropBox`, () => {
      const geom = createPageGeometry(
        0,
        { x: 0, y: 0, width: 600, height: 800 },
        { x: 40, y: 50, width: 500, height: 700 },
        rot
      );

      const samplePoints = [
        { x: 0, y: 0 },
        { x: geom.visualWidth, y: 0 },
        { x: 0, y: geom.visualHeight },
        { x: geom.visualWidth, y: geom.visualHeight },
        { x: 123.5, y: 247.25 },
      ];

      for (const pt of samplePoints) {
        const pdfPt = visualPointToPdfPoint(pt, geom);
        const back = pdfPointToVisualPoint(pdfPt, geom);
        expect(back.x).toBeCloseTo(pt.x, 5);
        expect(back.y).toBeCloseTo(pt.y, 5);
      }

      expect(pdfTextRotationDegrees(geom)).toBe(rot);
    });

    it(`round-trips rects accurately at rotation ${rot}°`, () => {
      const geom = createPageGeometry(
        0,
        { x: 0, y: 0, width: 595, height: 842 },
        { x: 10, y: 20, width: 575, height: 802 },
        rot
      );
      const rect = { x: 60, y: 120, width: 180, height: 32 };
      const pdfBox = visualRectToPdfBoundingBox(rect, geom);
      const restored = pdfRectToVisualRect(pdfBox, geom);
      expect(restored.x).toBeCloseTo(rect.x, 5);
      expect(restored.y).toBeCloseTo(rect.y, 5);
      expect(restored.width).toBeCloseTo(rect.width, 5);
      expect(restored.height).toBeCloseTo(rect.height, 5);
    });
  }

  it('converts cleanly between visual points and zoomed screen pixels', () => {
    const screen = visualRectToScreenRect({ x: 100, y: 50, width: 200, height: 30 }, 1.75);
    expect(screen).toEqual({ x: 175, y: 87.5, width: 350, height: 52.5 });
    const back = screenPointToVisualPoint({ x: 175, y: 87.5 }, 1.75);
    expect(back).toEqual({ x: 100, y: 50 });
  });

  it('clamps out-of-bounds rectangles inside visual page bounds', () => {
    const geom = createPageGeometry(0, { x: 0, y: 0, width: 595, height: 842 }, undefined, 0);
    const clamped = clampVisualRect({ x: -20, y: 900, width: 200, height: 40 }, geom);
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBe(802);
  });
});

describe('Non-destructive PDF export across rotations and overlay types', () => {
  it('exports text, multiline, comb, checkbox overlays without mutating original PDF bytes', async () => {
    const poaPath = path.join(FIXTURES_DIR, 'poa-non-interactive.pdf');
    const originalBytes = new Uint8Array(fs.readFileSync(poaPath));
    const snapshot = new Uint8Array(originalBytes);

    const overlays: OverlayField[] = [
      {
        id: 'name-1',
        pageIndex: 0,
        kind: 'text',
        rect: { x: 205, y: 100, width: 335, height: 24 },
        label: 'Donor Full Name',
        value: 'Eleanor Jane Example',
        fontSize: 12,
        autoFit: true,
        fontFamily: 'helvetica',
        textAlign: 'left',
        color: '#0f172a',
        source: 'manual',
        category: 'name',
      },
      {
        id: 'dob-comb',
        pageIndex: 0,
        kind: 'comb',
        combCount: 8,
        rect: { x: 210, y: 136, width: 192, height: 24 },
        label: 'Date of Birth',
        value: '14051952',
        fontSize: 12,
        autoFit: true,
        fontFamily: 'courier',
        textAlign: 'center',
        color: '#0f172a',
        source: 'manual',
        category: 'date',
      },
      {
        id: 'addr-multi',
        pageIndex: 0,
        kind: 'multiline',
        rect: { x: 48, y: 207, width: 492, height: 70 },
        label: 'Address',
        value: '42 Maple Crescent\nMeadowbrook\nNorthshire\nNB1 4EX',
        fontSize: 11,
        autoFit: true,
        fontFamily: 'helvetica',
        textAlign: 'left',
        color: '#0f172a',
        source: 'manual',
        category: 'address',
      },
      {
        id: 'chk-1',
        pageIndex: 0,
        kind: 'checkbox',
        rect: { x: 54, y: 382, width: 14, height: 14 },
        label: 'As soon as registered',
        value: '',
        checked: true,
        checkboxStyle: 'check',
        fontSize: 12,
        autoFit: false,
        fontFamily: 'helvetica',
        textAlign: 'center',
        color: '#0f172a',
        source: 'manual',
        category: 'checkbox',
      },
      {
        id: 'sig-marker',
        pageIndex: 1,
        kind: 'signature_marker',
        rect: { x: 48, y: 302, width: 240, height: 45 },
        label: 'Donor physical signature',
        value: 'SHOULD NEVER BE DRAWN',
        fontSize: 12,
        autoFit: false,
        fontFamily: 'helvetica',
        textAlign: 'left',
        color: '#dc2626',
        source: 'manual',
        category: 'signature',
      },
    ];

    const exported = await exportCompletedPdf(originalBytes, overlays);

    // Original buffer completely untouched
    expect(originalBytes).toEqual(snapshot);
    expect(exported.byteLength).toBeGreaterThan(originalBytes.byteLength);

    // Exported PDF loads cleanly and preserves exact page count & dimensions
    const parsed = await PDFDocument.load(exported);
    expect(parsed.getPageCount()).toBe(2);
    expect(parsed.getPage(0).getWidth()).toBe(595);
    expect(parsed.getPage(0).getHeight()).toBe(842);
  });

  it('exports cleanly onto rotated (0, 90, 180, 270) and cropped pages', async () => {
    const rotPath = path.join(FIXTURES_DIR, 'rotated-mixed-sizes.pdf');
    const originalBytes = new Uint8Array(fs.readFileSync(rotPath));

    const overlays: OverlayField[] = [0, 1, 2, 3].map((pageIndex) => ({
      id: `rot-${pageIndex}`,
      pageIndex,
      kind: 'text',
      rect: { x: 50, y: 60, width: 220, height: 26 },
      label: `Rotated Page ${pageIndex + 1}`,
      value: `Sample Overlay Page ${pageIndex + 1}`,
      fontSize: 12,
      autoFit: true,
      fontFamily: 'helvetica',
      textAlign: 'left',
      color: '#111827',
      source: 'manual',
      category: 'general',
    }));

    const exported = await exportCompletedPdf(originalBytes, overlays);
    const parsed = await PDFDocument.load(exported);
    expect(parsed.getPageCount()).toBe(4);
    expect(parsed.getPage(1).getRotation().angle).toBe(90);
    expect(parsed.getPage(2).getRotation().angle).toBe(180);
    expect(parsed.getPage(3).getRotation().angle).toBe(270);
  });

  it('sanitizes typographic punctuation safely for WinAnsi standard fonts', () => {
    expect(sanitizeForWinAnsi('“Don’t”—test…')).toBe('"Don\'t"-test...');
  });
});
