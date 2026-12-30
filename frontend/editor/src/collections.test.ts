import { expect, test } from "vitest";
import {
  collectionChoices,
  collectionTree,
  deleteCollection,
  deleteMaterial,
  materialUsage,
  libraryContents,
  moveMember,
  saveCollection,
  setMembership,
} from "./collections.js";
import {
  decodeDocument,
  emptyDocument,
  encodeDocument,
  type Collection,
  type ProjectDocument,
} from "./document.js";
import { DocumentEditor } from "./history.js";

const photo = { id: "image", name: "Image", path: "originals/image.png", width: 300, height: 200 };
const photoRef = { kind: "original", id: photo.id } as const;
const fragment = {
  id: photo.id,
  name: "Detail",
  originalId: photo.id,
  rect: { x: 10, y: 20, width: 40, height: 50 },
};
const sheet = {
  id: photo.id,
  name: "Sheet",
  canvas: { width: 300, height: 200, background: null },
  frames: [],
};
const fragmentRef = { kind: "fragment", id: fragment.id } as const;
const sheetRef = { kind: "composition", id: sheet.id } as const;

function project(): ProjectDocument {
  const parent: Collection = { id: "parent", name: "Parent", parentId: null, members: [photoRef] };
  return {
    ...emptyDocument(),
    originals: [photo],
    fragments: [fragment],
    compositions: [sheet],
    collections: [
      parent,
      { id: "first", name: "First", parentId: parent.id, members: [] },
      { id: "second", name: "Second", parentId: parent.id, members: [] },
      { id: "deep", name: "Deep", parentId: "first", members: [] },
    ],
  };
}

test("сохраняет связи и порядок при переименовании, запрещает перенос в потомка", () => {
  const before = project();
  const renamed = saveCollection("parent", "Renamed", null)(before);
  expect(renamed.collections[0]).toEqual({ ...before.collections[0], name: "Renamed" });
  expect(renamed.collections.slice(1)).toEqual(before.collections.slice(1));
  expect(collectionChoices(collectionTree(renamed.collections))).toEqual([
    { id: "parent", label: "Renamed" },
    { id: "first", label: "Renamed / First" },
    { id: "deep", label: "Renamed / First / Deep" },
    { id: "second", label: "Renamed / Second" },
  ]);
  expect(collectionChoices(collectionTree(renamed.collections), "first")).toEqual([
    { id: "parent", label: "Renamed" },
    { id: "second", label: "Renamed / Second" },
  ]);
  expect(saveCollection("parent", "Renamed", "deep")(renamed)).toBe(renamed);
  expect(saveCollection("parent", "Renamed", "parent")(renamed)).toBe(renamed);
  expect(saveCollection("parent", "Renamed", null)(renamed)).toBe(renamed);
});

test("хранит отдельные ссылки на объекты разных видов с одинаковым идентификатором", () => {
  const before = project();
  const addFragment = setMembership(fragmentRef, ["first", "second", "parent"]);
  const addSheet = setMembership(sheetRef, ["first", "second", "parent"]);
  const linked = addFragment(addSheet(before));
  expect(addFragment(addSheet(linked))).toBe(linked);

  const ordered = moveMember("parent", fragmentRef, -1)(linked);
  expect(ordered.collections[0]?.members).toEqual([fragmentRef, sheetRef, photoRef]);
  expect(moveMember("parent", fragmentRef, -1)(ordered)).toBe(ordered);
  expect(libraryContents(ordered, ordered.collections[0])).toEqual({
    compositions: [sheet],
    materials: [
      { kind: "fragment", item: fragment },
      { kind: "original", item: photo },
    ],
  });
  const removed = setMembership(fragmentRef, ["second", "parent"])(ordered);
  expect(removed.collections.find(({ id }) => id === "first")?.members).toEqual([sheetRef]);
  expect(removed.collections.find(({ id }) => id === "second")?.members).toEqual([sheetRef, fragmentRef]);
  expect(removed.originals).toBe(before.originals);
  expect(removed.fragments).toBe(before.fragments);
  expect(removed.compositions).toBe(before.compositions);
});

