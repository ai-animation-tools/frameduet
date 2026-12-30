import { describe, expect, it } from "vitest";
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
});
