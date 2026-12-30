import { describe, expect, it } from "vitest";
import {
  canvasToOriginal,
  canvasToScreen,
  originalToCanvas,
  resolveFrameGeometry,
  roundPixelBounds,
  screenToCanvas,
} from "./index.js";
import { move, type Layout } from "./geometry.js";

const layout: Layout = {
  frame: { x: 40, y: 30, width: 80, height: 80 },
  crop: { x: 20, y: 10, width: 80, height: 80 },
};

describe("геометрия редактора", () => {
  it("сдвигает рамку на 10 пикселей полотна и отдельно меняет область оригинала", () => {
    const moved = move(layout, "frame", 10, 0, { width: 320, height: 220 });
    expect(moved).toEqual({
      frame: { x: 50, y: 30, width: 80, height: 80 },
      crop: { x: 20, y: 10, width: 80, height: 80 },
    });
    expect(move(moved, "crop", 10, 0, { width: 300, height: 200 })).toEqual({
      frame: { x: 50, y: 30, width: 80, height: 80 },
      crop: { x: 30, y: 10, width: 80, height: 80 },
    });
  });

  it("оставляет всю рамку в пределах полотна, а вырез — оригинала", () => {
    const moved = move(layout, "frame", 500, -500, { width: 320, height: 220 });
    expect(moved.frame).toEqual({ x: 240, y: 0, width: 80, height: 80 });
    expect(move(moved, "crop", -500, 500, { width: 300, height: 200 }).crop).toEqual({
      x: 0,
      y: 120,
      width: 80,
      height: 80,
    });
  });

  it("переводит отступ внутри фрагмента в координаты оригинала до кадрирования", () => {
    const fragment = { x: 100, y: 0, width: 100, height: 100 };
    const frame = { x: 0, y: 0, width: 100, height: 100 };
    const geometry = resolveFrameGeometry(frame, fragment, "contain");
    const view = { origin: { x: -18, y: 47 }, scale: 2.5 };
    const offset = screenToCanvas({ x: 7, y: 97 }, view);
    expect(offset).toEqual({ x: 10, y: 20 });
    expect(canvasToOriginal(offset, geometry)).toEqual({ x: 110, y: 20 });
  });

  it("сохраняет абсолютные координаты выреза при двух положениях полотна на экране", () => {
    const region = { x: 100, y: 0, width: 100, height: 100 };
    const crop = { x: 110, y: 20, width: 80, height: 60 };
    const geometry = resolveFrameGeometry(region, crop, "contain");
    expect(geometry.canvas).toEqual({ x: 100, y: 12.5, width: 100, height: 75 });
    expect(geometry.original).toEqual(crop);

    const original = { x: 130, y: 40 };
    const canvas = originalToCanvas(original, geometry);
    expect(canvas).toEqual({ x: 125, y: 37.5 });
    const views = [
      { origin: { x: 0, y: 0 }, scale: 1 },
      { origin: { x: -18, y: 47 }, scale: 2.5 },
    ];
    for (const view of views) {
      const screen = canvasToScreen(canvas, view);
      expect(canvasToOriginal(screenToCanvas(screen, view), geometry)).toEqual(original);
    }
  });

  it("заполняет рамку равномерным масштабом и ограничивает вырез исходной областью", () => {
    const frame = { x: 0, y: 0, width: 120, height: 120 };
    const source = { x: 110, y: 20, width: 80, height: 60 };
    const geometry = resolveFrameGeometry(frame, source, "cover");
    expect(geometry).toEqual({
      canvas: frame,
      original: { x: 120, y: 20, width: 60, height: 60 },
      scale: 2,
    });
    expect(canvasToOriginal({ x: 0, y: 0 }, geometry)).toEqual({ x: 120, y: 20 });
    expect(canvasToOriginal({ x: 120, y: 120 }, geometry)).toEqual({ x: 180, y: 80 });
  });

  it("сохраняет полную ширину источника при дробном масштабе заполнения", () => {
    const frame = { x: 0, y: 0, width: 114, height: 90 };
    const source = { x: 0, y: 0, width: 100, height: 100 };
    const { original } = resolveFrameGeometry(frame, source, "cover");
    expect(original.x).toBe(0);
    expect(original.width).toBe(100);
    expect(original.height).toBeCloseTo(90 / 1.14);
  });

  it("округляет общие границы сетки 301×201 без зазоров и перекрытий", () => {
    const column = 301 / 3;
    const row = 201 / 2;
    const cells = [0, 1].flatMap((y) =>
      [0, 1, 2].map((x) => roundPixelBounds({ x: x * column, y: y * row, width: column, height: row })),
    );
    expect(cells).toEqual([
      { x: 0, y: 0, width: 100, height: 101 },
      { x: 100, y: 0, width: 101, height: 101 },
      { x: 201, y: 0, width: 100, height: 101 },
      { x: 0, y: 101, width: 100, height: 100 },
      { x: 100, y: 101, width: 101, height: 100 },
      { x: 201, y: 101, width: 100, height: 100 },
    ]);
    expect(cells.reduce((area, cell) => area + cell.width * cell.height, 0)).toEqual(60_501);
  });
});
