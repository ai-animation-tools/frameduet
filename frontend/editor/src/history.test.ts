import { describe, expect, it } from "vitest";
import fixture from "../../../docs/examples/synthetic-project.json";
import { decodeDocument, DocumentEditor, type DocumentChange } from "./index.js";

const document = decodeDocument(JSON.stringify(fixture));

function moveFrame(dx: number): DocumentChange {
  return (current) => ({
    ...current,
    compositions: current.compositions.map((sheet) =>
      sheet.id !== "sheet-1"
        ? sheet
        : {
            ...sheet,
            frames: sheet.frames.map((frame) =>
              frame.id !== "frame-1"
                ? frame
                : {
                    ...frame,
                    rect: { ...frame.rect, x: frame.rect.x + dx },
                  },
            ),
          },
    ),
  });
}

describe("история документа", () => {
  it("применяет десятки событий одного жеста одной отменяемой правкой", () => {
    const editor = new DocumentEditor(document);
    const move = moveFrame(30.5);
    for (let step = 1; step <= 30; step++) {
      editor.previewGesture(moveFrame(step + 0.5));
    }
    expect(editor.document).toEqual(move(document));
    expect(editor.committedDocument).toBe(document);
    expect(editor.dirty).toBe(false);

    expect(editor.commitGesture()).toBe(true);
    expect(editor.committedDocument).toEqual(move(document));
    expect(editor.dirty).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(editor.dirty).toBe(false);
    expect(editor.undo()).toBe(false);
    expect(editor.redo()).toBe(true);
    expect(editor.document).toEqual(move(document));
  });

  it("возвращает чистую сохранённую редакцию и теряет повтор после новой правки", () => {
    const editor = new DocumentEditor(document);
    editor.apply(moveFrame(5));
    const saved = editor.committedDocument;
    editor.apply(moveFrame(2));
    editor.markSaved(saved);
    expect(editor.dirty).toBe(true);
    editor.undo();
    expect(editor.committedDocument).toBe(saved);
    expect(editor.dirty).toBe(false);
    editor.apply(moveFrame(3));
    expect(editor.redo()).toBe(false);
    expect(editor.dirty).toBe(true);
  });

  it("не добавляет в историю выделение, панорамирование и отменённый жест", () => {
    const editor = new DocumentEditor(document);
    editor.selection = { compositionId: "sheet-1", frameId: "frame-1" };
    editor.viewport = { origin: { x: 23, y: 54 }, scale: 2 };
    editor.selection = { compositionId: "sheet-1", frameId: "frame-2" };
    editor.previewGesture(moveFrame(2));
    editor.cancelGesture();
    editor.apply((current) => current);
    expect(editor.document).toBe(document);
    expect(editor.dirty).toBe(false);
    expect(editor.undo()).toBe(false);
    expect(editor.commitGesture()).toBe(false);
  });
});
