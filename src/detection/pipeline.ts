/**
 * Unified Intelligent Form Detection Pipeline.
 * Combines:
 *  1. Native PDF AcroForm widget extraction
 *  2. PDF Vector Geometry analysis (boxes, comb character grids, checkboxes, blank lines)
 *  3. Native PDF text + optional Local OCR for scanned documents
 *  4. Semantic classification & natural reading-order sorting
 */
import type { OverlayField, PageTextData } from '../types';
import { extractAcroFormFields } from './acroform';
import { buildOverlayFieldsFromGeometry, extractVectorPrimitivesFromPdf } from './geometry';

export interface DetectionSummary {
  fields: OverlayField[];
  acroFormCount: number;
  geometryCount: number;
}

export async function detectAllFormFields(
  pdfBytes: Uint8Array,
  pageTexts: Record<number, PageTextData>
): Promise<DetectionSummary> {
  const acroFields = await extractAcroFormFields(pdfBytes);
  const vectorMap = await extractVectorPrimitivesFromPdf(pdfBytes);

  const geoFields: OverlayField[] = [];
  for (const [pageIndex, primitives] of vectorMap.entries()) {
    const textItems = pageTexts[pageIndex]?.items ?? [];
    const detected = buildOverlayFieldsFromGeometry(pageIndex, primitives, textItems, [
      ...acroFields,
      ...geoFields,
    ]);
    geoFields.push(...detected);
  }

  const all = [...acroFields, ...geoFields].sort((a, b) => {
    if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex;
    return Math.abs(a.rect.y - b.rect.y) > 14 ? a.rect.y - b.rect.y : a.rect.x - b.rect.x;
  });

  return {
    fields: all,
    acroFormCount: acroFields.length,
    geometryCount: geoFields.length,
  };
}
