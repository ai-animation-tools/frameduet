import { expect, it } from "vitest";
import { changeCrop } from "./crop.js";
import {
  decodeDocument,
  documentFormatVersion,
  encodeDocument,
  type FrameContent,
  type ProjectDocument,
} from "./document.js";

it("сохраняет вырез у дробной границы фрагмента в формате проекта", () => {
  const source = { x: 175 / 3, y: 175 / 11, width: 175 / 17, height: 175 / 19 };
  const rect = { x: 100, y: 50, width: 25, height: 35 };
  const initial: FrameContent = { source: { id: "detail", kind: "fragment" }, fit: "cover", crop: null };
  const content = changeCrop(rect, source, initial, {
    zoom: 3,
    pivot: { x: 110, y: 70 },
    target: { x: -10000, y: -10000 },
  });
  const doc: ProjectDocument = {
    formatVersion: documentFormatVersion,
    originals: [{ id: "image", name: "Synthetic", path: "source.png", width: 100, height: 100 }],
    fragments: [{ id: "detail", name: "Detail", originalId: "image", rect: source }],
    compositions: [
      {
        id: "first",
        name: "First",
        canvas: { width: 300, height: 200, background: null },
        frames: [{ id: "frame", rect, content }],
      },
    ],
    collections: [],
  };
  expect(content.crop?.x).toBeCloseTo(source.x + source.width - (content.crop?.width ?? 0), 10);
  expect(content.crop?.y).toBeCloseTo(source.y + source.height - (content.crop?.height ?? 0), 10);
  expect(decodeDocument(encodeDocument(doc))).toEqual(doc);
});
