/**
 * Local Document Photo Cleanup & 4-Corner Perspective Straightening Engine (Feature 1).
 *
 * Pure TypeScript pixel processing — 100% local, zero cloud uploads, works identically
 * on Windows Desktop, macOS Desktop, and Browser Edition (Cloudflare Pages).
 */

export type ScanFilterMode = 'document-scan' | 'high-contrast-bw' | 'original';

export interface NormalizedCorner {
  /** 0..1 relative to image width */
  x: number;
  /** 0..1 relative to image height */
  y: number;
}

/** Top-left, top-right, bottom-right, bottom-left normalized corners */
export type QuadCorners = [
  NormalizedCorner,
  NormalizedCorner,
  NormalizedCorner,
  NormalizedCorner,
];

export const DEFAULT_FULL_QUAD: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export interface RawPixelBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Solves an 8x8 linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solve8x8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-12) {
      throw new Error('Degenerate perspective corners — corners cannot be collinear.');
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes the 3x3 inverse homography matrix mapping destination rectangle pixels (u, v)
 * back to source image pixels (x, y) for clean bilinear sampling.
 */
export function computeInverseHomography(
  srcPts: Array<{ x: number; y: number }>,
  dstW: number,
  dstH: number
): number[] {
  const dstPts = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 },
  ];

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcPts[i].x;
    const y = srcPts[i].y;
    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }

  const h = solve8x8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Performs bilinear-interpolated 4-corner perspective warp from a source pixel buffer
 * into an upright destination buffer of size `dstW × dstH`.
 */
export function perspectiveWarpPixels(
  src: RawPixelBuffer,
  corners: QuadCorners,
  dstW: number,
  dstH: number
): RawPixelBuffer {
  const srcPts = corners.map((c) => ({
    x: c.x * (src.width - 1),
    y: c.y * (src.height - 1),
  }));

  const H = computeInverseHomography(srcPts, dstW, dstH);
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const sw = src.width;
  const sh = src.height;
  const sdata = src.data;

  for (let v = 0; v < dstH; v++) {
    for (let u = 0; u < dstW; u++) {
      const denom = H[6] * u + H[7] * v + H[8];
      const sx = (H[0] * u + H[1] * v + H[2]) / denom;
      const sy = (H[3] * u + H[4] * v + H[5]) / denom;

      const outIdx = (v * dstW + u) * 4;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);

      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) {
        const cx = Math.max(0, Math.min(sw - 1, Math.round(sx)));
        const cy = Math.max(0, Math.min(sh - 1, Math.round(sy)));
        const idx = (cy * sw + cx) * 4;
        out[outIdx] = sdata[idx];
        out[outIdx + 1] = sdata[idx + 1];
        out[outIdx + 2] = sdata[idx + 2];
        out[outIdx + 3] = 255;
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      out[outIdx] = sdata[i00] * w00 + sdata[i10] * w10 + sdata[i01] * w01 + sdata[i11] * w11;
      out[outIdx + 1] =
        sdata[i00 + 1] * w00 + sdata[i10 + 1] * w10 + sdata[i01 + 1] * w01 + sdata[i11 + 1] * w11;
      out[outIdx + 2] =
        sdata[i00 + 2] * w00 + sdata[i10 + 2] * w10 + sdata[i01 + 2] * w01 + sdata[i11 + 2] * w11;
      out[outIdx + 3] = 255;
    }
  }

  return { data: out, width: dstW, height: dstH };
}

/**
 * Fast integral-image local illumination normalization & scan cleanup filter.
 * Turns uneven tabletop photos into clean white printable paper forms while keeping
 * fine printed text, blank lines, and comb boxes sharp.
 */
export function applyScanFilter(buffer: RawPixelBuffer, mode: ScanFilterMode): RawPixelBuffer {
  if (mode === 'original') return buffer;

  const { width, height, data } = buffer;
  const total = width * height;
  const lum = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
  }

  // Build summed-area table (integral image) for fast O(1) local mean estimation
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = (y + 1) * stride;
    const prevOff = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += lum[y * width + x];
      integral[rowOff + x + 1] = integral[prevOff + x + 1] + rowSum;
    }
  }

  const radius = Math.max(12, Math.min(48, Math.round(Math.min(width, height) * 0.03)));
  const out = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;

    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[r1 + x1 + 1] -
        integral[r0 + x1 + 1] -
        integral[r1 + x0] +
        integral[r0 + x0];
      const localMean = Math.max(20, sum / area);

      const idx = y * width + x;
      const p = idx * 4;
      const l = lum[idx];

      if (mode === 'high-contrast-bw') {
        // Crisp binarized scan (dark ink vs pure white paper)
        const ink = l < localMean * 0.87 && l < 215 ? 18 : 255;
        out[p] = ink;
        out[p + 1] = ink;
        out[p + 2] = ink;
        out[p + 3] = 255;
      } else {
        // Clean Document Scan: divide by local illumination background to lift shadows cleanly
        const ratio = l / localMean;
        if (ratio >= 0.94) {
          out[p] = 255;
          out[p + 1] = 255;
          out[p + 2] = 255;
        } else {
          // Preserve subtle colour & dark ink strokes with strong contrast
          const scale = Math.min(1.15, (250 / localMean));
          const contrastBoost = ratio < 0.72 ? 0.82 : 1.0;
          out[p] = Math.max(0, Math.min(255, Math.round(data[p] * scale * contrastBoost)));
          out[p + 1] = Math.max(0, Math.min(255, Math.round(data[p + 1] * scale * contrastBoost)));
          out[p + 2] = Math.max(0, Math.min(255, Math.round(data[p + 2] * scale * contrastBoost)));
        }
        out[p + 3] = 255;
      }
    }
  }

  return { data: out, width, height };
}

