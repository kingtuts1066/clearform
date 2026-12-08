/**
 * Geometric Form Field Detector for Non-Interactive & Flat PDF Forms.
 *
 * Inspects vector rectangles & horizontal lines extracted from PDF pages (and/or
 * geometric primitives) to automatically detect:
 *  - Individual character comb grids (e.g., 7–8 adjacent equal boxes for DOB/postcode)
 *  - Square checkboxes (8–22 pt squares)
 *  - Single-line & multiline rectangular entry boxes
 *  - Horizontal blank lines (e.g., "Full name: ___________________")
 *  - Signature & witness boxes (marked as non-auto-filled signature_marker)
 */
import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import type { DocumentTextItem, OverlayField, OverlayKind, PageGeometry, VisualRect } from '../types';
import { createPageGeometry, pdfRectToVisualRect } from '../pdf/coordinates';
import { makeId } from '../state/projectStore';
import { classifyFieldByLabel, findNearestLabel, rectsOverlapRatio } from './classifier';

export interface RawGeometryPrimitive {
  kind: 'rect' | 'hline';
  rect: VisualRect;
}

type Matrix6 = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  // PDF concatenates CTM as M_new = M_op * M_current
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2,
    e1 * b2 + f1 * d2 + f2,
  ];
}

function applyMatrix(m: Matrix6, x: number, y: number): { x: number; y: number } {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

/**
 * Parses PDF content stream path operators (`q`, `Q`, `cm`, `re`, `m`, `l`, `h`, `S`, `s`, `f`, `B`)
 * with a full CTM graphics state stack to recover rectangles, comb cells, and horizontal blank lines
 * from real-world flat PDFs (pdf-lib, Word, Chrome Print-to-PDF, ReportLab, government forms).
 */
export function parseVectorPrimitivesFromStream(
  streamText: string,
  geom: PageGeometry
): RawGeometryPrimitive[] {
  const primitives: RawGeometryPrimitive[] = [];
  const tokens = streamText.match(/[+-]?\d*\.?\d+|[a-zA-Z*'"]+/g) ?? [];
  const numStack: number[] = [];

  let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
  const ctmStack: Matrix6[] = [];
  let subPath: Array<{ x: number; y: number }> = [];

  const flushSubPath = () => {
    if (subPath.length === 2) {
      const [p1, p2] = subPath;
      const vRect = pdfRectToVisualRect(
        [Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.max(p1.x, p2.x), Math.max(p1.y, p2.y)],
        geom
      );
      if (vRect.width >= 55 && vRect.height <= 3.5 && vRect.width < geom.visualWidth * 0.92) {
        primitives.push({
          kind: 'hline',
          rect: {
            x: vRect.x,
            y: Math.max(0, vRect.y - 22),
            width: vRect.width,
            height: 22,
          },
        });
      }
    } else if (subPath.length >= 4 && subPath.length <= 5) {
      // Closed 4-corner path (e.g., pdf-lib drawRectangle emits m l l l h)
      const xs = subPath.map((p) => p.x);
      const ys = subPath.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const vRect = pdfRectToVisualRect([minX, minY, maxX, maxY], geom);
      if (vRect.width >= 8 && vRect.height >= 8 && vRect.width < geom.visualWidth * 0.96) {
        primitives.push({ kind: 'rect', rect: vRect });
      }
    }
    subPath = [];
  };

  for (const tok of tokens) {
    const asNum = Number(tok);
    if (!Number.isNaN(asNum) && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
      numStack.push(asNum);
      if (numStack.length > 12) numStack.shift();
      continue;
    }

    if (tok === 'q') {
      ctmStack.push([...ctm]);
      numStack.length = 0;
    } else if (tok === 'Q') {
      ctm = ctmStack.pop() ?? [1, 0, 0, 1, 0, 0];
      numStack.length = 0;
    } else if (tok === 'cm' && numStack.length >= 6) {
      const f = numStack.pop()!;
      const e = numStack.pop()!;
      const d = numStack.pop()!;
      const c = numStack.pop()!;
      const b = numStack.pop()!;
      const a = numStack.pop()!;
      ctm = multiplyMatrix([a, b, c, d, e, f], ctm);
      numStack.length = 0;
    } else if (tok === 're' && numStack.length >= 4) {
      flushSubPath();
      const h = numStack.pop()!;
      const w = numStack.pop()!;
      const y = numStack.pop()!;
      const x = numStack.pop()!;
      const p1 = applyMatrix(ctm, x, y);
      const p2 = applyMatrix(ctm, x + w, y + h);
      const vRect = pdfRectToVisualRect(
        [Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.max(p1.x, p2.x), Math.max(p1.y, p2.y)],
        geom
      );
      if (vRect.width >= 8 && vRect.height >= 8 && vRect.width < geom.visualWidth * 0.96) {
        primitives.push({ kind: 'rect', rect: vRect });
      }
      numStack.length = 0;
    } else if (tok === 'm' && numStack.length >= 2) {
      flushSubPath();
      const y = numStack.pop()!;
      const x = numStack.pop()!;
      subPath = [applyMatrix(ctm, x, y)];
      numStack.length = 0;
    } else if (tok === 'l' && numStack.length >= 2) {
      const y = numStack.pop()!;
      const x = numStack.pop()!;
      subPath.push(applyMatrix(ctm, x, y));
      numStack.length = 0;
    } else if (tok === 'h' || tok === 'S' || tok === 's' || tok === 'f' || tok === 'F' || tok === 'B' || tok === 'b' || tok === 'n') {
      flushSubPath();
      numStack.length = 0;
    } else {
      numStack.length = 0;
    }
  }
  flushSubPath();

  return primitives;
}

/**
 * Extracts raw PDF vector primitives per page directly from PDF content streams.
 */
export async function extractVectorPrimitivesFromPdf(
  pdfBytes: Uint8Array
): Promise<Map<number, RawGeometryPrimitive[]>> {
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const doc = await PDFDocument.load(copy, { ignoreEncryption: true });
  const pages = doc.getPages();
  const result = new Map<number, RawGeometryPrimitive[]>();

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const geom = createPageGeometry(i, page.getMediaBox(), page.getCropBox(), page.getRotation().angle);
    const contents = page.node.get(PDFName.of('Contents'));
    const streams: PDFRawStream[] = [];

    const resolved = contents ? doc.context.lookup(contents) : undefined;
    if (resolved instanceof PDFRawStream) {
      streams.push(resolved);
    } else if (resolved instanceof PDFArray) {
      for (let j = 0; j < resolved.size(); j++) {
        const item = doc.context.lookup(resolved.get(j));
        if (item instanceof PDFRawStream) {
          streams.push(item);
        }
      }
    }

    let combined = '';
    for (const s of streams) {
      try {
        const decoded = decodePDFRawStream(s).decode();
        combined += '\n' + new TextDecoder('latin1').decode(decoded);
      } catch {
        // Ignore undecodable content stream chunk
      }
    }
    result.set(i, parseVectorPrimitivesFromStream(combined, geom));
  }

  return result;
}

/**
 * Groups adjacent equal-sized square cells into a single `comb` character-box field,
 * and converts remaining boxes & blank lines into typed OverlayFields.
 */
export function buildOverlayFieldsFromGeometry(
  pageIndex: number,
  primitives: RawGeometryPrimitive[],
  textItems: DocumentTextItem[],
  existingFields: OverlayField[] = []
): OverlayField[] {
  const detected: OverlayField[] = [];
  const smallRects: VisualRect[] = [];
  const mediumOrLargeRects: VisualRect[] = [];
  const hlines: VisualRect[] = [];

  for (const p of primitives) {
    if (p.kind === 'hline') {
      hlines.push(p.rect);
    } else {
      const { width: w, height: h } = p.rect;
      // Candidate comb cell or checkbox (10–34 pt square-ish)
      if (w >= 10 && w <= 36 && h >= 10 && h <= 36 && Math.abs(w - h) <= 8) {
        smallRects.push(p.rect);
      } else if (w >= 50 && h >= 16 && h <= 420) {
        mediumOrLargeRects.push(p.rect);
      }
    }
  }

  // 1. Cluster adjacent small squares into Comb character boxes (3+ cells in a row)
  const sortedSmall = [...smallRects].sort((a, b) =>
    Math.abs(a.y - b.y) > 6 ? a.y - b.y : a.x - b.x
  );
  const usedSmall = new Set<number>();

  for (let i = 0; i < sortedSmall.length; i++) {
    if (usedSmall.has(i)) continue;
    const cluster = [i];
    let prev = sortedSmall[i];

    for (let j = i + 1; j < sortedSmall.length; j++) {
      if (usedSmall.has(j)) continue;
      const cand = sortedSmall[j];
      const sameRow = Math.abs(cand.y - prev.y) <= 4 && Math.abs(cand.height - prev.height) <= 4;
      const sameWidth = Math.abs(cand.width - prev.width) <= 4;
      const gap = cand.x - (prev.x + prev.width);
      if (sameRow && sameWidth && gap >= -2 && gap <= 8) {
        cluster.push(j);
        prev = cand;
      }
    }

    if (cluster.length >= 3) {
      cluster.forEach((idx) => usedSmall.add(idx));
      const first = sortedSmall[cluster[0]];
      const last = sortedSmall[cluster[cluster.length - 1]];
      const combRect: VisualRect = {
        x: first.x,
        y: first.y,
        width: last.x + last.width - first.x,
        height: first.height,
      };
      const label = findNearestLabel(combRect, textItems, 'comb') || `Character Boxes (${cluster.length})`;
      const cls = classifyFieldByLabel(label, 'comb');
      detected.push({
        id: makeId('geo'),
        pageIndex,
        kind: 'comb',
        combCount: cluster.length,
        rect: combRect,
        label,
        value: '',
        dateFormat: cls.dateFormat,
        fontSize: 12,
        autoFit: true,
        fontFamily: 'courier',
        textAlign: 'center',
        color: '#0f172a',
        source: 'geometry',
        category: cls.category,
        confidence: 0.92,
        helperHint: cls.helperHint,
      });
    }
  }

  // 2. Remaining standalone small squares (10–22 pt) => Checkboxes
  for (let i = 0; i < sortedSmall.length; i++) {
    if (usedSmall.has(i)) continue;
    const r = sortedSmall[i];
    if (r.width <= 22 && r.height <= 22) {
      const label = findNearestLabel(r, textItems, 'checkbox') || 'Checkbox Option';
      const cls = classifyFieldByLabel(label, 'checkbox');
      detected.push({
        id: makeId('geo'),
        pageIndex,
        kind: 'checkbox',
        rect: r,
        label,
        value: '',
        checked: false,
        checkboxStyle: 'check',
        fontSize: 12,
        autoFit: false,
        fontFamily: 'helvetica',
        textAlign: 'center',
        color: '#0f172a',
        source: 'geometry',
        category: cls.category,
        confidence: 0.88,
        helperHint: cls.helperHint,
      });
    }
  }

  // 3. Rectangular entry boxes (text / multiline / signature marker)
  for (const r of mediumOrLargeRects) {
    const defaultKind: OverlayKind = r.height >= 42 ? 'multiline' : 'text';
    const label = findNearestLabel(r, textItems, defaultKind) || 'Text Box';
    const cls = classifyFieldByLabel(label, defaultKind);
    const kind: OverlayKind = cls.suggestedKind ?? defaultKind;
    detected.push({
      id: makeId('geo'),
      pageIndex,
      kind,
      rect: r,
      label,
      value: '',
      dateFormat: cls.dateFormat,
      fontSize: 11,
      autoFit: true,
      fontFamily: 'helvetica',
      textAlign: 'left',
      color: '#0f172a',
      source: 'geometry',
      category: cls.category,
      confidence: 0.85,
      helperHint: cls.helperHint,
    });
  }

  // 4. Horizontal blank lines => Single-line text or date field
  for (const r of hlines) {
    // Skip if already overlapping a detected box
    if (detected.some((d) => rectsOverlapRatio(d.rect, r) > 0.35)) continue;
    const label = findNearestLabel(r, textItems, 'text') || 'Blank Line Field';
    const cls = classifyFieldByLabel(label, 'text');
    const kind: OverlayKind = cls.suggestedKind === 'multiline' ? 'text' : (cls.suggestedKind ?? 'text');
    detected.push({
      id: makeId('geo'),
      pageIndex,
      kind,
      rect: r,
      label,
      value: '',
      dateFormat: cls.dateFormat,
      fontSize: 11,
      autoFit: true,
      fontFamily: 'helvetica',
      textAlign: 'left',
      color: '#0f172a',
      source: 'geometry',
      category: cls.category,
      confidence: 0.82,
      helperHint: cls.helperHint,
    });
  }

  // Deduplicate against already-existing fields (e.g., native AcroForm widgets on same page)
  const filtered = detected.filter((cand) => {
    return !existingFields.some(
      (ex) => ex.pageIndex === pageIndex && rectsOverlapRatio(ex.rect, cand.rect) > 0.45
    );
  });

  // Sort visually top-to-bottom, then left-to-right for natural tab / Guided Mode flow
  filtered.sort((a, b) =>
    Math.abs(a.rect.y - b.rect.y) > 14 ? a.rect.y - b.rect.y : a.rect.x - b.rect.x
  );

  return filtered;
}
