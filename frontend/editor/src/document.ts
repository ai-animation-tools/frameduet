import type { Fit, Rect } from "./geometry.js";

export const documentFormatVersion = 1;

/** Создаёт новый документ версии 1 без листов и материалов. */
export function emptyDocument(): ProjectDocument {
  return {
    formatVersion: documentFormatVersion,
    originals: [],
    fragments: [],
    compositions: [],
    collections: [],
  };
}

export interface Original {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

export interface Fragment {
  readonly id: string;
  readonly name: string;
  readonly originalId: string;
  readonly rect: Readonly<Rect>;
}

export type SourceKind = "original" | "fragment";
export type MemberKind = SourceKind | "composition";

export interface Reference<Kind extends MemberKind> {
  readonly kind: Kind;
  readonly id: string;
}

export interface FrameContent {
  readonly source: Reference<SourceKind>;
  readonly fit: Fit;
  readonly crop: Readonly<Rect> | null;
}

export interface Frame {
  readonly id: string;
  readonly rect: Readonly<Rect>;
  readonly content: FrameContent | null;
}

export interface Composition {
  readonly id: string;
  readonly name: string;
  readonly canvas: {
    readonly width: number;
    readonly height: number;
    readonly background: string | null;
  };
  readonly frames: readonly Frame[];
  readonly acceptedRepeats?: readonly string[];
}

export interface Collection {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly members: readonly Reference<MemberKind>[];
}

/** Данные одного переносимого проекта в формате версии 1. */
export interface ProjectDocument {
  readonly formatVersion: typeof documentFormatVersion;
  readonly originals: readonly Original[];
  readonly fragments: readonly Fragment[];
  readonly compositions: readonly Composition[];
  readonly collections: readonly Collection[];
}

export type DocumentErrorCode =
  "invalid-document" | "unsupported-version" | "invalid-path" | "missing-reference" | "collection-cycle";

export class DocumentError extends Error {
  constructor(
    readonly code: DocumentErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "DocumentError";
  }
}

/** Читает и проверяет JSON документа в памяти. */
export function decodeDocument(text: string): ProjectDocument {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new DocumentError("invalid-document", "Некорректный JSON проекта", { cause });
  }
  return parseDocument(value);
}

/** Проверяет снимок и возвращает JSON документа для файлового слоя. */
export function encodeDocument(document: ProjectDocument): string {
  return JSON.stringify(parseDocument(document));
}

function parseDocument(value: unknown): ProjectDocument {
  const root = asObject(value, "document");
  const version = asNumber(root.formatVersion, "formatVersion");
  if (!Number.isSafeInteger(version)) invalid("formatVersion");
  if (version !== documentFormatVersion) {
    throw new DocumentError("unsupported-version", `Версия документа ${version}`);
  }
  const doc = object(value, "document", [
    "formatVersion",
    "originals",
    "fragments",
    "compositions",
    "collections",
  ]);
  const document: ProjectDocument = {
    formatVersion: version,
    originals: array(doc.originals, "originals", parseOriginal),
    fragments: array(doc.fragments, "fragments", parseFragment),
    compositions: array(doc.compositions, "compositions", parseComposition),
    collections: array(doc.collections, "collections", parseCollection),
  };
  validateReferences(document);
  return document;
}

function parseOriginal(value: unknown, path: string): Original {
  const item = object(value, path, ["id", "name", "path", "width", "height"]);
  const file = asString(item.path, `${path}.path`);
  if (
    file.includes("\\") ||
    file.includes(":") ||
    file.includes("\0") ||
    file.split("/").some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new DocumentError("invalid-path", `Путь оригинала ${file}`);
  }
  return {
    id: asId(item.id, `${path}.id`),
    name: asString(item.name, `${path}.name`),
    path: file,
    ...parseSize(item, path),
  };
}

function parseFragment(value: unknown, path: string): Fragment {
  const item = object(value, path, ["id", "name", "originalId", "rect"]);
  return {
    id: asId(item.id, `${path}.id`),
    name: asString(item.name, `${path}.name`),
    originalId: asId(item.originalId, `${path}.originalId`),
    rect: parseRect(item.rect, `${path}.rect`),
  };
}