export function isDefaultQuad(corners: QuadCorners): boolean {
  const eps = 0.005;
  return (
    Math.abs(corners[0].x) < eps &&
    Math.abs(corners[0].y) < eps &&
    Math.abs(corners[1].x - 1) < eps &&
    Math.abs(corners[1].y) < eps &&
    Math.abs(corners[2].x - 1) < eps &&
    Math.abs(corners[2].y - 1) < eps &&
    Math.abs(corners[3].x) < eps &&
    Math.abs(corners[3].y - 1) < eps
  );
}

/**
 * Renders a loaded HTMLImageElement or HTMLCanvasElement with optional 90° rotation,
 * 4-corner perspective straightening, and local document scan cleanup.
 */
export function renderEnhancedScanCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  options: {
    rotationDeg: 0 | 90 | 180 | 270;
    corners: QuadCorners;
    filter: ScanFilterMode;
    maxDimension?: number;
  }
): HTMLCanvasElement {
  const rawW = 'naturalWidth' in source ? source.naturalWidth : source.width;
  const rawH = 'naturalHeight' in source ? source.naturalHeight : source.height;
  const maxDim = options.maxDimension ?? 1800;

  const swapped = options.rotationDeg === 90 || options.rotationDeg === 270;
  const rotW = swapped ? rawH : rawW;
  const rotH = swapped ? rawW : rawH;

  const scale = Math.min(1, maxDim / Math.max(rotW, rotH));
  const targetW = Math.max(1, Math.round(rotW * scale));
  const targetH = Math.max(1, Math.round(rotH * scale));

  // 1. Draw rotated image onto staging canvas
  const stage = document.createElement('canvas');
  stage.width = targetW;
  stage.height = targetH;
  const sCtx = stage.getContext('2d');
  if (!sCtx) throw new Error('Unable to initialize canvas 2D context');

  sCtx.save();
  sCtx.translate(targetW / 2, targetH / 2);
  sCtx.rotate((options.rotationDeg * Math.PI) / 180);
  const drawW = swapped ? targetH : targetW;
  const drawH = swapped ? targetW : targetH;
  sCtx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  sCtx.restore();

  let pixels: RawPixelBuffer = {
    data: sCtx.getImageData(0, 0, targetW, targetH).data,
    width: targetW,
    height: targetH,
  };

  // 2. Apply 4-corner perspective warp if corners were adjusted
  if (!isDefaultQuad(options.corners)) {
    const topW = Math.hypot(
      (options.corners[1].x - options.corners[0].x) * targetW,
      (options.corners[1].y - options.corners[0].y) * targetH
    );
    const botW = Math.hypot(
      (options.corners[2].x - options.corners[3].x) * targetW,
      (options.corners[2].y - options.corners[3].y) * targetH
    );
    const leftH = Math.hypot(
      (options.corners[3].x - options.corners[0].x) * targetW,
      (options.corners[3].y - options.corners[0].y) * targetH
    );
    const rightH = Math.hypot(
      (options.corners[2].x - options.corners[1].x) * targetW,
      (options.corners[2].y - options.corners[1].y) * targetH
    );
    const outW = Math.max(64, Math.round(Math.max(topW, botW)));
    const outH = Math.max(64, Math.round(Math.max(leftH, rightH)));
    pixels = perspectiveWarpPixels(pixels, options.corners, outW, outH);
  }

  // 3. Apply scan lighting / contrast cleanup
  pixels = applyScanFilter(pixels, options.filter);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = pixels.width;
  finalCanvas.height = pixels.height;
  const fCtx = finalCanvas.getContext('2d');
  if (!fCtx) throw new Error('Unable to initialize output canvas');
  const imgData = fCtx.createImageData(pixels.width, pixels.height);
  imgData.data.set(pixels.data);
  fCtx.putImageData(imgData, 0, 0);
  return finalCanvas;
}
