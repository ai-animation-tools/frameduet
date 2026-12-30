import type { Composition, Frame } from "./document.js";
import { canvasToScreen, type Point, type Rect, type Size, type Viewport } from "./geometry.js";

const snapRadius = 7;

// Сетка делит полотно в тех же пропорциях при любом размере и масштабе.
export function gridLines(length: number, axis: "x" | "y"): number[] {
  const count = axis === "x" ? 16 : 9;
  return Array.from({ length: count - 1 }, (_, index) => (length * (index + 1)) / count);
}

const grips = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  w: [0, 0.5],
  e: [1, 0.5],
  sw: [0, 1],
  s: [0.5, 1],
  se: [1, 1],
} as const;

export type Grip = keyof typeof grips;
export type Alignment = "left" | "centerX" | "right" | "top" | "centerY" | "bottom";
export type Guides = { x?: number; y?: number };

export function gripPoints(rect: Readonly<Rect>, view: Viewport) {
  return (Object.keys(grips) as Grip[]).map((grip) => {
    const [x, y] = grips[grip];
    return { grip, point: canvasToScreen({ x: rect.x + x * rect.width, y: rect.y + y * rect.height }, view) };
  });
}

export function hitGrip(rect: Readonly<Rect>, view: Viewport, point: Point): Grip | undefined {
  let nearest = snapRadius;
  let found: Grip | undefined;
  for (const handle of gripPoints(rect, view)) {
    const distance = Math.hypot(point.x - handle.point.x, point.y - handle.point.y);
    if (distance < nearest) {
      nearest = distance;
      found = handle.grip;
    }
  }
  return found;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function fitFrame(rect: Readonly<Rect>, size: Size): Rect {
  const width = clamp(rect.width, Number.EPSILON, size.width);
  const height = clamp(rect.height, Number.EPSILON, size.height);
  return {
    x: clamp(rect.x, 0, size.width - width),
    y: clamp(rect.y, 0, size.height - height),
    width,
    height,
  };
}

export function alignFrame(rect: Readonly<Rect>, size: Size, alignment: Alignment): Rect {
  const freeX = size.width - rect.width;
  const freeY = size.height - rect.height;
  switch (alignment) {
    case "left":
      return { ...rect, x: 0 };
    case "centerX":
      return { ...rect, x: freeX / 2 };
    case "right":
      return { ...rect, x: freeX };
    case "top":
      return { ...rect, y: 0 };
    case "centerY":
      return { ...rect, y: freeY / 2 };
    case "bottom":
      return { ...rect, y: freeY };
  }
}

export function withRect(frame: Frame, rect: Readonly<Rect>): Frame {
  const { x, y, width, height } = frame.rect;
  return x === rect.x && y === rect.y && width === rect.width && height === rect.height
    ? frame
    : { ...frame, rect };
}

function snapCandidates(sheet: Composition, axis: keyof Point, grid: boolean, except?: string) {
  const length = axis === "x" ? "width" : "height";
  const bound = sheet.canvas[length];
  return [
    0,
    bound / 2,
    bound,
    ...(grid ? gridLines(bound, axis) : []),
    ...sheet.frames
      .filter(({ id }) => id !== except)
      .flatMap(({ rect }) => [rect[axis], rect[axis] + rect[length] / 2, rect[axis] + rect[length]]),
  ];
}

function snapPosition(
  requested: number,
  min: number,
  limit: number,
  candidates: readonly number[],
  offsets: readonly number[],
  tolerance: number,
) {
  let closest = tolerance;
  let adjusted = requested;
  let guide: number | undefined;
  for (const candidate of candidates) {
    for (const offset of offsets) {
      const snapped = candidate - offset;
      const distance = Math.abs(snapped - requested);
      if (snapped >= min && snapped <= limit && distance < closest) {
        closest = distance;
        adjusted = snapped;
        guide = candidate;
      }
    }
  }
  return { adjusted, guide };
}

/** Удерживает обе точки нового выреза внутри неподвижного оригинала. */
export function drawRegion(
  sheet: Composition,
  start: Point,
  end: Point,
  scale: number,
  snap: boolean,
  grid: boolean,
) {
  const axis = (key: keyof Point, limit: number) => {
    const candidates = snap ? snapCandidates(sheet, key, grid) : [];
    const position = (point: Point) =>
      snapPosition(clamp(point[key], 0, limit), 0, limit, candidates, [0], snapRadius / scale);
    return [position(start), position(end)] as const;
  };
  const [left, right] = axis("x", sheet.canvas.width);
  const [top, bottom] = axis("y", sheet.canvas.height);
  return {
    rect: {
      x: Math.min(left.adjusted, right.adjusted),
      y: Math.min(top.adjusted, bottom.adjusted),
      width: Math.abs(left.adjusted - right.adjusted),
      height: Math.abs(top.adjusted - bottom.adjusted),
    },
    guides: { x: right.guide, y: bottom.guide },
  };
}

function motionAxis(
  start: number,
  length: number,
  max: number,
  delta: number,
  edge: number | undefined,
  candidates: readonly number[],
  tolerance: number,
) {
  const end = start + length;
  if (edge === 0.5 || delta === 0) return { start, length };
  const minimum = Math.min(1, length);
  const moving = edge === undefined;
  const min = edge === 1 ? start + minimum : moving ? Math.min(0, max - length) : Math.min(start, 0);
  const limit = moving ? Math.max(0, max - length) : edge === 0 ? end - minimum : Math.max(max, end);
  const origin = edge === 1 ? end : start;
  const requested = clamp(origin + delta, min, limit);
  const offsets = moving ? [0, length / 2, length] : [0];
  const { adjusted, guide } = snapPosition(requested, min, limit, candidates, offsets, tolerance);

  return {
    start: edge === 1 ? start : adjusted,
    length: moving ? length : edge === 0 ? end - adjusted : adjusted - start,
    guide,
  };
}

/** Считает геометрию от начала жеста. Порог привязки задан в экранных пикселях. */
export function moveFrame(
  sheet: Composition,
  frame: Frame,
  delta: Point,
  grip: Grip | undefined,
  scale: number,
  snap: boolean,
  grid: boolean,
): { rect: Rect; guides: Guides } {
  const { canvas } = sheet;
  const [horizontal, vertical] = grip ? grips[grip] : [];
  const candidates = (axis: keyof Point) => (snap ? snapCandidates(sheet, axis, grid, frame.id) : []);

  const { rect } = frame;
  const x = motionAxis(
    rect.x,
    rect.width,
    canvas.width,
    delta.x,
    horizontal,
    candidates("x"),
    snapRadius / scale,
  );
  const y = motionAxis(
    rect.y,
    rect.height,
    canvas.height,
    delta.y,
    vertical,
    candidates("y"),
    snapRadius / scale,
  );
  return {
    rect: { x: x.start, y: y.start, width: x.length, height: y.length },
    guides: { x: x.guide, y: y.guide },
  };
}
