import { expect, test } from "vitest";
import { autoLayoutFrames } from "./autoLayout.js";
import { emptyDocument, type Reference, type SourceKind } from "./document.js";

const originals = Array.from({ length: 12 }, (_, i) => ({
  id: `source-${i}`,
  name: `Image ${i}.png`,
  path: `originals/source-${i}.png`,
  width: 800 + 40 * i,
  height: 1100 - 20 * i,
}));
const fragment = {
  id: "notice",
  name: "Narrow fragment",
  originalId: originals[11]!.id,
  rect: { x: 25, y: 30, width: 200, height: 800 },
};
const document = { ...emptyDocument(), originals, fragments: [fragment] };
const sources: Reference<SourceKind>[] = [
  { id: fragment.id, kind: "fragment" },
  ...originals.slice(0, 11).map(({ id }) => ({ id, kind: "original" as const })),
];

for (const canvas of [
  { width: 1920, height: 1080 },
  { width: 1080, height: 1920 },
]) {
  test.each([1, 7, 12])(
    `%i выбранных материалов без пересечений на ${canvas.width}×${canvas.height}`,
    (count) => {
      const selected = sources.slice(0, count);
      const frames = autoLayoutFrames(document, selected, canvas)!;
      expect(frames.map(({ content }) => content?.source)).toEqual(selected);
      expect(frames.every(({ content }) => content?.fit === "contain")).toBe(true);
      frames.forEach(({ rect: { x, y, width, height } }, i) => {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(width).toBeGreaterThanOrEqual(1);
        expect(height).toBeGreaterThanOrEqual(1);
        expect(x + width).toBeLessThanOrEqual(canvas.width);
        expect(y + height).toBeLessThanOrEqual(canvas.height);
        for (const { rect: other } of frames.slice(i + 1)) {
          expect(
            x >= other.x + other.width ||
              other.x >= x + width ||
              y >= other.y + other.height ||
              other.y >= y + height,
          ).toBe(true);
        }
      });
      const last = frames.at(-1)!.rect;
      expect(last.x + last.width).toBe(canvas.width);
      expect(last.y + last.height).toBe(canvas.height);
    },
  );
}

test("на ширину ячейки влияет вырез фрагмента, а формат влияет на число рядов", () => {
  const pair: Reference<SourceKind>[] = [sources[0]!, { id: fragment.originalId, kind: "original" }];
  const [detail, original] = autoLayoutFrames(document, pair, { width: 1920, height: 1080 })!;
  expect(detail!.rect.y).toBe(original!.rect.y);
  expect(detail!.rect.width).toBeLessThan(original!.rect.width / 2);
  const rowCount = (canvas: { width: number; height: number }) =>
    new Set(autoLayoutFrames(document, sources, canvas)!.map(({ rect }) => rect.y)).size;
  expect(rowCount({ width: 1080, height: 1920 })).toBeGreaterThan(rowCount({ width: 1920, height: 1080 }));
});

test("маленькое полотно оставляет каждому материалу пиксель или отклоняет весь набор", () => {
  const frames = autoLayoutFrames(document, sources, { width: 4, height: 3 });
  expect(frames).toHaveLength(12);
  expect(frames?.every(({ rect }) => rect.width === 1 && rect.height === 1)).toBe(true);
  expect(autoLayoutFrames(document, sources, { width: 3, height: 3 })).toBeUndefined();
});
