/** Прямоугольник в пикселях своей системы координат. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Размер полотна или декодированного оригинала в пикселях. */
export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Положение начала полотна на экране и число экранных пикселей на пиксель полотна. */
export interface Viewport {
  origin: Point;
  scale: number;
}

export type Fit = "contain" | "cover";

/** Пара видимых прямоугольников, связанных единым масштабом. */
export interface FrameGeometry {
  canvas: Rect;
  original: Rect;
  scale: number;
}

export function screenToCanvas(point: Point, view: Viewport): Point {
  return { x: (point.x - view.origin.x) / view.scale, y: (point.y - view.origin.y) / view.scale };
}

export function canvasToScreen(point: Point, view: Viewport): Point {
  return { x: view.origin.x + point.x * view.scale, y: view.origin.y + point.y * view.scale };
}

/** Даёт видимую область полотна и соответствующий ей вырез исходной области. */
export function resolveFrameGeometry(frame: Readonly<Rect>, source: Readonly<Rect>, fit: Fit): FrameGeometry {
  const scaleX = frame.width / source.width;
  const scaleY = frame.height / source.height;
  // По определяющей оси берём исходный размер. Обратное деление на масштаб
  // может вынести край за пределы источника даже при целых размерах рамки.
  if (fit === "contain") {
    const scale = Math.min(scaleX, scaleY);
    return {
      canvas: centerRect(
        frame,
        scale === scaleX ? frame.width : source.width * scale,
        scale === scaleY ? frame.height : source.height * scale,
      ),
      original: { ...source },
      scale,
    };
  }
  const scale = Math.max(scaleX, scaleY);
  return {
    canvas: { ...frame },
    original: centerRect(
      source,
      scale === scaleX ? source.width : frame.width / scale,
      scale === scaleY ? source.height : frame.height / scale,
    ),
    scale,
  };
}

function centerRect(bounds: Readonly<Rect>, width: number, height: number): Rect {
  return {
    x: bounds.x + (bounds.width - width) / 2,
    y: bounds.y + (bounds.height - height) / 2,
    width,
    height,
  };
}

export function canvasToOriginal(point: Point, geometry: FrameGeometry): Point {
  const { canvas, original, scale } = geometry;
  return { x: original.x + (point.x - canvas.x) / scale, y: original.y + (point.y - canvas.y) / scale };
}

export function originalToCanvas(point: Point, geometry: FrameGeometry): Point {
  const { canvas, original, scale } = geometry;
  return { x: canvas.x + (point.x - original.x) * scale, y: canvas.y + (point.y - original.y) * scale };
}

/** Округляет края для выбора целых пикселей и заново вычисляет размеры. */
export function roundPixelBounds(rect: Readonly<Rect>): Rect {
  const x = Math.round(rect.x);
  const y = Math.round(rect.y);
  return { x, y, width: Math.round(rect.x + rect.width) - x, height: Math.round(rect.y + rect.height) - y };
}

/** Положение рамки на полотне и область оригинала внутри неё. */
export interface Layout {
  frame: Rect;
  crop: Rect;
}

export type Target = keyof Layout;

/** Сдвигает только выбранный прямоугольник и сохраняет его целиком внутри границ. */
export function move(layout: Layout, target: Target, dx: number, dy: number, bounds: Size): Layout {
  const rect = layout[target];
  return {
    ...layout,
    [target]: {
      ...rect,
      x: Math.max(0, Math.min(bounds.width - rect.width, Math.round(rect.x + dx))),
      y: Math.max(0, Math.min(bounds.height - rect.height, Math.round(rect.y + dy))),
    },
  };
}
