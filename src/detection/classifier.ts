/**
 * Semantic Field Classifier & Label Matcher.
 * Associates nearby text/OCR items with detected rectangles and classifies field semantics.
 */
import type {
  DocumentTextItem,
  FieldSemanticCategory,
  OverlayKind,
  VisualRect,
} from '../types';

export interface ClassificationResult {
  category: FieldSemanticCategory;
  suggestedKind?: OverlayKind;
  dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD' | 'DDMMYYYY';
  helperHint?: string;
}

export function classifyFieldByLabel(label: string, defaultKind: OverlayKind): ClassificationResult {
  const lower = label.toLowerCase();

  if (/\bwitness\b/.test(lower) && /\b(sign|signature|declare|declaration)\b/.test(lower)) {
    return {
      category: 'witness',
      suggestedKind: 'signature_marker',
      helperHint: 'Must be signed physically in ink by an independent adult witness.',
    };
  }
  if (/\b(signature|sign here|signed by|donor signature|attorney signature)\b/.test(lower)) {
    return {
      category: 'signature',
      suggestedKind: 'signature_marker',
      helperHint: 'Must be signed physically by hand in ink after printing.',
    };
  }
  if (/\b(date of birth|dob|birth date|date signed|date)\b/.test(lower)) {
    const isCompact = /ddmmyyyy/i.test(label);
    return {
      category: 'date',
      suggestedKind: defaultKind === 'comb' ? 'comb' : 'date',
      dateFormat: isCompact ? 'DDMMYYYY' : 'DD/MM/YYYY',
      helperHint: isCompact
        ? 'Enter 8 digits: DDMMYYYY (for example 14051952).'
        : 'Enter date as DD/MM/YYYY (for example 14/05/1952).',
    };
  }
  if (/\b(postcode|post code|postal code|zip code|zip)\b/.test(lower)) {
    return {
      category: 'postcode',
      helperHint: 'Enter your postal or ZIP code in uppercase.',
    };
  }
  if (/\b(address|street|residence|residential)\b/.test(lower)) {
    return {
      category: 'address',
      suggestedKind: defaultKind === 'text' ? 'multiline' : defaultKind,
      helperHint: 'Enter your full residential address including house number, street, and town.',
    };
  }
  if (/\b(full name|legal name|first name|last name|surname|donor|attorney name|applicant)\b/.test(lower)) {
    return {
      category: 'name',
      helperHint: 'Enter full legal name as shown on official identification.',
    };
  }
  if (/\b(phone|telephone|mobile|tel)\b/.test(lower)) {
    return {
      category: 'phone',
      helperHint: 'Include area or country code if applicable.',
    };
  }
  if (/\b(email|e-mail)\b/.test(lower)) {
    return {
      category: 'email',
      helperHint: 'Enter an active email address.',
    };
  }
  if (defaultKind === 'checkbox') {
    return {
      category: 'checkbox',
      suggestedKind: 'checkbox',
      helperHint: 'Tick if this option applies to you.',
    };
  }

  return { category: 'general' };
}

/**
 * Finds the most likely human-readable label for a detected box/line by looking
 * at text items immediately to the left, right (for checkboxes), or directly above.
 */
export function findNearestLabel(
  rect: VisualRect,
  textItems: DocumentTextItem[],
  kind: OverlayKind
): string {
  if (textItems.length === 0) return '';

  const rectCy = rect.y + rect.height / 2;

  // For checkboxes, labels are very commonly placed immediately to the RIGHT on the same row.
  if (kind === 'checkbox') {
    const rightSameLine = textItems
      .filter((t) => {
        const tCy = t.rect.y + t.rect.height / 2;
        const dx = t.rect.x - (rect.x + rect.width);
        return Math.abs(tCy - rectCy) <= Math.max(16, rect.height * 1.1) && dx >= -4 && dx <= 260;
      })
      .sort((a, b) => a.rect.x - b.rect.x);
    if (rightSameLine.length > 0) {
      return rightSameLine.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
    }
  }

  // Same-line text immediately to the LEFT of the field
  const leftSameLine = textItems
    .filter((t) => {
      const tCy = t.rect.y + t.rect.height / 2;
      const rightEdge = t.rect.x + t.rect.width;
      const gap = rect.x - rightEdge;
      return Math.abs(tCy - rectCy) <= Math.max(18, rect.height * 0.9) && gap >= -8 && gap <= 220;
    })
    .sort((a, b) => a.rect.x - b.rect.x);

  if (leftSameLine.length > 0) {
    return leftSameLine.map((t) => t.str).join(' ').replace(/[:\s]+$/, '').trim();
  }

  // Text directly ABOVE the field (within 36 pt vertically and horizontally overlapping)
  const aboveItems = textItems
    .filter((t) => {
      const bottomEdge = t.rect.y + t.rect.height;
      const verticalGap = rect.y - bottomEdge;
      const horizOverlap =
        t.rect.x <= rect.x + rect.width + 20 && t.rect.x + t.rect.width >= rect.x - 20;
      return verticalGap >= -6 && verticalGap <= 38 && horizOverlap;
    })
    .sort((a, b) => {
      const dy = b.rect.y - a.rect.y;
      return Math.abs(dy) > 6 ? dy : a.rect.x - b.rect.x;
    });

  if (aboveItems.length > 0) {
    // Keep only the closest line directly above
    const closestY = aboveItems[0].rect.y;
    const sameRow = aboveItems
      .filter((t) => Math.abs(t.rect.y - closestY) <= 8)
      .sort((a, b) => a.rect.x - b.rect.x);
    return sameRow.map((t) => t.str).join(' ').replace(/[:\s]+$/, '').trim();
  }

  return '';
}

export function rectsOverlapRatio(a: VisualRect, b: VisualRect): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  const minArea = Math.max(1, Math.min(a.width * a.height, b.width * b.height));
  return inter / minArea;
}
