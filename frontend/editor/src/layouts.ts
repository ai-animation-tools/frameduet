import type { Composition, Frame } from "./document.js";
import { roundPixelBounds, type Rect, type Size } from "./geometry.js";
import { newId } from "./sheet.js";

/** Только геометрия полотна и рамок, без содержимого и идентификаторов проекта. */
export interface LayoutGeometry {
  readonly canvas: Readonly<Size>;
  readonly rectangles: readonly Readonly<Rect>[];
}

/** Пользовательский шаблон с идентификатором в библиотеке оболочки. */
export interface NamedLayout {
  readonly id: string;
  readonly name: string;
  readonly geometry: LayoutGeometry;
}

/** Берёт только поля, которые описывают раскладку. */
export function sheetLayout(sheet: Composition): LayoutGeometry {
  const { width, height } = sheet.canvas;
  return {
    canvas: { width, height },
    rectangles: sheet.frames.map(({ rect: { x, y, width, height } }) => ({ x, y, width, height })),
  };
}

const referenceCanvas = { width: 1920, height: 1080 };

export const builtInLayouts = [
  {
    label: "layoutLeftColumn",
    geometry: {
      canvas: referenceCanvas,
      rectangles: [
        { x: 0, y: 0, width: 782, height: 1080 },
        { x: 786, y: 0, width: 565, height: 542 },
        { x: 1355, y: 0, width: 565, height: 542 },
        { x: 786, y: 546, width: 1134, height: 534 },
      ],
    },
  },
  {
    label: "layoutSideColumns",
    geometry: {
      canvas: referenceCanvas,
      rectangles: [
        { x: 0, y: 0, width: 438, height: 1080 },
        { x: 442, y: 0, width: 511, height: 468 },
        { x: 957, y: 0, width: 514, height: 468 },
        { x: 442, y: 472, width: 1029, height: 608 },
        { x: 1475, y: 0, width: 445, height: 1080 },
      ],
    },
  },
] as const satisfies readonly { label: string; geometry: LayoutGeometry }[];

/** Масштабирует края по двум осям. Совпадающие края остаются общими. */
export function layoutFrames(geometry: LayoutGeometry, size: Size): Frame[] | undefined {
  const { canvas, rectangles } = geometry;
  if (!rectangles.length) return;
  const edgeX = (x: number) => (x === canvas.width ? size.width : x * (size.width / canvas.width));
  const edgeY = (y: number) => (y === canvas.height ? size.height : y * (size.height / canvas.height));
  const rects = rectangles.map((rect) => {
    if (canvas.width === size.width && canvas.height === size.height) return { ...rect };
    const x = edgeX(rect.x);
    const y = edgeY(rect.y);
    return {
      x,
      y,
      width: edgeX(rect.x + rect.width) - x,
      height: edgeY(rect.y + rect.height) - y,
    };
  });
  if (
    rects.some((rect) => {
      const { width, height } = roundPixelBounds(rect);
      return width < 1 || height < 1;
    })
  )
    return;
  return rects.map((rect) => ({ id: newId(), rect, content: null }));
}
