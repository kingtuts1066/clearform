import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractAcroFormFields } from '../src/detection/acroform';
import {
  buildOverlayFieldsFromGeometry,
  extractVectorPrimitivesFromPdf,
} from '../src/detection/geometry';
import { detectAllFormFields } from '../src/detection/pipeline';
import { pageLikelyNeedsOcr } from '../src/detection/ocr';
import type { DocumentTextItem, PageTextData } from '../src/types';

const FIXTURES_DIR = path.join(process.cwd(), 'tests', 'fixtures', 'generated');

describe('Phase 2 — Automatic Form Detection', () => {
  it('extracts all native AcroForm fields from interactive-acroform.pdf', async () => {
    const bytes = new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, 'interactive-acroform.pdf')));
    const fields = await extractAcroFormFields(bytes);

    expect(fields.length).toBe(4);
    const byAcro = new Map(fields.map((f) => [f.acroFieldName, f]));
    expect(byAcro.get('applicant_full_name')?.category).toBe('name');
    expect(byAcro.get('applicant_dob')?.kind).toBe('date');
    expect(byAcro.get('additional_notes')?.kind).toBe('multiline');
    expect(byAcro.get('confirm_guidance_read')?.kind).toBe('checkbox');
  });

  it('detects blank lines, comb boxes, checkboxes, multiline boxes, and signature markers on flat POA PDF', async () => {
    const bytes = new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, 'poa-non-interactive.pdf')));

    // Simulate extracted text labels at matching visual positions on Pages 1 & 2
    const page1Items: DocumentTextItem[] = [
      { str: '1.1 Full legal name of donor:', rect: { x: 48, y: 102, width: 150, height: 12 }, fontSize: 10 },
      { str: '1.2 Date of birth (DDMMYYYY):', rect: { x: 48, y: 142, width: 155, height: 12 }, fontSize: 10 },
      { str: '1.3 Current residential address:', rect: { x: 48, y: 185, width: 165, height: 12 }, fontSize: 10 },
      { str: '1.4 Postcode:', rect: { x: 48, y: 302, width: 70, height: 12 }, fontSize: 10 },
      { str: 'As soon as the LPA is registered', rect: { x: 78, y: 382, width: 200, height: 12 }, fontSize: 10 },
      { str: 'Only when I do not have mental capacity', rect: { x: 78, y: 408, width: 220, height: 12 }, fontSize: 10 },
    ];
    const page2Items: DocumentTextItem[] = [
      { str: 'Section 3: Preferences and instructions', rect: { x: 48, y: 52, width: 240, height: 12 }, fontSize: 11 },
      { str: 'Donor signature (must be signed physically in ink):', rect: { x: 48, y: 280, width: 240, height: 12 }, fontSize: 10 },
      { str: 'Date signed:', rect: { x: 320, y: 280, width: 70, height: 12 }, fontSize: 10 },
      { str: 'Witness signature (independent adult witness):', rect: { x: 48, y: 375, width: 240, height: 12 }, fontSize: 10 },
    ];

    const pageTexts: Record<number, PageTextData> = {
      0: { pageIndex: 0, fullText: page1Items.map((i) => i.str).join(' '), items: page1Items, source: 'pdf' },
      1: { pageIndex: 1, fullText: page2Items.map((i) => i.str).join(' '), items: page2Items, source: 'pdf' },
    };

    const summary = await detectAllFormFields(bytes, pageTexts);
    expect(summary.acroFormCount).toBe(0);
    expect(summary.geometryCount).toBeGreaterThanOrEqual(9);

    const combs = summary.fields.filter((f) => f.kind === 'comb');
    expect(combs.map((c) => c.combCount).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([7, 8]);

    const checkboxes = summary.fields.filter((f) => f.kind === 'checkbox');
    expect(checkboxes.length).toBe(2);

    const sigMarkers = summary.fields.filter((f) => f.kind === 'signature_marker');
    expect(sigMarkers.length).toBe(2);
    expect(sigMarkers.some((s) => s.category === 'witness')).toBe(true);
    expect(sigMarkers.some((s) => s.category === 'signature')).toBe(true);
  });

  it('deduplicates geometric detections against existing AcroForm fields', async () => {
    const bytes = new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, 'poa-non-interactive.pdf')));
    const primitives = (await extractVectorPrimitivesFromPdf(bytes)).get(0) ?? [];
    const firstPass = buildOverlayFieldsFromGeometry(0, primitives, [], []);
    const secondPass = buildOverlayFieldsFromGeometry(0, primitives, [], firstPass);
    expect(firstPass.length).toBeGreaterThan(0);
    expect(secondPass.length).toBe(0);
  });

  it('detects when a page likely requires OCR', () => {
    expect(pageLikelyNeedsOcr(undefined)).toBe(true);
    expect(pageLikelyNeedsOcr({ pageIndex: 0, fullText: '  12 ', items: [], source: 'pdf' })).toBe(true);
    expect(
      pageLikelyNeedsOcr({
        pageIndex: 0,
        fullText: 'Section 1: The Donor full legal name and address details',
        items: [],
        source: 'pdf',
      })
    ).toBe(false);
  });
});