test("удаляет одну коллекцию, поднимает детей на её место, восстанавливает связи и порядок", () => {
  const doc = project();
  const [parent, first, second, deep] = doc.collections as [Collection, Collection, Collection, Collection];
  const root = { id: "root", name: "Root", parentId: null, members: [] };
  const above = { id: "above", name: "Above", parentId: root.id, members: [] };
  const below = { id: "below", name: "Below", parentId: root.id, members: [] };
  const before = {
    ...doc,
    collections: [
      root,
      above,
      { ...first, members: [sheetRef, photoRef] },
      { ...parent, parentId: root.id, members: [fragmentRef, photoRef] },
      below,
      { ...second, members: [fragmentRef] },
      deep,
    ],
  };
  const history = new DocumentEditor(before);
  expect(history.apply(deleteCollection(parent.id))).toBe(true);
  const removed = history.document;
  expect(collectionChoices(collectionTree(removed.collections)).map(({ id }) => id)).toEqual([
    "root",
    "above",
    "first",
    "deep",
    "second",
    "below",
  ]);
  expect(removed.collections.find(({ id }) => id === "first")).toEqual({
    ...first,
    parentId: root.id,
    members: [sheetRef, photoRef],
  });
  expect(removed.collections.find(({ id }) => id === "second")?.members).toEqual([fragmentRef]);
  expect(decodeDocument(encodeDocument(removed))).toEqual(removed);
  expect(libraryContents(removed)).toEqual(libraryContents(before));
  expect(history.undo()).toBe(true);
  expect(history.document).toBe(before);
  expect(history.redo()).toBe(true);
  expect(history.document).toBe(removed);
});

test("перемещает коллекцию вместе с содержимым и потомками одним действием", () => {
  const before = project();
  const history = new DocumentEditor(before);
  expect(history.apply(saveCollection("first", "First", "second"))).toBe(true);
  const moved = history.document;
  expect(collectionChoices(collectionTree(moved.collections)).map(({ label }) => label)).toEqual([
    "Parent",
    "Parent / Second",
    "Parent / Second / First",
    "Parent / Second / First / Deep",
  ]);
  expect(moved.originals).toBe(before.originals);
  expect(decodeDocument(encodeDocument(moved))).toEqual(moved);
  expect(history.undo()).toBe(true);
  expect(history.document).toBe(before);
  expect(history.redo()).toBe(true);
  expect(history.document).toBe(moved);
});

test("удаляет только свободный материал и его связи, отменяет одной правкой", () => {
  const before = setMembership(fragmentRef, ["parent", "second"])(
    setMembership(sheetRef, ["parent"])(project()),
  );
  const editor = new DocumentEditor(before);
  expect(materialUsage(before, photoRef)).toEqual({ kind: "fragment", name: fragment.name });
  expect(editor.apply(deleteMaterial(photoRef))).toBe(false);
  expect(editor.canUndo).toBe(false);
  expect(editor.apply(deleteMaterial(fragmentRef))).toBe(true);
  const after = decodeDocument(encodeDocument(editor.document));
  expect(after.fragments).toEqual([]);
  expect(after.originals).toEqual([photo]);
  expect(after.collections[0]?.members).toEqual([photoRef, sheetRef]);
  expect(after.collections[2]?.members).toEqual([]);
  expect(editor.undo()).toBe(true);
  expect(editor.document).toEqual(before);
  expect(editor.redo()).toBe(true);
  expect(editor.apply(deleteMaterial(photoRef))).toBe(true);
  expect(editor.document.originals).toEqual([]);
  expect(editor.document.collections[0]?.members).toEqual([sheetRef]);
  expect(editor.apply(deleteMaterial(photoRef))).toBe(false);
});

test.each([photoRef, fragmentRef])("запрещает удалить $kind с другого листа", (source) => {
  const frame = {
    id: "frame",
    rect: fragment.rect,
    content: { source, fit: "contain" as const, crop: null },
  };
  const other = { ...sheet, id: "other", name: "Other", frames: [frame] };
  const document = { ...project(), compositions: [sheet, other] };
  expect(materialUsage(document, source)).toEqual({ kind: "sheet", name: other.name });
  expect(deleteMaterial(source)(document)).toBe(document);
  if (source.kind === "original") expect(materialUsage(document, fragmentRef)).toBeUndefined();
});