function parseComposition(value: unknown, path: string): Composition {
  const item = object(value, path, ["id", "name", "canvas", "frames"], ["acceptedRepeats"]);
  const canvas = object(item.canvas, `${path}.canvas`, ["width", "height", "background"]);
  const background =
    canvas.background === null ? null : asString(canvas.background, `${path}.canvas.background`);
  if (background !== null && (background.length !== 7 || !/^#[0-9a-f]{6}$/i.test(background))) {
    invalid(`${path}.canvas.background`);
  }
  const acceptedRepeats = Object.hasOwn(item, "acceptedRepeats")
    ? array(item.acceptedRepeats, `${path}.acceptedRepeats`, asId)
    : [];
  if (new Set(acceptedRepeats).size !== acceptedRepeats.length) invalid(`${path}.acceptedRepeats`);
  return {
    id: asId(item.id, `${path}.id`),
    name: asString(item.name, `${path}.name`),
    canvas: { ...parseSize(canvas, `${path}.canvas`), background },
    frames: array(item.frames, `${path}.frames`, parseFrame),
    ...(acceptedRepeats.length > 0 && { acceptedRepeats }),
  };
}

function parseFrame(value: unknown, path: string): Frame {
  const item = object(value, path, ["id", "rect", "content"]);
  return {
    id: asId(item.id, `${path}.id`),
    rect: parseRect(item.rect, `${path}.rect`),
    content: item.content === null ? null : parseContent(item.content, `${path}.content`),
  };
}

function parseContent(value: unknown, path: string): FrameContent {
  const item = object(value, path, ["source", "fit", "crop"]);
  const source = object(item.source, `${path}.source`, ["kind", "id"]);
  if (source.kind !== "original" && source.kind !== "fragment") invalid(`${path}.source.kind`);
  if (item.fit !== "contain" && item.fit !== "cover") invalid(`${path}.fit`);
  return {
    source: { kind: source.kind, id: asId(source.id, `${path}.source.id`) },
    fit: item.fit,
    crop: item.crop === null ? null : parseRect(item.crop, `${path}.crop`),
  };
}

function parseCollection(value: unknown, path: string): Collection {
  const item = object(value, path, ["id", "name", "parentId", "members"]);
  return {
    id: asId(item.id, `${path}.id`),
    name: asString(item.name, `${path}.name`),
    parentId: item.parentId === null ? null : asId(item.parentId, `${path}.parentId`),
    members: array(item.members, `${path}.members`, parseMember),
  };
}

function parseMember(value: unknown, path: string): Reference<MemberKind> {
  const member = object(value, path, ["kind", "id"]);
  if (member.kind !== "original" && member.kind !== "fragment" && member.kind !== "composition") {
    invalid(`${path}.kind`);
  }
  return { kind: member.kind, id: asId(member.id, `${path}.id`) };
}

function parseRect(value: unknown, path: string): Rect {
  const rect = object(value, path, ["x", "y", "width", "height"]);
  const width = asNumber(rect.width, `${path}.width`);
  const height = asNumber(rect.height, `${path}.height`);
  if (width <= 0 || height <= 0) invalid(path);
  return { x: asNumber(rect.x, `${path}.x`), y: asNumber(rect.y, `${path}.y`), width, height };
}

function parseSize(value: Record<string, unknown>, path: string) {
  const width = asNumber(value.width, `${path}.width`);
  const height = asNumber(value.height, `${path}.height`);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0)
    invalid(path);
  return { width, height };
}

function asObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) invalid(path);
  return value as Record<string, unknown>;
}

function object(value: unknown, path: string, fields: readonly string[], optional: readonly string[] = []) {
  const item = asObject(value, path);
  if (
    fields.some((field) => !Object.hasOwn(item, field)) ||
    Object.keys(item).some((field) => !fields.includes(field) && !optional.includes(field))
  ) {
    invalid(path);
  }
  return item;
}

function array<T>(value: unknown, path: string, parse: (item: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) invalid(path);
  return Array.from(value, (item, index) => parse(item, `${path}[${index}]`));
}

