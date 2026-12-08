/**
 * Pixel / Raster Form Field Detector (Feature 1 & Scanned PDFs).
 *
 * Detects horizontal blank lines, rectangular entry boxes, character comb grids,
 * and square checkboxes directly from grayscale bitmap pixels (photographed paper
 * forms or scanned image-only PDFs) — 100% locally in pure TypeScript.
 *
 * Emits RawGeometryPrimitive[] in Visual Page Points so buildOverlayFieldsFromGeometry()
 * seamlessly clusters comb grids, detects checkboxes, associates OCR labels, and
 * protects signature/witness boxes identically to native digital PDFs.
 */
import type { PageGeometry, VisualRect } from '../types';
import type { RawGeometryPrimitive } from './geometry';

interface LineSegment {
  pos: number; // y for horizontal, x for vertical
  start: number;
  end: number;
}

function mergeParallelSegments(
  segments: LineSegment[],
  posTol: number,
  gapTol: number
): LineSegment[] {
  if (segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) =>
    Math.abs(a.pos - b.pos) > posTol ? a.pos - b.pos : a.start - b.start
  );

  const merged: LineSegment[] = [];
  for (const seg of sorted) {
    const match = merged.find(
      (m) =>
        Math.abs(m.pos - seg.pos) <= posTol &&
        seg.start <= m.end + gapTol &&
        seg.end >= m.start - gapTol
    );
    if (match) {
      match.pos = (match.pos + seg.pos) / 2;
      match.start = Math.min(match.start, seg.start);
      match.end = Math.max(match.end, seg.end);
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/**
 * Core pure-pixel raster line & box detector.
 * Works on any RGBA Uint8ClampedArray (canvas ImageData or synthetic unit-test bitmap).
 */
export function detectRasterPrimitivesFromPixels(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  geom: PageGeometry
): RawGeometryPrimitive[] {
  if (imgW < 32 || imgH < 32) return [];

  const pxPerPtX = imgW / Math.max(1, geom.visualWidth);
  const pxPerPtY = imgH / Math.max(1, geom.visualHeight);
  const ptPerPxX = 1 / pxPerPtX;
  const ptPerPxY = 1 / pxPerPtY;

  // 1. Convert to binary dark mask (1 = ink/line, 0 = white paper)
  const dark = new Uint8Array(imgW * imgH);
  let lumSum = 0;
  const lum = new Uint8Array(imgW * imgH);
  for (let i = 0; i < imgW * imgH; i++) {
    const p = i * 4;
    const v = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
    lum[i] = v;
    lumSum += v;
  }
  const meanLum = lumSum / (imgW * imgH);
  const thresh = Math.max(90, Math.min(195, Math.round(meanLum * 0.72)));
  for (let i = 0; i < dark.length; i++) {
    dark[i] = lum[i] < thresh ? 1 : 0;
  }

  const minBoxPxX = Math.max(8, Math.round(10 * pxPerPtX));
  const minBoxPxY = Math.max(8, Math.round(10 * pxPerPtY));
  const maxGapPx = Math.max(1, Math.round(1.5 * pxPerPtX));

  // 2. Scan horizontal dark runs (allow tiny 1-2px scan breaks)
  const rawH: LineSegment[] = [];
  for (let y = 0; y < imgH; y++) {
    const rowOff = y * imgW;
    let runStart = -1;
    let gap = 0;
    for (let x = 0; x < imgW; x++) {
      if (dark[rowOff + x]) {
        if (runStart < 0) runStart = x;
        gap = 0;
      } else if (runStart >= 0) {
        gap++;
        if (gap > maxGapPx) {
          const runEnd = x - gap;
          if (runEnd - runStart >= minBoxPxX) {
            rawH.push({ pos: y, start: runStart, end: runEnd });
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart >= 0) {
      const runEnd = imgW - 1 - gap;
      if (runEnd - runStart >= minBoxPxX) {
        rawH.push({ pos: y, start: runStart, end: runEnd });
      }
    }
  }

  // 3. Scan vertical dark runs
  const rawV: LineSegment[] = [];
  for (let x = 0; x < imgW; x++) {
    let runStart = -1;
    let gap = 0;
    for (let y = 0; y < imgH; y++) {
      if (dark[y * imgW + x]) {
        if (runStart < 0) runStart = y;
        gap = 0;
      } else if (runStart >= 0) {
        gap++;
        if (gap > maxGapPx) {
          const runEnd = y - gap;
          if (runEnd - runStart >= minBoxPxY) {
            rawV.push({ pos: x, start: runStart, end: runEnd });
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart >= 0) {
      const runEnd = imgH - 1 - gap;
      if (runEnd - runStart >= minBoxPxY) {
        rawV.push({ pos: x, start: runStart, end: runEnd });
      }
    }
  }

  const posTol = Math.max(2, Math.round(2.5 * pxPerPtX));
  const hLines = mergeParallelSegments(rawH, posTol, posTol);
  const vLines = mergeParallelSegments(rawV, posTol, posTol);

  const primitives: RawGeometryPrimitive[] = [];
  const usedHIndices = new Set<number>();

  // Helper: check if a continuous horizontal line exists covering [x1..x2] at y
  const hasHLineCovering = (y: number, x1: number, x2: number): number => {
    const tol = Math.max(3, Math.round(3.5 * pxPerPtY));
    return hLines.findIndex(
      (h) => Math.abs(h.pos - y) <= tol && h.start <= x1 + tol && h.end >= x2 - tol
    );
  };

  // 4. Reconstruct rectangles & comb cells from intersecting vertical & horizontal lines
  // Group vertical lines that share nearly identical top & bottom endpoints
  const vSorted = [...vLines].sort((a, b) => a.pos - b.pos);
  const rectSet: VisualRect[] = [];

  for (let i = 0; i < vSorted.length; i++) {
    const vLeft = vSorted[i];
    const hPx = vLeft.end - vLeft.start;
    const hPt = hPx * ptPerPxY;
    if (hPt < 10 || hPt > 420) continue;

    // Look for the nearest matching right vertical wall with compatible top/bottom span
    const spanTol = Math.max(4, Math.round(4 * pxPerPtY));
    for (let j = i + 1; j < vSorted.length; j++) {
      const vRight = vSorted[j];
      const wPx = vRight.pos - vLeft.pos;
      const wPt = wPx * ptPerPxX;
      if (wPt < 10) continue;
      if (wPt > geom.visualWidth * 0.94) break;

      const overlapTop = Math.max(vLeft.start, vRight.start);
      const overlapBot = Math.min(vLeft.end, vRight.end);
      if (overlapBot - overlapTop < Math.min(vLeft.end - vLeft.start, vRight.end - vRight.start) * 0.78) {
        continue;
      }

      if (Math.abs(vLeft.start - vRight.start) > spanTol && Math.abs(vLeft.end - vRight.end) > spanTol) {
        continue;
      }

      const topHIdx = hasHLineCovering(overlapTop, vLeft.pos, vRight.pos);
      const botHIdx = hasHLineCovering(overlapBot, vLeft.pos, vRight.pos);
      if (topHIdx >= 0 && botHIdx >= 0) {
        usedHIndices.add(topHIdx);
        usedHIndices.add(botHIdx);
        const vr: VisualRect = {
          x: vLeft.pos * ptPerPxX,
          y: overlapTop * ptPerPxY,
          width: wPt,
          height: (overlapBot - overlapTop) * ptPerPxY,
        };
        // Avoid duplicate identical rectangles
        const dup = rectSet.some(
          (r) =>
            Math.abs(r.x - vr.x) < 4 &&
            Math.abs(r.y - vr.y) < 4 &&
            Math.abs(r.width - vr.width) < 4 &&
            Math.abs(r.height - vr.height) < 4
        );
        if (!dup) {
          rectSet.push(vr);
          primitives.push({ kind: 'rect', rect: vr });
        }
        // Stop at the immediate next vertical wall so comb grids emit individual adjacent cells!
        break;
      }
    }
  }

  // 5. Remaining long standalone horizontal strokes -> Blank lines
  for (let i = 0; i < hLines.length; i++) {
    if (usedHIndices.has(i)) continue;
    const h = hLines[i];
    const wPt = (h.end - h.start) * ptPerPxX;
    if (wPt < 55 || wPt > geom.visualWidth * 0.92) continue;

    // Verify the strip directly above the line is mostly blank whitespace (not dark text underline)
    const sampleY0 = Math.max(0, Math.round(h.pos - 14 * pxPerPtY));
    const sampleY1 = Math.max(sampleY0 + 1, Math.round(h.pos - 3 * pxPerPtY));
    let darkCount = 0;
    let totalCount = 0;
    for (let y = sampleY0; y < sampleY1; y += 2) {
      const rowOff = y * imgW;
      for (let x = Math.round(h.start); x < Math.round(h.end); x += 2) {
        darkCount += dark[rowOff + x];
        totalCount++;
      }
    }
    const inkDensityAbove = totalCount > 0 ? darkCount / totalCount : 0;
    if (inkDensityAbove > 0.14) continue;

    const lineY = h.pos * ptPerPxY;
    primitives.push({
      kind: 'hline',
      rect: {
        x: h.start * ptPerPxX,
        y: Math.max(0, lineY - 22),
        width: wPt,
        height: 22,
      },
    });
  }

  return primitives;
}

/**
 * Convenience wrapper for HTMLCanvasElement (rendered PDF page or scanned photo).
 */
export function detectRasterPrimitivesFromCanvas(
  canvas: HTMLCanvasElement,
  geom: PageGeometry
): RawGeometryPrimitive[] {
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return detectRasterPrimitivesFromPixels(imgData.data, canvas.width, canvas.height, geom);
}
