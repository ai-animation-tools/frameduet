import type { Composition, Frame, Original, ProjectDocument } from "./document.js";
import { resolveFrameGeometry, type Point, type Rect, type Size } from "./geometry.js";
import type { DocumentChange } from "./history.js";

const defaultCanvas: Composition["canvas"] = { width: 1600, height: 900, background: null };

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

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const bounds = (size: Size): Rect => ({ x: 0, y: 0, width: size.width, height: size.height });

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

/** Заполняет выбранную или первую пустую рамку, иначе ищет свободное место. */
export function placeOriginal(
  document: ProjectDocument,
  original: Original,
  sheetName: string,
  selectedId?: string,
): { document: ProjectDocument; frameId?: string } {
  const sheet = document.compositions[0] ?? {
    id: newId(),
    name: sheetName,
    canvas: defaultCanvas,
    frames: [],
  };
  const blank =
    sheet.frames.find((frame) => frame.id === selectedId && frame.content === null) ??
    sheet.frames.find((frame) => frame.content === null);
  const content = { source: { kind: "original", id: original.id }, fit: "contain", crop: null } as const;

  let frame: Frame;
  let frames: readonly Frame[];
  if (blank) {
    frame = { ...blank, content };
    frames = sheet.frames.map((item) => (item === blank ? frame : item));
  } else {
    let spaces = [bounds(sheet.canvas)];
    for (const { rect } of sheet.frames) spaces = spaces.flatMap((space) => subtract(space, rect));
    const { width, height } = sheet.canvas;
    const maxWidth = width * 0.46;
    const maxHeight = height * 0.68;
    let best: Rect | undefined;
    for (const space of spaces) {
      const area = {
        x: space.x + Math.max(0, space.width - maxWidth) / 2,
        y: space.y + Math.max(0, space.height - maxHeight) / 2,
        width: Math.min(space.width, maxWidth),
        height: Math.min(space.height, maxHeight),
      };
      const { canvas } = resolveFrameGeometry(area, bounds(original), "contain");
      if (!best || canvas.width * canvas.height > best.width * best.height) best = canvas;
    }
    if (!best) return { document };
    frame = { id: newId(), rect: best, content };
    frames = [...sheet.frames, frame];
  }

  return {
    document: { ...document, compositions: [{ ...sheet, frames }, ...document.compositions.slice(1)] },
    frameId: frame.id,
  };
}
