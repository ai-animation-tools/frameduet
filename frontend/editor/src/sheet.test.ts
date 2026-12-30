import { describe, expect, it } from "vitest";
import { decodeDocument, documentFormatVersion, type Composition, type ProjectDocument } from "./document.js";
import { canvasToScreen, screenToCanvas } from "./geometry.js";
import { DocumentEditor } from "./history.js";
import { fitViewport, zoomViewport } from "./raster.js";
import {
  changeSheet,
  hitFrame,
  newSheet,
  placeMaterial,
  resizeSheet,
  sizeForRatio,
  splitFrame,
} from "./sheet.js";

const original = { id: "image", name: "Image", path: "image.png", width: 200, height: 100 };
const source = { kind: "original", id: original.id } as const;
const whole = { id: "whole", rect: { x: 0, y: 0, width: 1600, height: 900 }, content: null };
const corner = { id: "corner", rect: { x: 123, y: 42, width: 100, height: 50 }, content: null };
const sheet: Composition = {
  id: "sheet",
  name: "Sheet",
  canvas: { width: 1600, height: 900, background: null },
  frames: [whole, corner],
};
const document: ProjectDocument = {
  formatVersion: documentFormatVersion,
  originals: [original],
  fragments: [],
  compositions: [sheet],
  collections: [],
};

describe("первый лист", () => {
  it("вписывает прежнее полотно с единым масштабом и возвращает точные координаты через историю", () => {
    const editor = new DocumentEditor(document);
    const portrait = sizeForRatio(sheet.canvas, [9, 16]);
    expect(portrait).toEqual({ width: 900, height: 1600 });
    expect(editor.apply(changeSheet(sheet.id, (current) => resizeSheet(current, portrait)))).toBe(true);
    const resized = editor.document.compositions[0]!;
    expect(resized.frames[0]?.rect).toEqual({ x: 0, y: 546.875, width: 900, height: 506.25 });
    expect(resized.canvas.height - 546.875 - 506.25).toBe(546.875);
    expect(resized.frames[1]?.rect).toEqual({ x: 69.1875, y: 570.5, width: 56.25, height: 28.125 });
    expect(editor.undo()).toBe(true);
    expect(editor.document).toBe(document);
    expect(editor.redo()).toBe(true);
    expect(editor.document.compositions[0]).toBe(resized);
    expect(editor.apply(changeSheet(sheet.id, (current) => resizeSheet(current, portrait)))).toBe(false);
  });

  it("использует выбранную пустую рамку, первую свободную рамку и только потом свободное место", () => {
    const filled = placeMaterial(document, source, sheet, { selectedId: corner.id });
    expect(filled.frameId).toBe(corner.id);
    expect(filled.document.compositions[0]?.frames[1]).toEqual({
      ...corner,
      content: { source: { id: original.id, kind: "original" }, fit: "contain", crop: null },
    });
    const final = placeMaterial(filled.document, source, filled.document.compositions[0]!);
    expect(final.frameId).toBe(whole.id);
    expect(placeMaterial(final.document, source, final.document.compositions[0]!).document).toBe(
      final.document,
    );

    const empty = { ...document, compositions: [] };
    const first = placeMaterial(empty, source, newSheet("First"));
    expect(first.document.compositions[0]?.name).toBe("First");
    expect(first.document.compositions[0]?.frames[0]?.rect).toEqual({
      x: 432,
      y: 266,
      width: 736,
      height: 368,
    });
    const more = placeMaterial(first.document, source, first.document.compositions[0]!);
    const placed = more.document.compositions[0]?.frames[1]?.rect;
    expect(placed!.y + placed!.height).toBeLessThanOrEqual(266);
  });

  it("при нескольких масштабах и панорамировании выбирает верхнюю рамку в одном углу", () => {
    const point = { x: corner.rect.x + 0.25, y: corner.rect.y + 0.25 };
    const initial = fitViewport(sheet.canvas, { width: 500, height: 300 });
    const cursor = canvasToScreen(point, initial);
    const zoomed = zoomViewport(initial, cursor, 2, initial.scale);
    const anchored = canvasToScreen(point, zoomed);
    expect(anchored.x).toBeCloseTo(cursor.x, 10);
    expect(anchored.y).toBeCloseTo(cursor.y, 10);
    const panned = { scale: zoomed.scale, origin: { x: zoomed.origin.x + 30, y: zoomed.origin.y - 22 } };
    for (const view of [initial, zoomed, panned]) {
      expect(hitFrame(sheet, screenToCanvas(canvasToScreen(point, view), view))).toBe(corner);
    }
    expect(hitFrame(sheet, { x: -1, y: 50 })).toBeUndefined();
  });
});

describe("деление рамки", () => {
  const top = { x: 0, y: 0, width: 300, height: 200 };
  const filled = { ...whole, rect: top, content: { source, fit: "contain", crop: null } } as const;
  const layout = { ...sheet, frames: [filled, corner] };

  it("сохраняет вырез и порядок, когда боковые части сохраняют центр фото", () => {
    const result = splitFrame(document, layout, filled, "x", 100, 4);
    if (!("sheet" in result)) throw new Error(result.problem);
    const [left, right, over] = result.sheet.frames;
    expect(left).toMatchObject({
      id: whole.id,
      rect: { ...top, width: 98 },
      content: { fit: "contain", crop: { x: 0, y: 0, width: 98 / 1.5, height: 100 } },
    });
    expect(right?.id).not.toBe(whole.id);
    expect(right?.content).toEqual({
      source,
      fit: "contain",
      crop: { x: 68, y: 0, width: 132, height: 100 },
    });
    expect(over).toBe(corner);
    expect(decodeDocument(JSON.stringify({ ...document, compositions: [result.sheet] }))).toEqual({
      ...document,
      compositions: [result.sheet],
    });
  });

  it("не меняет рамку, когда вырез не помещается или требует сместить изображение", () => {
    expect(splitFrame(document, layout, filled, "y", 100, 4)).toEqual({ problem: "splitNeedsCover" });
    expect(splitFrame(document, layout, filled, "x", 2, 4)).toEqual({ problem: "splitTooSmall" });
    expect(layout.frames[0]).toBe(filled);
  });

  it("сохраняет обе части после записи дробного выреза у границы фрагмента", () => {
    const fragment = {
      id: "detail",
      originalId: original.id,
      name: "Detail",
      rect: { x: 0.21, y: 0.27, width: 23.53, height: 30.39 },
    };
    const frame = {
      ...filled,
      rect: { x: 2.37, y: 1.72, width: 5.2, height: 7.5 },
      content: { source: { id: fragment.id, kind: "fragment" }, fit: "cover", crop: null } as const,
    };
    const current = { ...layout, frames: [frame] };
    const input = { ...document, fragments: [fragment], compositions: [current] };
    const result = splitFrame(input, current, frame, "y", 2.6, 1.6);
    if (!("sheet" in result)) throw new Error(result.problem);
    const updated = { ...input, compositions: [result.sheet] };
    expect(decodeDocument(JSON.stringify(updated))).toEqual(updated);
  });
});
