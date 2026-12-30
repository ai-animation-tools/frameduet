import { describe, expect, it } from "vitest";
import { decodeDocument, emptyDocument, encodeDocument, type Composition, type Frame } from "./document.js";
import { findRepeats, keepRepeatFrame, toggleRepeatAcceptance } from "./duplicates.js";
import { DocumentEditor } from "./history.js";
import { sheetLayers, visibleLayerSource } from "./raster.js";
import { changeSheet } from "./sheet.js";
import { gridRegions } from "./sliceGeometry.js";

const original = { id: "original", name: "marks.png", path: "originals/marks.png", width: 328, height: 218 };
const alias = { ...original, id: "alias", name: "alias.png", path: "originals/alias.png" };
const document = { ...emptyDocument(), originals: [original, alias] };
const identity = new Map([
  [original.id, "same bytes"],
  [alias.id, "same bytes"],
]);

function frame(id: string, cropX: number, width = 100, sourceId = original.id): Frame {
  return {
    id,
    rect: { x: 0, y: 0, width: 100, height: 100 },
    content: {
      source: { kind: "original", id: sourceId },
      fit: "contain",
      crop: { x: cropX, y: 4, width, height: 100 },
    },
  };
}

function composition(frames: readonly Frame[], id = "sheet"): Composition {
  return { id, name: id, canvas: { width: 800, height: 600, background: null }, frames };
}

