/**
 * Deterministic Document Validation Engine (Section 13).
 *
 * Performs confirmed, 100% offline formatting & completeness checks before export.
 * Always clearly separated from optional AI consistency suggestions and NEVER
 * represented as legal validation or proof of official acceptance.
 */
import type { OverlayField, PageTextData, ValidationIssue } from '../types';

export function isValidCalendarDate(day: number, month: number, year: number): boolean {
  if (year < 1900 || year > 2150 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function validateDateString(
  raw: string,
  format: OverlayField['dateFormat'] = 'DD/MM/YYYY'
): { valid: boolean; reason?: string } {
  const val = raw.trim();
  if (!val) return { valid: true };

  if (format === 'DDMMYYYY') {
    const digits = val.replace(/\D/g, '');
    if (digits.length !== 8) {
      return { valid: false, reason: 'Expected 8 digits in DDMMYYYY format (e.g., 14051952).' };
    }
    const dd = Number(digits.slice(0, 2));
    const mm = Number(digits.slice(2, 4));
    const yyyy = Number(digits.slice(4, 8));
    return isValidCalendarDate(dd, mm, yyyy)
      ? { valid: true }
      : { valid: false, reason: `Date "${val}" is not a valid calendar date.` };
  }

  if (format === 'YYYY-MM-DD') {
    const m = val.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
    if (!m) return { valid: false, reason: 'Expected YYYY-MM-DD format (e.g., 1952-05-14).' };
    return isValidCalendarDate(Number(m[3]), Number(m[2]), Number(m[1]))
      ? { valid: true }
      : { valid: false, reason: `Date "${val}" is not a valid calendar date.` };
  }

  const m = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) {
    return {
      valid: false,
      reason: `Expected ${format} format (for example ${
        format === 'MM/DD/YYYY' ? '05/14/1952' : '14/05/1952'
      }).`,
    };
  }
  const first = Number(m[1]);
  const second = Number(m[2]);
  const year = Number(m[3]);
  const [dd, mm] = format === 'MM/DD/YYYY' ? [second, first] : [first, second];
  return isValidCalendarDate(dd, mm, year)
    ? { valid: true }
    : { valid: false, reason: `Date "${val}" is not a valid calendar date.` };
}

/**
 * Estimates whether text will overflow its overlay box in PDF points.
 */
function estimateTextOverflow(field: OverlayField): boolean {
  const value = field.value.trim();
  if (!value) return false;
  const effectiveFont = field.autoFit ? 6.5 : field.fontSize;
  const avgCharW = effectiveFont * (field.fontFamily === 'courier' ? 0.6 : 0.52);
  const innerW = Math.max(10, field.rect.width - 6);
  const innerH = Math.max(8, field.rect.height - 6);

  if (field.kind === 'multiline') {
    const charsPerLine = Math.max(1, Math.floor(innerW / avgCharW));
    const explicitLines = value.split('\n');
    let totalLines = 0;
    for (const line of explicitLines) {
      totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
    }
    const maxLines = Math.max(1, Math.floor(innerH / (effectiveFont * 1.25)));
    return totalLines > maxLines;
  }

  return value.length * avgCharW > innerW * 1.05;
}

export function runDeterministicValidation(params: {
  overlays: OverlayField[];
  pageCount: number;
  pageTexts: Record<number, PageTextData>;
}): ValidationIssue[] {
  const { overlays, pageCount, pageTexts } = params;
  const issues: ValidationIssue[] = [];
  let seq = 1;
  const nextId = () => `det_${seq++}`;

  for (const field of overlays) {
    // 1. Physical signature & witness reminders
    if (field.kind === 'signature_marker' || field.category === 'signature' || field.category === 'witness') {
      const isWitness = field.category === 'witness' || /witness/i.test(field.label);
      issues.push({
        id: nextId(),
        severity: 'warning',
        source: 'deterministic',
        category: isWitness ? 'witness_required' : 'signature_required',
        pageIndex: field.pageIndex,
        fieldId: field.id,
        title: isWitness
          ? `Witness Signature Required: ${field.label}`
          : `Physical Signature Required: ${field.label}`,
        detail: isWitness
          ? 'This section requires an independent adult witness to sign physically in ink after printing.'
          : 'Print the exported PDF and sign this box physically by hand in ink. ClearForm does not insert signatures.',
      });
      continue;
    }

    // 2. Empty / uncompleted fields
    if (field.kind === 'checkbox') {
      continue;
    }

    const trimmed = field.value.trim();
    if (!trimmed) {
      issues.push({
        id: nextId(),
        severity: 'warning',
        source: 'deterministic',
        category: 'uncompleted',
        pageIndex: field.pageIndex,
        fieldId: field.id,
        title: `Uncompleted Field: ${field.label}`,
        detail: `Page ${field.pageIndex + 1} — "${field.label}" is currently empty. Leave blank only if optional.`,
      });
      continue;
    }

    // 3. Comb character box count check
    if (field.kind === 'comb') {
      const maxChars = field.combCount ?? 8;
      if (trimmed.length > maxChars) {
        issues.push({
          id: nextId(),
          severity: 'error',
          source: 'deterministic',
          category: 'comb_overflow',
          pageIndex: field.pageIndex,
          fieldId: field.id,
          title: `Too Many Characters for Boxes: ${field.label}`,
          detail: `Entered ${trimmed.length} characters, but only ${maxChars} character boxes are configured. Extra characters will be cut off on export.`,
        });
      }
      if (field.category === 'date') {
        const res = validateDateString(trimmed, field.dateFormat ?? 'DDMMYYYY');
        if (!res.valid) {
          issues.push({
            id: nextId(),
            severity: 'error',
            source: 'deterministic',
            category: 'date_format',
            pageIndex: field.pageIndex,
            fieldId: field.id,
            title: `Check Date Format: ${field.label}`,
            detail: res.reason ?? 'Date format looks unusual.',
          });
        }
      }
      continue;
    }

    // 4. Date format check
    if (field.kind === 'date' || field.category === 'date') {
      const res = validateDateString(trimmed, field.dateFormat ?? 'DD/MM/YYYY');
      if (!res.valid) {
        issues.push({
          id: nextId(),
          severity: 'error',
          source: 'deterministic',
          category: 'date_format',
          pageIndex: field.pageIndex,
          fieldId: field.id,
          title: `Check Date Format: ${field.label}`,
          detail: res.reason ?? 'Date format looks unusual.',
        });
      }
    }

    // 5. Box overflow check
    if (estimateTextOverflow(field)) {
      issues.push({
        id: nextId(),
        severity: 'warning',
        source: 'deterministic',
        category: 'overflow',
        pageIndex: field.pageIndex,
        fieldId: field.id,
        title: `Text May Overflow Box: ${field.label}`,
        detail: field.autoFit
          ? 'Your text is very long for this box and may shrink too small to read clearly. Consider resizing the box or shortening the entry.'
          : 'Text extends outside the box width/height. Turn on Auto-fit or widen the box.',
      });
    }
  }

  // 6. Check pages with checkboxes where NONE are selected on a page containing multiple checkboxes
  for (let p = 0; p < pageCount; p++) {
    const pageBoxes = overlays.filter((o) => o.pageIndex === p && o.kind === 'checkbox');
    if (pageBoxes.length >= 2 && pageBoxes.every((b) => !b.checked)) {
      issues.push({
        id: nextId(),
        severity: 'warning',
        source: 'deterministic',
        category: 'uncompleted',
        pageIndex: p,
        title: `No Checkbox Selected on Page ${p + 1}`,
        detail: `Page ${p + 1} has ${pageBoxes.length} checkboxes and none are ticked. Check if a selection is required.`,
      });
    }

    // Check if page text mentions signature/witness without any signature_marker
    const text = pageTexts[p]?.fullText ?? '';
    const hasSigMarker = overlays.some((o) => o.pageIndex === p && o.kind === 'signature_marker');
    if (!hasSigMarker && /\b(signature|sign here|witness)\b/i.test(text)) {
      issues.push({
        id: nextId(),
        severity: 'info',
        source: 'deterministic',
        category: 'page_attention',
        pageIndex: p,
        title: `Page ${p + 1} Mentions Signature or Witness`,
        detail:
          'Review this page carefully after printing to make sure any required handwritten signatures and witness declarations are completed in ink.',
      });
    }
  }

  return issues;
}
