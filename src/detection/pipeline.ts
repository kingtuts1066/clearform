/**
 * Unified Intelligent Form Detection Pipeline.
 * Combines:
 *  1. Native PDF AcroForm widget extraction
 *  2. PDF Vector Geometry analysis (boxes, comb character grids, checkboxes, blank lines)
 *  3. Pixel / Raster Geometry fallback for photographed paper forms & scanned PDFs
 *  4. Native PDF text + Local OCR label association & semantic classification
 */
import type { OverlayField, PageGeometry, PageTextData } from '../types';
import { extractAcroFormFields } from './acroform';
import { buildOverlayFieldsFromGeometry, extractVectorPrimitivesFromPdf } from './geometry';
import { detectRasterPrimitivesFromCanvas } from './rasterGeometry';

export interface DetectionSummary {
  fields: OverlayField[];
  acroFormCount: number;
  geometryCount: number;
  rasterCount: number;
}

export interface DetectAllOptions {
  geometries?: PageGeometry[];
  /** Optional canvas renderer for pages without vector geometry (scanned/photographed PDFs) */
  renderPageCanvas?: (pageIndex: number) => Promise<HTMLCanvasElement>;
}

export async function detectAllFormFields(
  pdfBytes: Uint8Array,
  pageTexts: Record<number, PageTextData>,
  options: DetectAllOptions = {}
): Promise<DetectionSummary> {
  const acroFields = await extractAcroFormFields(pdfBytes);
  const vectorMap = await extractVectorPrimitivesFromPdf(pdfBytes);

  const geoFields: OverlayField[] = [];
  let rasterCount = 0;

  for (const [pageIndex, vectorPrimitives] of vectorMap.entries()) {
    const textItems = pageTexts[pageIndex]?.items ?? [];
    let primitives = vectorPrimitives;
    let usedRaster = false;

    // Fallback to raster pixel box/line detection for scanned PDFs & photographed paper forms
    if (
      primitives.length < 2 &&
      options.renderPageCanvas &&
      options.geometries?.[pageIndex]
    ) {
      const canvas = await options.renderPageCanvas(pageIndex);
      const rasterPrims = detectRasterPrimitivesFromCanvas(canvas, options.geometries[pageIndex]);
      if (rasterPrims.length > 0) {
        primitives = [...primitives, ...rasterPrims];
        usedRaster = true;
      }
    }

    const detected = buildOverlayFieldsFromGeometry(pageIndex, primitives, textItems, [
      ...acroFields,
      ...geoFields,
    ]);
    if (usedRaster) rasterCount += detected.length;
    geoFields.push(...detected);
  }

  const all = [...acroFields, ...geoFields].sort((a, b) => {
    if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex;
    return Math.abs(a.rect.y - b.rect.y) > 14 ? a.rect.y - b.rect.y : a.rect.x - b.rect.x;
  });

  return {
    fields: all,
    acroFormCount: acroFields.length,
    geometryCount: geoFields.length - rasterCount,
    rasterCount,
  };
}
