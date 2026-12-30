import type { FrameContent } from "./document.js";
import { canvasToOriginal, resolveFrameGeometry, type Point, type Rect } from "./geometry.js";

export const maxCropZoom = 8;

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
    // У дробной координаты обратное сложение может вынести вырез за пределы фрагмента.
    width: x + width > right ? right - x : width,
    height: y + height > bottom ? bottom - y : height,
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