describe("повторы видимых вырезов", () => {
  it("различает шесть частей сетки, объединяет четыре копии второй части и пропускает пустую рамку", () => {
    const markup: Composition = { ...composition([]), canvas: { ...original, background: null } };
    const grid = gridRegions(markup, undefined, 3, 2, 4, 10)!;
    const fragments = grid.frames.map(({ rect }, index) => ({
      id: `part-${index}`,
      name: `Часть ${index + 1}`,
      rect,
      originalId: original.id,
    }));
    const doc = { ...document, fragments };
    const pieces = fragments.map(({ id }, index): Frame => ({
      id,
      rect: { x: (index % 3) * 112, y: Math.floor(index / 3) * 112, width: 100, height: 100 },
      content: { source: { kind: "fragment", id }, fit: "cover", crop: null },
    }));
    const gridOnly = composition(pieces);
    expect(findRepeats(gridOnly, sheetLayers(doc, gridOnly), identity)).toEqual([]);

    const copies = [
      frame("7", 114),
      frame("8", 114),
      frame("9", 114, 100, alias.id),
      frame("10", 114, 100, alias.id),
    ];
    const sheet = composition([...pieces, ...copies, { ...copies[0]!, id: "empty", content: null }]);
    const layers = sheetLayers(doc, sheet);
    const matches = findRepeats(sheet, layers, identity);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ kind: "exact", crops: [{ bounds: [114e5, 4e5, 214e5, 104e5] }] });
    expect(matches[0]!.crops[0]!.frames.map(({ position }) => position)).toEqual([2, 7, 8, 9, 10]);
    // При неизвестных байтах тот же ID годится. Между разными ID группировки нет.
    expect(
      findRepeats(sheet, layers, new Map()).map((match) =>
        match.crops[0]!.frames.map(({ position }) => position),
      ),
    ).toEqual([
      [2, 7, 8],
      [9, 10],
    ]);
  });

  it("берёт исходный вырез из отрисовки при contain, cover и клипе полотна", () => {
    const content = frame("a", 0).content!;
    const sheet = composition([
      { id: "contain", rect: { x: 10, y: 20, width: 200, height: 100 }, content },
      {
        id: "cover",
        rect: { x: 200, y: 300, width: 180, height: 80 },
        content: { ...content, fit: "cover" },
      },
      { id: "clipped", rect: { x: -40, y: 100, width: 100, height: 100 }, content },
      { id: "outside", rect: { x: 900, y: 20, width: 100, height: 100 }, content },
    ]);
    const visible = sheetLayers(document, sheet).map((layer) => visibleLayerSource(layer, sheet.canvas));
    expect(visible[0]).toEqual({ x: 0, y: 4, width: 100, height: 100 });
    expect(visible[1]!.y).toBeCloseTo(4 + (100 - 80 / 1.8) / 2);
    expect(visible[1]!.height).toBeCloseTo(80 / 1.8);
    expect(visible[2]).toEqual({ x: 40, y: 4, width: 60, height: 100 });
    expect(visible[3]).toBeUndefined();
  });

  it("считает 90% при дробном начале, пропускает 89% и исключает похожую пару из удаления", () => {
    const large = frame("large", 0.1);
    const near = frame("near", 0.1, 90);
    const distant = frame("distant", 0.1, 89);
    const match = (frames: Frame[]) => {
      const current = composition(frames);
      return findRepeats(current, sheetLayers(document, current), identity);
    };
    expect(match([large, distant])).toEqual([]);
    const pair = match([large, near])[0]!;
    expect(pair).toMatchObject({ kind: "similar", overlap: 0.9 });
    const sheet = composition([large, near]);
    expect(keepRepeatFrame(sheet, pair, large)).toBe(sheet);
    expect(match([large, frame("different", 0.100004)])).toHaveLength(1);
    expect(match([large, frame("different", 0.100004)])[0]!.kind).toBe("exact");
    expect(match([large, frame("different", 0.100006)])[0]!.kind).toBe("similar");
  });

  it("восстанавливает отметку после чтения только для того же состава и вырезов", () => {
    const frames = [frame("a", 4), frame("b", 4), frame("c", 4, 90)];
    const sheet = composition(frames);
    const repeats = (current: Composition) => findRepeats(current, sheetLayers(document, current), identity);
    const [exact, near] = repeats(sheet);
    const accepted = toggleRepeatAcceptance(toggleRepeatAcceptance(sheet, exact!), near!);
    const saved = decodeDocument(encodeDocument({ ...document, compositions: [accepted] })).compositions[0]!;
    expect(repeats(saved).map(({ accepted }) => accepted)).toEqual([true, true]);
    expect(
      repeats({ ...saved, frames: [...saved.frames].reverse() }).map(({ accepted }) => accepted),
    ).toEqual([true, true]);
    expect(repeats({ ...saved, id: "new" }).every(({ accepted }) => !accepted)).toBe(true);
    expect(
      repeats({ ...saved, frames: [...saved.frames, frame("d", 4)] }).every(({ accepted }) => !accepted),
    ).toBe(true);
    expect(
      repeats({ ...saved, frames: [...frames.slice(0, 2), frame("c", 4, 91)] }).map(
        ({ accepted }) => accepted,
      ),
    ).toEqual([true, false]);
    const restored = toggleRepeatAcceptance(saved, repeats(saved)[0]!);
    expect(repeats(restored).map(({ accepted }) => accepted)).toEqual([false, true]);
    expect(toggleRepeatAcceptance(restored, repeats(restored)[1]!).acceptedRepeats).toBeUndefined();
  });

  it("для каждого выбора сохраняет положение и порядок, затрагивает один лист и отменяется одним действием", () => {
    const copies = Array.from({ length: 5 }, (_, i) => ({
      ...frame(`copy-${i}`, 114),
      rect: { x: i * 70, y: i * 45, width: 100, height: 100 },
    }));
    const otherA = frame("other-a", 4);
    const otherB = frame("other-b", 4);
    const otherSheet = composition([frame("other-sheet-a", 114)], "other-sheet");
    const sheet = composition([copies[0]!, otherA, ...copies.slice(1, 3), otherB, ...copies.slice(3)]);
    const doc = { ...document, compositions: [sheet, otherSheet] };
    const group = findRepeats(sheet, sheetLayers(doc, sheet), identity)[0]!;
    expect(group.crops[0]!.frames).toHaveLength(5);
    for (const chosen of copies) {
      const editor = new DocumentEditor(doc);
      const next = keepRepeatFrame(sheet, group, chosen);
      expect(next.frames).toEqual(
        sheet.frames.filter((item) => item === chosen || item === otherA || item === otherB),
      );
      expect(next.frames.find((item) => item.id === chosen.id)).toBe(chosen);
      editor.apply(changeSheet(sheet.id, () => next));
      expect(editor.committedDocument.compositions).toEqual([next, otherSheet]);
      expect(editor.committedDocument.originals).toBe(doc.originals);
      expect(editor.undo()).toBe(true);
      expect(editor.committedDocument).toBe(doc);
      expect(editor.canUndo).toBe(false);
    }
  });
});
