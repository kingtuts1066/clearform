import { describe, expect, it } from 'vitest';
import { runDeterministicValidation, validateDateString } from '../src/validation/validator';
import type { OverlayField } from '../src/types';

function makeField(overrides: Partial<OverlayField>): OverlayField {
  return {
    id: 'f1',
    pageIndex: 0,
    kind: 'text',
    rect: { x: 50, y: 50, width: 120, height: 22 },
    label: 'Field',
    value: '',
    fontSize: 12,
    autoFit: false,
    fontFamily: 'helvetica',
    textAlign: 'left',
    color: '#000000',
    source: 'manual',
    category: 'general',
    ...overrides,
  };
}

describe('Phase 5 — Deterministic Document Validation', () => {
  it('validates calendar dates across formats and rejects impossible dates', () => {
    expect(validateDateString('14/05/1952', 'DD/MM/YYYY').valid).toBe(true);
    expect(validateDateString('31/02/1952', 'DD/MM/YYYY').valid).toBe(false);
    expect(validateDateString('14051952', 'DDMMYYYY').valid).toBe(true);
    expect(validateDateString('99131952', 'DDMMYYYY').valid).toBe(false);
    expect(validateDateString('1952-05-14', 'YYYY-MM-DD').valid).toBe(true);
  });

  it('flags empty fields, comb overflow, text overflow, unchecked checkbox groups, and physical signatures', () => {
    const overlays: OverlayField[] = [
      makeField({ id: 'empty', label: 'Donor Name', value: '' }),
      makeField({
        id: 'comb',
        kind: 'comb',
        combCount: 8,
        category: 'date',
        dateFormat: 'DDMMYYYY',
        label: 'DOB',
        value: '1405195299',
      }),
      makeField({
        id: 'overflow',
        label: 'Short Box',
        rect: { x: 0, y: 0, width: 50, height: 18 },
        value: 'This text is far too long for a tiny fifty point box',
        autoFit: false,
      }),
      makeField({ id: 'c1', kind: 'checkbox', label: 'Option A', checked: false }),
      makeField({ id: 'c2', kind: 'checkbox', label: 'Option B', checked: false }),
      makeField({
        id: 'sig',
        pageIndex: 1,
        kind: 'signature_marker',
        category: 'witness',
        label: 'Witness Signature',
      }),
    ];

    const issues = runDeterministicValidation({ overlays, pageCount: 2, pageTexts: {} });
    expect(issues.every((i) => i.source === 'deterministic')).toBe(true);
    expect(issues.some((i) => i.category === 'uncompleted' && i.fieldId === 'empty')).toBe(true);
    expect(issues.some((i) => i.category === 'comb_overflow' && i.fieldId === 'comb')).toBe(true);
    expect(issues.some((i) => i.category === 'date_format' && i.fieldId === 'comb')).toBe(true);
    expect(issues.some((i) => i.category === 'overflow' && i.fieldId === 'overflow')).toBe(true);
    expect(issues.some((i) => i.category === 'witness_required' && i.fieldId === 'sig')).toBe(true);
    expect(issues.some((i) => i.title.includes('No Checkbox Selected'))).toBe(true);
  });
});
