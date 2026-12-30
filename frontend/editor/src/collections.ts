import type {
  Collection,
  Composition,
  Fragment,
  MemberKind,
  Original,
  ProjectDocument,
  Reference,
  SourceKind,
} from "./document.js";
import type { DocumentChange } from "./history.js";

type Member = Reference<MemberKind>;
type Material = { kind: "original"; item: Original } | { kind: "fragment"; item: Fragment };

export interface CollectionBranch {
  collection: Collection;
  children: readonly CollectionBranch[];
}

export function collectionTree(collections: readonly Collection[]): readonly CollectionBranch[] {
  const siblings = new Map<string | null, Collection[]>();
  for (const collection of collections) {
    const group = siblings.get(collection.parentId);
    if (group) group.push(collection);
    else siblings.set(collection.parentId, [collection]);
  }
  function branches(parentId: string | null): CollectionBranch[] {
    return (siblings.get(parentId) ?? []).map((collection) => ({
      collection,
      children: branches(collection.id),
    }));
  }
  return branches(null);
}

export function collectionChoices(
  tree: readonly CollectionBranch[],
  excludedId?: string,
): { id: string; label: string }[] {
  const choices: { id: string; label: string }[] = [];
  function visit(branches: readonly CollectionBranch[], parentPath: readonly string[]) {
    for (const { collection, children } of branches) {
      if (collection.id === excludedId) continue;
      const path = [...parentPath, collection.name];
      choices.push({ id: collection.id, label: path.join(" / ") });
      visit(children, path);
    }
  }
  visit(tree, []);
  return choices;
}

function updateCollection(
  document: ProjectDocument,
  id: string,
  update: (collection: Collection) => Collection,
): ProjectDocument {
  const collection = document.collections.find((item) => item.id === id);
  if (!collection) return document;
  const next = update(collection);
  if (next === collection) return document;
  return {
    ...document,
    collections: document.collections.map((item) => (item === collection ? next : item)),
  };
}

export function saveCollection(id: string, name: string, parentId: string | null): DocumentChange {
  return (document) => {
    const collections = document.collections;
    if (
      parentId !== null &&
      !collectionChoices(collectionTree(collections), id).some((choice) => choice.id === parentId)
    ) {
      return document;
    }
    const previous = collections.find((item) => item.id === id);
    if (previous?.parentId === parentId) {
      return updateCollection(document, id, (item) => (item.name === name ? item : { ...item, name }));
    }
    // При смене родителя коллекция становится последней среди новых соседей.
    return {
      ...document,
      collections: [
        ...collections.filter((item) => item !== previous),
        { id, name, parentId, members: previous?.members ?? [] },
      ],
    };
  };
}

export function deleteCollection(id: string): DocumentChange {
  return (document) => {
    const target = document.collections.find((item) => item.id === id);
    if (!target) return document;
    const promoted = document.collections
      .filter((item) => item.parentId === id)
      .map((item) => ({ ...item, parentId: target.parentId }));
    return {
      ...document,
      collections: document.collections.flatMap((item) => {
        if (item === target) return promoted;
        if (item.parentId === id) return [];
        return [item];
      }),
    };
  };
}

export function sameMember(left: Member, right: Member): boolean {
  return left.kind === right.kind && left.id === right.id;
}

export function setMembership(member: Member, collectionIds: readonly string[]): DocumentChange {
  return (document) => {
    const ids = new Set(collectionIds);
    let changed = false;
    const collections = document.collections.map((collection) => {
      const included = collection.members.some((item) => sameMember(item, member));
      const include = ids.has(collection.id);
      if (included === include) return collection;
      changed = true;
      const members = include
        ? [...collection.members, member]
        : collection.members.filter((item) => !sameMember(item, member));
      return { ...collection, members };
    });
    return changed ? { ...document, collections } : document;
  };
}

/** Для удаления важны все листы и фрагменты проекта, включая скрытые фильтром. */
export function materialUsage(document: ProjectDocument, material: Reference<SourceKind>) {
  const sheet = document.compositions.find(({ frames }) =>
    frames.some(({ content }) => content && sameMember(content.source, material)),
  );
  if (sheet) return { kind: "sheet", name: sheet.name } as const;
  if (material.kind === "original") {
    const fragment = document.fragments.find(({ originalId }) => originalId === material.id);
    if (fragment) return { kind: "fragment", name: fragment.name } as const;
  }
}

/** Убирает материал вместе со связями в подборках одной командой истории. */
export function deleteMaterial(material: Reference<SourceKind>): DocumentChange {
  return (document) => {
    if (materialUsage(document, material)) return document;
    const key = material.kind === "original" ? "originals" : "fragments";
    const remaining = document[key].filter(({ id }) => id !== material.id);
    if (remaining.length === document[key].length) return document;
    return { ...setMembership(material, [])(document), [key]: remaining };
  };
}

export function membersInSection(collection: Collection, kind: MemberKind): readonly Member[] {
  return collection.members.filter((member) => (member.kind === "composition") === (kind === "composition"));
}

export function moveMember(collectionId: string, member: Member, step: -1 | 1): DocumentChange {
  return (document) =>
    updateCollection(document, collectionId, (collection) => {
      const section = membersInSection(collection, member.kind);
      const index = section.findIndex((item) => sameMember(item, member));
      const current = section[index];
      const neighbor = section[index + step];
      if (!current || !neighbor) return collection;
      // Переставляем видимых соседей, оставляя позиции участников другого раздела.
      const members = collection.members.map((item) => {
        if (item === current) return neighbor;
        if (item === neighbor) return current;
        return item;
      });
      return { ...collection, members };
    });
}

export function libraryContents(
  document: ProjectDocument,
  collection?: Collection,
): { materials: Material[]; compositions: readonly Composition[] } {
  if (!collection) {
    return {
      compositions: document.compositions,
      materials: [
        ...document.originals.map((item) => ({ kind: "original" as const, item })),
        ...document.fragments.map((item) => ({ kind: "fragment" as const, item })),
      ],
    };
  }

  const originals = new Map(document.originals.map((item) => [item.id, item]));
  const fragments = new Map(document.fragments.map((item) => [item.id, item]));
  const sheets = new Map(document.compositions.map((item) => [item.id, item]));
  const materials: Material[] = [];
  const compositions: Composition[] = [];
  for (const { id, kind } of collection.members) {
    if (kind === "composition") {
      const item = sheets.get(id);
      if (item) compositions.push(item);
    } else if (kind === "fragment") {
      const item = fragments.get(id);
      if (item) materials.push({ kind, item });
    } else {
      const item = originals.get(id);
      if (item) materials.push({ kind, item });
    }
  }
  return { materials, compositions };
}