function asString(value: unknown, path: string): string {
  if (typeof value !== "string") invalid(path);
  return value;
}

function asId(value: unknown, path: string): string {
  const id = asString(value, path);
  if (id === "") invalid(path);
  return id;
}

function asNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid(path);
  return value;
}

function invalid(path: string): never {
  throw new DocumentError("invalid-document", `Недопустимое значение ${path}`);
}

function validateReferences(document: ProjectDocument) {
  const originals = indexById(document.originals, "originals");
  const fragments = indexById(document.fragments, "fragments");
  const compositions = indexById(document.compositions, "compositions");
  const collections = indexById(document.collections, "collections");

  for (const fragment of fragments.values()) {
    const original = resolve(originals, fragment.originalId, `фрагмент ${fragment.id}`);
    if (!inside(fragment.rect, originalBounds(original))) invalid(`фрагмент ${fragment.id}`);
  }
  for (const composition of compositions.values()) {
    indexById(composition.frames, `рамки листа ${composition.id}`);
    for (const frame of composition.frames) {
      if (frame.content === null) continue;
      const { source, crop } = frame.content;
      const owner = `рамка ${frame.id} листа ${composition.id}`;
      const bounds =
        source.kind === "original"
          ? originalBounds(resolve(originals, source.id, owner))
          : resolve(fragments, source.id, owner).rect;
      if (crop !== null && !inside(crop, bounds)) invalid(`вырез в ${owner}`);
    }
  }

  const membersByKind = { original: originals, fragment: fragments, composition: compositions };
  for (const collection of collections.values()) {
    const idsByKind = {
      original: new Set<string>(),
      fragment: new Set<string>(),
      composition: new Set<string>(),
    };
    for (const member of collection.members) {
      if (!membersByKind[member.kind].has(member.id)) missing(member.id, `коллекция ${collection.id}`);
      if (idsByKind[member.kind].has(member.id)) invalid(`участники коллекции ${collection.id}`);
      idsByKind[member.kind].add(member.id);
    }
  }

  const checked = new Set<string>();
  for (const collection of collections.values()) {
    const branch = new Set<string>();
    let current = collection;
    while (!checked.has(current.id)) {
      if (branch.has(current.id)) {
        throw new DocumentError("collection-cycle", `Цикл коллекций у ${current.id}`);
      }
      branch.add(current.id);
      if (current.parentId === null) break;
      current = resolve(collections, current.parentId, `коллекция ${current.id}`);
    }
    for (const id of branch) checked.add(id);
  }
}

function indexById<T extends { readonly id: string }>(items: readonly T[], path: string): Map<string, T> {
  const index = new Map<string, T>();
  for (const item of items) {
    if (index.has(item.id)) invalid(`повтор идентификатора ${item.id} в ${path}`);
    index.set(item.id, item);
  }
  return index;
}

function resolve<T>(index: Map<string, T>, id: string, owner: string): T {
  const entry = index.get(id);
  if (entry === undefined) missing(id, owner);
  return entry;
}

function missing(id: string, owner: string): never {
  throw new DocumentError("missing-reference", `Ссылка ${id} из ${owner} недоступна`);
}

function originalBounds({ width, height }: Original): Rect {
  return { x: 0, y: 0, width, height };
}

/** Возвращает ориентированный оригинал и область, доступную рамке. */
export function sourceArea(document: ProjectDocument, source: Reference<SourceKind>) {
  const fragment =
    source.kind === "fragment" ? document.fragments.find(({ id }) => id === source.id) : undefined;
  if (source.kind === "fragment" && !fragment) return;
  const original = document.originals.find(({ id }) => id === (fragment?.originalId ?? source.id));
  if (original) return { original, fragment, rect: fragment?.rect ?? originalBounds(original) };
}

function inside(rect: Readonly<Rect>, bounds: Readonly<Rect>): boolean {
  // Вычитание размеров теряет точность у самого края, например 100 − 99,9 < 0,1.
  return (
    rect.x >= bounds.x &&
    rect.y >= bounds.y &&
    rect.x + rect.width <= bounds.x + bounds.width &&
    rect.y + rect.height <= bounds.y + bounds.height
  );
}
