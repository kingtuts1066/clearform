/**
 * Canonical PDF Coordinate Transformation Engine.
 *
 * All ClearForm overlays are stored in Visual Page Points (1 pt = 1/72 inch),
 * measured from the TOP-LEFT of the visually upright CropBox as displayed to the user.
 *
 * This module handles lossless transformations between:
 *  - Viewport CSS pixels (top-left origin, scaled by zoom)
 *  - Visual Page Points (top-left origin of visually upright CropBox)
 *  - Raw PDF User Space Points (bottom-left origin, unrotated MediaBox/CropBox space)
 * across all four PDF rotations (0°, 90°, 180°, 270°) and arbitrary CropBox offsets.
 */
import type { PageBox, PageGeometry, PageRotation, VisualRect } from '../types';

export interface Point2D {
  x: number;
  y: number;
}

export function normalizeRotation(deg: number): PageRotation {
  const mod = ((Math.round(deg) % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  return 0;
}

export function createPageGeometry(
  pageIndex: number,
  mediaBox: PageBox,
  cropBox: PageBox | undefined,
  rotationDeg: number
): PageGeometry {
  const rotation = normalizeRotation(rotationDeg);
  const effectiveCrop = cropBox ?? mediaBox;
  const swapped = rotation === 90 || rotation === 270;
  return {
    pageIndex,
    mediaBox,
    cropBox: effectiveCrop,
    rotation,
    visualWidth: swapped ? effectiveCrop.height : effectiveCrop.width,
    visualHeight: swapped ? effectiveCrop.width : effectiveCrop.height,
  };
}

/**
 * Converts a point in Visual Page Points (top-left origin of upright CropBox)
 * to raw PDF User Space Points (bottom-left origin, unrotated).
 */
export function visualPointToPdfPoint(pt: Point2D, geom: PageGeometry): Point2D {
  const { x: cx, y: cy, width: cw, height: ch } = geom.cropBox;
  switch (geom.rotation) {
    case 0:
      return { x: cx + pt.x, y: cy + ch - pt.y };
    case 90:
      return { x: cx + pt.y, y: cy + pt.x };
    case 180:
      return { x: cx + cw - pt.x, y: cy + pt.y };
    case 270:
      return { x: cx + cw - pt.y, y: cy + ch - pt.x };
  }
}

/**
 * Converts a point in raw PDF User Space Points (bottom-left origin, unrotated)
 * to Visual Page Points (top-left origin of upright CropBox).
 */
export function pdfPointToVisualPoint(pt: Point2D, geom: PageGeometry): Point2D {
  const { x: cx, y: cy, width: cw, height: ch } = geom.cropBox;
  switch (geom.rotation) {
    case 0:
      return { x: pt.x - cx, y: cy + ch - pt.y };
    case 90:
      return { x: pt.y - cy, y: pt.x - cx };
    case 180:
      return { x: cx + cw - pt.x, y: pt.y - cy };
    case 270:
      return { x: cy + ch - pt.y, y: cx + cw - pt.x };
  }
}

/**
 * Converts a raw PDF bounding box [x1, y1, x2, y2] (e.g. from AcroForm widget
 * or PDF vector path) into a VisualRect in upright page coordinates.
 */
export function pdfRectToVisualRect(
  pdfRect: [number, number, number, number],
  geom: PageGeometry
): VisualRect {
  const [x1, y1, x2, y2] = pdfRect;
  const corners = [
    pdfPointToVisualPoint({ x: x1, y: y1 }, geom),
    pdfPointToVisualPoint({ x: x2, y: y1 }, geom),
    pdfPointToVisualPoint({ x: x1, y: y2 }, geom),
    pdfPointToVisualPoint({ x: x2, y: y2 }, geom),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

/**
 * Converts a VisualRect back into raw PDF user-space bounding box [minX, minY, maxX, maxY].
 */
export function visualRectToPdfBoundingBox(
  rect: VisualRect,
  geom: PageGeometry
): [number, number, number, number] {
  const corners = [
    visualPointToPdfPoint({ x: rect.x, y: rect.y }, geom),
    visualPointToPdfPoint({ x: rect.x + rect.width, y: rect.y }, geom),
    visualPointToPdfPoint({ x: rect.x, y: rect.y + rect.height }, geom),
    visualPointToPdfPoint({ x: rect.x + rect.width, y: rect.y + rect.height }, geom),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Returns the counter-clockwise rotation angle (in degrees) to pass to pdf-lib
 * `drawText(..., { rotate: degrees(angle) })` so text appears visually upright
 * on a page with `/Rotate = geom.rotation`.
 */
export function pdfTextRotationDegrees(geom: PageGeometry): number {
  return geom.rotation;
}

/**
 * Converts Visual Page Points to CSS viewport pixels at a given zoom scale.
 */
export function visualRectToScreenRect(rect: VisualRect, zoomScale: number): VisualRect {
  return {
    x: rect.x * zoomScale,
    y: rect.y * zoomScale,
    width: rect.width * zoomScale,
    height: rect.height * zoomScale,
  };
}

/**
 * Converts CSS viewport pixels back to Visual Page Points.
 */
export function screenPointToVisualPoint(pt: Point2D, zoomScale: number): Point2D {
  const safeScale = zoomScale > 0 ? zoomScale : 1;
  return {
    x: pt.x / safeScale,
    y: pt.y / safeScale,
  };
}

/**
 * Clamps a VisualRect so it remains within the visible page bounds with minimum dimensions.
 */
export function clampVisualRect(rect: VisualRect, geom: PageGeometry, minSize = 10): VisualRect {
  const width = Math.max(minSize, Math.min(rect.width, geom.visualWidth));
  const height = Math.max(minSize, Math.min(rect.height, geom.visualHeight));
  const x = Math.max(0, Math.min(rect.x, geom.visualWidth - width));
  const y = Math.max(0, Math.min(rect.y, geom.visualHeight - height));
  return { x, y, width, height };
}
