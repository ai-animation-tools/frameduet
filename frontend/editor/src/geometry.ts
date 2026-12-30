/** Прямоугольник в целых пикселях своей системы координат. */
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
