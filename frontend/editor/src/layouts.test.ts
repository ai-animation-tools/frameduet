import { expect, test } from "vitest";
import type { Composition } from "./document.js";
import { hitDivider } from "./division.js";
import { SnapshotHistory } from "./history.js";
import { resizeSheet } from "./sheet.js";
import { builtInLayouts, layoutFrames, sheetLayout } from "./layouts.js";

const edges = [
  [
    [0, 0, 782, 1080],
    [786, 0, 1351, 542],
    [1355, 0, 1920, 542],
    [786, 546, 1920, 1080],
  ],
  [
    [0, 0, 438, 1080],
    [442, 0, 953, 468],
    [957, 0, 1471, 468],
    [442, 472, 1471, 1080],
    [1475, 0, 1920, 1080],
  ],
];

test.each([1, 2])("края контрольных раскладок и общий стык при масштабе %i", (scale) => {
  const canvas = { width: 1920 * scale, height: 1080 * scale };
  builtInLayouts.forEach(({ geometry }, index) => {
    const frames = layoutFrames(geometry, canvas)!;
    const rectangles = frames.map(({ rect }) => rect);
    expect(rectangles.map(({ x, y, width, height }) => [x, y, x + width, y + height])).toEqual(
      edges[index]!.map((rect) => rect.map((edge) => edge * scale)),
    );
    expect(frames.every(({ content }) => content === null)).toBe(true);
    const rightEdge = edges[index]![0]![2]!;
    expect(hitDivider(rectangles, { x: (rightEdge + 2) * scale, y: 200 * scale }, 6)).toMatchObject({
      axis: "x",
      before: [0],
      after: [1, 3],
    });
  });
});

test("смена формата готового листа сохраняет масштаб по обеим осям и исходный шаблон", () => {
  const canvas = { width: 1920, height: 1080, background: null };
  const source = { kind: "original", id: "sample" } as const;
  const sheet = {
    id: "landscape",
    name: "Landscape",
    canvas,
    frames: layoutFrames(builtInLayouts[0].geometry, canvas)!.map((frame) => ({
      ...frame,
      content: { source, fit: "contain", crop: null } as const,
    })),
  };
  const history = new SnapshotHistory<Composition>(sheet);
  const template = sheetLayout(sheet);
  const portrait = { width: 1080, height: 1920 };
  const resized = resizeSheet(sheet, portrait);
  const scale = 1080 / 1920;
  const margin = (portrait.height - canvas.height * scale) / 2;
  const first = resized.frames[0]!;
  expect(first.rect).toEqual({ x: 0, y: margin, width: 782 * scale, height: 1080 * scale });
  expect(portrait.height - first.rect.y - first.rect.height).toBe(margin);
  expect(first.content).toBe(sheet.frames[0]!.content);
  expect(template).toEqual(builtInLayouts[0].geometry);
  const reapplied = layoutFrames(template, portrait)![0]!;
  expect(reapplied.rect).toEqual({ x: 0, y: 0, width: 782 * scale, height: 1920 });
  expect(reapplied.content).toBeNull();
  history.commit(resized);
  expect(history.undo()).toBe(true);
  expect(history.snapshot).toBe(sheet);
});
