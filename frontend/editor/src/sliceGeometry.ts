import { splitRect } from "./division.js";
import type { Composition, Frame } from "./document.js";
import type { Point, Rect } from "./geometry.js";
import { newId } from "./sheet.js";

function replaceRegion(sheet: Composition, target: Frame | undefined, rects: readonly Rect[]): Composition {
  const regions = rects.map((rect, index) => ({
    id: index === 0 && target ? target.id : newId(),
    rect,
    content: null,
  }));
  return {
    ...sheet,
    frames: target
      ? sheet.frames.flatMap((frame) => (frame === target ? regions : [frame]))
      : [...sheet.frames, ...regions],
  };
}

function regionBounds(sheet: Composition, region: Frame | undefined): Readonly<Rect> {
  return region?.rect ?? { x: 0, y: 0, width: sheet.canvas.width, height: sheet.canvas.height };
}

/** Строит одну ось от общих границ. Смежные края при нулевом зазоре совпадают. */
function gridAxis(origin: number, extent: number, count: number, margin: number, gap: number) {
  if (!Number.isSafeInteger(count) || count < 1) return;
  const start = origin + margin;
  const end = origin + extent - margin;
  const room = extent - 2 * margin - (count - 1) * gap;
  if (room < count || !Number.isFinite(room)) return;
  const length = room / count;
  const step = length + gap;
  const edge = (index: number) => start + index * step;
  return Array.from({ length: count }, (_, index) => {
    const from = edge(index);
    const to = index + 1 === count ? end : edge(index + 1) - gap;
    return { from, length: to - from };
  });
}

/** Добавляет сетку к оригиналу или заменяет выбранную область сеткой в её границах. */
export function gridRegions(
  sheet: Composition,
  target: Frame | undefined,
  columns: number,
  rows: number,
  margin: number,
  gap: number,
): Composition | undefined {
  if (margin < 0 || gap < 0) return;
  const rect = regionBounds(sheet, target);
  const x = gridAxis(rect.x, rect.width, columns, margin, gap);
  const y = gridAxis(rect.y, rect.height, rows, margin, gap);
  if (!x || !y) return;
  return replaceRegion(
    sheet,
    target,
    y.flatMap((row) =>
      x.map((column) => ({ x: column.from, y: row.from, width: column.length, height: row.length })),
    ),
  );
}

/** Делит только заданную область или весь оригинал, когда разметка ещё пуста. */
export function splitRegion(
  sheet: Composition,
  target: Frame | undefined,
  axis: keyof Point,
  offset: number | undefined,
  gap: number,
): Composition | undefined {
  const rect = regionBounds(sheet, target);
  const dimension = axis === "x" ? "width" : "height";
  const parts = splitRect(rect, axis, rect[axis] + (offset ?? rect[dimension] / 2), gap);
  if (!parts || parts.some((part) => part[dimension] < 1)) return;
  return replaceRegion(sheet, target, parts);
}
