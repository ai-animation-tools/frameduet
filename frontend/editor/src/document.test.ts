import { describe, expect, it } from "vitest";
import fixture from "../../../docs/examples/synthetic-project.json";
import { decodeDocument, encodeDocument } from "./index.js";

const json = JSON.stringify(fixture);

describe("переносимый документ", () => {
  it("сохраняет весь общий пример после чтения и записи", () => {
    const doc = decodeDocument(json);
    expect(doc).toEqual(fixture);
    const output = encodeDocument(doc);
    expect(JSON.parse(output)).toEqual(fixture);
    expect(decodeDocument(output)).toEqual(doc);
  });

  it("меняет только подписи при переименовании фрагмента и коллекции", () => {
    const doc = decodeDocument(json);
    const edited = {
      ...doc,
      fragments: doc.fragments.map((part) =>
        part.id === "fragment-1" ? { ...part, name: "Переименованный фрагмент" } : part,
      ),
      collections: doc.collections.map((collection) =>
        collection.id === "collection-1" ? { ...collection, name: "Переименованная подборка" } : collection,
      ),
    };
    expect(decodeDocument(encodeDocument(edited))).toEqual(
      JSON.parse(
        json
          .replace("Upper middle", "Переименованный фрагмент")
          .replace("Color studies", "Переименованная подборка"),
      ),
    );
  });

  it.each([
    ['"originalId":"original-1"', '"originalId":"missing"', "missing-reference"],
    ['"formatVersion":1', '"formatVersion":2', "unsupported-version"],
    ['"parentId":null', '"parentId":"collection-2"', "collection-cycle"],
    ["originals/source-1.png", "../source-1.png", "invalid-path"],
    ["originals/source-1.png", "C:/originals/source-1.png", "invalid-path"],
    ['"content":null', '"Content":null', "invalid-document"],
    ['"x":100', '"x":null', "invalid-document"],
    ['"x":110', '"x":90', "invalid-document"],
    ['"originals":[', '"originals":{', "invalid-document"],
  ])("возвращает код ошибки при замене %s на %s", (oldText, newText, code) => {
    const broken = json.replace(oldText, newText);
    expect(broken).not.toBe(json);
    expect(() => decodeDocument(broken)).toThrow(expect.objectContaining({ code }));
  });

  it("разрешает касание границы при дробном кадрировании, но не выход за неё", () => {
    const input = structuredClone(fixture);
    const crop = input.compositions[0]!.frames[0]!.content!.crop!;
    crop.y = 0.1;
    crop.height = 99.9;
    const doc = decodeDocument(JSON.stringify(input));
    expect(JSON.parse(encodeDocument(doc))).toEqual(input);
    crop.height = 99.91;
    expect(() => decodeDocument(JSON.stringify(input))).toThrow(
      expect.objectContaining({ code: "invalid-document" }),
    );
  });

  it("сохраняет дробные координаты без округления в JSON", () => {
    const doc = decodeDocument(json.replace('"x":110', '"x":110.125'));
    expect(encodeDocument(doc)).toContain('"x":110.125');
    expect(decodeDocument(encodeDocument(doc))).toEqual(doc);
  });
});
