import type { FrameContent } from "./document.js";
import { canvasToOriginal, resolveFrameGeometry, type Point, type Rect } from "./geometry.js";

export const maxCropZoom = 8;

function cropLength(start: number, end: number) {
  const length = end - start;
  // После обратного сложения дробный край должен остаться внутри источника.
  return start + length > end ? length * (1 - Number.EPSILON) : length;
}

/** Сохраняет видимые пиксели и их положение в части прежней рамки. */
export function cropForSplit(
  frame: Readonly<Rect>,
  source: Readonly<Rect>,
  content: FrameContent,
  part: Readonly<Rect>,
): FrameContent | undefined {
  const current = resolveFrameGeometry(frame, content.crop ?? source, content.fit);
  const { canvas, original, scale } = current;
  const x = Math.max(canvas.x, part.x);
  const y = Math.max(canvas.y, part.y);
  const right = Math.min(canvas.x + canvas.width, part.x + part.width);
  const bottom = Math.min(canvas.y + canvas.height, part.y + part.height);
  if (right <= x || bottom <= y) return;

  const near = canvasToOriginal({ x, y }, current);
  const far = canvasToOriginal({ x: right, y: bottom }, current);
  const cropX = Math.max(source.x, near.x);
  const cropY = Math.max(source.y, near.y);
  const crop = {
    x: cropX,
    y: cropY,
    width: cropLength(cropX, Math.min(far.x, original.x + original.width, source.x + source.width)),
    height: cropLength(cropY, Math.min(far.y, original.y + original.height, source.y + source.height)),
  };
  if (crop.width <= 0 || crop.height <= 0) return;
  const resolved = resolveFrameGeometry(part, crop, content.fit);
  const close = (left: number, right: number) => Math.abs(left - right) < 1e-8;
  // В режиме вписывания поля допустимы только там, где новый вырез сохраняет центр.
  if (
    !close(resolved.canvas.x, x) ||
    !close(resolved.canvas.y, y) ||
    !close(resolved.canvas.width, right - x) ||
    !close(resolved.canvas.height, bottom - y) ||
    !close(resolved.scale / scale, 1)
  )
    return;
  return { ...content, crop };
}

export function cropZoom(frame: Readonly<Rect>, source: Readonly<Rect>, content: FrameContent): number {
  const scale = resolveFrameGeometry(frame, content.crop ?? source, content.fit).scale;
  return scale / resolveFrameGeometry(frame, source, content.fit).scale;
}

/** Преобразует жест над фото в абсолютный вырез внутри исходной области. */
export function changeCrop(
  frame: Readonly<Rect>,
  source: Readonly<Rect>,
  content: FrameContent,
  change: { zoom: number; pivot: Point; target?: Point },
): FrameContent {
  const current = resolveFrameGeometry(frame, content.crop ?? source, content.fit);
  const fit = resolveFrameGeometry(frame, source, content.fit);
  const scale =
    fit.scale * Math.min(Math.max(1, change.zoom), Math.max(maxCropZoom, current.scale / fit.scale));
  const width = Math.min(source.width, frame.width / scale);
  const height = Math.min(source.height, frame.height / scale);
  const anchor = canvasToOriginal(change.pivot, current);
  const target = change.target ?? change.pivot;
  // Если фото уже рамки по одной оси, оно остаётся по центру этой оси.
  const left = frame.x + (frame.width - width * scale) / 2;
  const top = frame.y + (frame.height - height * scale) / 2;
  const right = source.x + source.width;
  const bottom = source.y + source.height;
  const x = Math.max(source.x, Math.min(right - width, anchor.x - (target.x - left) / scale));
  const y = Math.max(source.y, Math.min(bottom - height, anchor.y - (target.y - top) / scale));
  const crop = {
    x,
    y,
    width: x + width > right ? cropLength(x, right) : width,
    height: y + height > bottom ? cropLength(y, bottom) : height,
  };
  if (
    Math.abs(crop.x - current.original.x) < 1e-8 &&
    Math.abs(crop.y - current.original.y) < 1e-8 &&
    Math.abs(crop.width - current.original.width) < 1e-8 &&
    Math.abs(crop.height - current.original.height) < 1e-8
  )
    return content;
  return { ...content, crop };
}
