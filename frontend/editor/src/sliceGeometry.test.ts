import { expect, test } from "vitest";
import type { Composition } from "./document.js";
import { roundPixelBounds } from "./geometry.js";
import { gridRegions } from "./sliceGeometry.js";

function original(width: number, height: number): Composition {
  return { id: "original", name: "Original", canvas: { width, height, background: null }, frames: [] };
}

test("сетка исключает внешние поля и внутренние полосы в порядке строк", () => {
  const regions = gridRegions(original(328, 218), undefined, 3, 2, 4, 10)!;
  expect(regions.frames.map(({ rect }) => roundPixelBounds(rect))).toEqual(
    [4, 114].flatMap((y) => [4, 114, 224].map((x) => ({ x, y, width: 100, height: 100 }))),
  );
});

test("дробные границы после округления покрывают каждый пиксель целиком ровно один раз", () => {
  const width = 301;
  const height = 201;
  const regions = gridRegions(original(width, height), undefined, 3, 2, 0, 0)!;
  const coverage = new Uint8Array(width * height);
  let area = 0;
  for (const { rect } of regions.frames) {
    const crop = roundPixelBounds(rect);
    area += crop.width * crop.height;
    for (let y = crop.y; y < crop.y + crop.height; y += 1) {
      for (let x = crop.x; x < crop.x + crop.width; x += 1) {
        expect(x >= 0 && x < width && y >= 0 && y < height).toBe(true);
        coverage[y * width + x]! += 1;
      }
    }
  }
  expect(area).toBe(60_501);
  expect(coverage.every((count) => count === 1)).toBe(true);
});

test("сетка заменяет выбранную область, сохраняя остальные и порядок", () => {
  const base = gridRegions(original(328, 218), undefined, 3, 2, 4, 10)!;
  const target = base.frames[1]!;
  const next = gridRegions(base, target, 2, 2, 2, 4)!;
  expect(next.frames.slice(5)).toEqual(base.frames.slice(2));
  expect(next.frames[0]).toBe(base.frames[0]);
  expect(next.frames[1]?.id).toBe(target.id);
  expect(next.frames.slice(1, 5).map(({ rect }) => rect)).toEqual(
    [6, 56].flatMap((y) => [116, 166].map((x) => ({ x, y, width: 46, height: 46 }))),
  );
  expect(gridRegions(base, target, 10, 2, 2, 12)).toBeUndefined();
});
