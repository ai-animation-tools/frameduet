import { describe, expect, it } from "vitest";
import { hitDivider, moveDivider, splitRect } from "./division.js";
import type { Rect } from "./geometry.js";

const whole = { x: 0, y: 0, width: 300, height: 200 };

function transpose({ x, y, width, height }: Rect): Rect {
  return { x: y, y: x, width: height, height: width };
}

describe("разделитель рамок", () => {
  it.each([0, 4])("двигает длинный стык и оба коротких края с зазором %s", (gap) => {
    const [left, right] = splitRect(whole, "x", 100, gap)!;
    const [top, bottom] = splitRect(right, "y", 100, gap)!;
    const [middle, last] = splitRect(top, "x", 200, gap)!;
    const half = gap / 2;
    expect([left, middle, last, bottom]).toEqual([
      { x: 0, y: 0, width: 100 - half, height: 200 },
      { x: 100 + half, y: 0, width: 100 - gap, height: 100 - half },
      { x: 200 + half, y: 0, width: 100 - half, height: 100 - half },
      { x: 100 + half, y: 100 + half, width: 200 - half, height: 100 - half },
    ]);

    const frames = [left, middle, last, bottom];
    const expected = [
      { ...left, width: 120 - half },
      { ...middle, x: 120 + half, width: 80 - gap },
      last,
      { ...bottom, x: 120 + half, width: 180 - half },
    ];
    for (const [rects, point, axis, updated] of [
      [frames, { x: 100, y: 60 }, "x", expected],
      [frames.map(transpose), { x: 60, y: 100 }, "y", expected.map(transpose)],
    ] as const) {
      const divider = hitDivider(rects, point, 0.1)!;
      expect(divider).toEqual({ axis, before: [0], after: [1, 3], at: 100, from: 0, to: 200 });
      expect(moveDivider(rects, divider, 20).rects).toEqual(updated);
      expect(moveDivider(rects, divider, Infinity).rects[1]).toMatchObject({
        [axis === "x" ? "width" : "height"]: 1,
      });
    }

    if (gap > 0) expect(hitDivider(frames, { x: 100, y: 100 }, 0.1)?.after).toEqual([1, 3]);
  });

  it("оставляет раздельные стыки, пропускает касание угла и перекрытие", () => {
    const topLeft = { x: 0, y: 0, width: 98, height: 50 };
    const topRight = { x: 102, y: 0, width: 198, height: 50 };
    const frames = [topLeft, topRight, { ...topLeft, y: 150 }, { ...topRight, y: 150 }];
    const divider = hitDivider(frames, { x: 100, y: 25 }, 1)!;
    expect(divider).toEqual({ axis: "x", before: [0], after: [1], at: 100, from: 0, to: 50 });
    expect(moveDivider(frames, divider, -10).rects.slice(2)).toEqual(frames.slice(2));
    expect(hitDivider(frames, { x: 100, y: 100 }, 1)).toBeUndefined();
    expect(hitDivider([topLeft, { ...topRight, x: 98, y: 50 }], { x: 98, y: 50 }, 1)).toBeUndefined();
    expect(hitDivider([topLeft, { ...topRight, x: 96 }], { x: 97, y: 25 }, 1)).toBeUndefined();
  });
});
