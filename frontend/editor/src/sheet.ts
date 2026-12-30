import {
  sourceArea,
  type Composition,
  type Frame,
  type ProjectDocument,
  type Reference,
  type SourceKind,
} from "./document.js";
import { cropForSplit } from "./crop.js";
import { splitRect } from "./division.js";
import { resolveFrameGeometry, type Point, type Rect, type Size } from "./geometry.js";
import type { DocumentChange } from "./history.js";

export const defaultCanvas: Composition["canvas"] = { width: 1600, height: 900, background: null };

export const ratios = [
  [16, 9],
  [4, 3],
  [3, 2],
  [9, 16],
  [3, 4],
  [2, 3],
  [1, 1],
] as const;

export function sizeForRatio(size: Size, [width, height]: readonly [number, number]): Size {
  const scale = Math.max(1, Math.round(Math.max(size.width, size.height) / Math.max(width, height)));
  return { width: width * scale, height: height * scale };
}

export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const bounds = (size: Size): Rect => ({ x: 0, y: 0, width: size.width, height: size.height });

export function newSheet(name: string): Composition {
  return { id: newId(), name, canvas: defaultCanvas, frames: [] };
}

export function newFrame(sheet: Composition): Frame {
  const { width, height } = sheet.canvas;
  return {
    id: newId(),
    rect: { x: width / 4, y: height / 4, width: width / 2, height: height / 2 },
    content: null,
  };
}

export function copyFrame(sheet: Composition, frame: Frame): Frame {
  const { rect } = frame;
  return {
    ...frame,
    id: newId(),
    rect: {
      ...rect,
      x: Math.max(0, Math.min(sheet.canvas.width - rect.width, rect.x + sheet.canvas.width * 0.05)),
      y: Math.max(0, Math.min(sheet.canvas.height - rect.height, rect.y + sheet.canvas.height * 0.05)),
    },
  };
}

export function resizeSheet(sheet: Composition, size: Size): Composition {
  if (
    ![size.width, size.height].every((value) => Number.isSafeInteger(value) && value > 0) ||
    (size.width === sheet.canvas.width && size.height === sheet.canvas.height)
  )
    return sheet;
  const { canvas, scale } = resolveFrameGeometry(bounds(size), bounds(sheet.canvas), "contain");
  return {
    ...sheet,
    canvas: { ...sheet.canvas, ...size },
    frames: sheet.frames.map((frame) => ({
      ...frame,
      rect: {
        x: canvas.x + frame.rect.x * scale,
        y: canvas.y + frame.rect.y * scale,
        width: frame.rect.width * scale,
        height: frame.rect.height * scale,
      },
    })),
  };
}

export function changeSheet(id: string, change: (sheet: Composition) => Composition): DocumentChange {
  return (document) => {
    const sheet = document.compositions.find((item) => item.id === id);
    if (!sheet) return document;
    const updated = change(sheet);
    if (sheet === updated) return document;
    return {
      ...document,
      compositions: document.compositions.map((item) => (item === sheet ? updated : item)),
    };
  };
}

export function updateFrame(sheet: Composition, frame: Frame, updated: Frame | null): Composition {
  if (frame === updated || !sheet.frames.includes(frame)) return sheet;
  return {
    ...sheet,
    frames: updated
      ? sheet.frames.map((item) => (item === frame ? updated : item))
      : sheet.frames.filter((item) => item !== frame),
  };
}

export function splitFrame(
  document: ProjectDocument,
  sheet: Composition,
  frame: Frame,
  axis: keyof Point,
  offset: number | undefined,
  gap: number,
): { sheet: Composition } | { problem: "splitTooSmall" | "splitNeedsCover" } {
  const length = axis === "x" ? frame.rect.width : frame.rect.height;
  const parts = splitRect(frame.rect, axis, frame.rect[axis] + (offset ?? length / 2), gap);
  if (!parts) return { problem: "splitTooSmall" };
  const [first, second] = parts;
  let firstContent = frame.content;
  let secondContent = frame.content;
  if (frame.content) {
    const source = sourceArea(document, frame.content.source);
    if (!source) return { problem: "splitNeedsCover" };
    const a = cropForSplit(frame.rect, source.rect, frame.content, first);
    const b = cropForSplit(frame.rect, source.rect, frame.content, second);
    if (!a || !b) return { problem: "splitNeedsCover" };
    firstContent = a;
    secondContent = b;
  }
  return {
    sheet: {
      ...sheet,
      frames: sheet.frames.flatMap((item) =>
        item === frame
          ? [
              { ...frame, rect: first, content: firstContent },
              { id: newId(), rect: second, content: secondContent },
            ]
          : [item],
      ),
    },
  };
}

export function orderFrame(sheet: Composition, frame: Frame, position: "front" | "back"): Composition {
  const index = sheet.frames.indexOf(frame);
  if (index < 0 || index === (position === "front" ? sheet.frames.length - 1 : 0)) return sheet;
  const rest = sheet.frames.filter((item) => item !== frame);
  return { ...sheet, frames: position === "front" ? [...rest, frame] : [frame, ...rest] };
}

export function hitFrame(sheet: Composition, { x, y }: Point): Frame | undefined {
  if (x < 0 || y < 0 || x >= sheet.canvas.width || y >= sheet.canvas.height) return;
  for (let index = sheet.frames.length - 1; index >= 0; index -= 1) {
    const frame = sheet.frames[index];
    if (!frame) continue;
    const { rect } = frame;
    if (x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height) return frame;
  }
  return undefined;
}

// Разбивает свободный прямоугольник на непересекающиеся полосы вокруг пересечения.
function subtract(rect: Rect, occupied: Readonly<Rect>): Rect[] {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const x = Math.max(rect.x, occupied.x);
  const y = Math.max(rect.y, occupied.y);
  const endX = Math.min(right, occupied.x + occupied.width);
  const endY = Math.min(bottom, occupied.y + occupied.height);
  if (endX <= x || endY <= y) return [rect];
  return [
    { x: rect.x, y: rect.y, width: rect.width, height: y - rect.y },
    { x: rect.x, y: endY, width: rect.width, height: bottom - endY },
    { x: rect.x, y, width: x - rect.x, height: endY - y },
    { x: endX, y, width: right - endX, height: endY - y },
  ].filter(({ width, height }) => width > 0 && height > 0);
}

interface Placement {
  selectedId?: string;
  drop?: { point: Point; forceNew: boolean };
}

/** Кнопка ищет свободное место, сброс материала указывает место или рамку явно. */
export function placeMaterial(
  document: ProjectDocument,
  source: Reference<SourceKind>,
  sheet: Composition,
  { selectedId, drop }: Placement = {},
): { document: ProjectDocument; frameId?: string } {
  const area = sourceArea(document, source)?.rect;
  if (!area) return { document };
  const target = drop
    ? drop.forceNew
      ? undefined
      : hitFrame(sheet, drop.point)
    : (sheet.frames.find((frame) => frame.id === selectedId && frame.content === null) ??
      sheet.frames.find((frame) => frame.content === null));
  const content = { source, fit: "contain", crop: null } as const;

  let frame: Frame;
  let updated: Composition;
  if (target) {
    frame = { ...target, content };
    updated = updateFrame(sheet, target, frame);
  } else {
    const { width, height } = sheet.canvas;
    const maxWidth = width * 0.46;
    const maxHeight = height * 0.68;
    let best: Rect | undefined;
    if (drop) {
      if (drop.point.x < 0 || drop.point.x >= width || drop.point.y < 0 || drop.point.y >= height)
        return { document };
      const { canvas } = resolveFrameGeometry(
        bounds({ width: maxWidth, height: maxHeight }),
        area,
        "contain",
      );
      best = {
        ...canvas,
        x: Math.max(0, Math.min(width - canvas.width, drop.point.x - canvas.width / 2)),
        y: Math.max(0, Math.min(height - canvas.height, drop.point.y - canvas.height / 2)),
      };
    } else {
      let spaces = [bounds(sheet.canvas)];
      for (const { rect } of sheet.frames) spaces = spaces.flatMap((space) => subtract(space, rect));
      for (const space of spaces) {
        const areaLimit = {
          x: space.x + Math.max(0, space.width - maxWidth) / 2,
          y: space.y + Math.max(0, space.height - maxHeight) / 2,
          width: Math.min(space.width, maxWidth),
          height: Math.min(space.height, maxHeight),
        };
        const { canvas } = resolveFrameGeometry(areaLimit, area, "contain");
        if (!best || canvas.width * canvas.height > best.width * best.height) best = canvas;
      }
    }
    if (!best) return { document };
    frame = { id: newId(), rect: best, content };
    updated = { ...sheet, frames: [...sheet.frames, frame] };
  }

  return {
    document: document.compositions.includes(sheet)
      ? changeSheet(sheet.id, () => updated)(document)
      : { ...document, compositions: [...document.compositions, updated] },
    frameId: frame.id,
  };
}
