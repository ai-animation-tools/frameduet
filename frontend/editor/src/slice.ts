import { useMemo, useState } from "react";
import type { Composition, Frame, Original } from "./document.js";
import { fitFrame, withRect } from "./frameMotion.js";
import type { Rect } from "./geometry.js";
import { SnapshotHistory } from "./history.js";
import { updateFrame } from "./sheet.js";

/** Разметка и её история принадлежат оригиналу в текущем сеансе. */
export function useSlice(original: Original | undefined) {
  const [histories, setHistories] = useState<ReadonlyMap<string, SnapshotHistory<Composition>>>(
    () => new Map(),
  );
  const [selection, setSelection] = useState<{ originalId: string; ids: readonly string[] }>();
  const [draft, setDraft] = useState<{ base: Composition; sheet: Composition }>();
  const [drawOriginal, setDrawOriginal] = useState<string>();
  const initial = useMemo<Composition | undefined>(
    () =>
      original && {
        id: original.id,
        name: original.name,
        canvas: { width: original.width, height: original.height, background: null },
        frames: [],
      },
    [original],
  );
  const history = original && histories.get(original.id);
  const sheet = history?.snapshot ?? initial;
  if (!sheet || !original) return;

  const originalId = original.id;
  const drawing = drawOriginal === originalId;
  const selectedIds = new Set(
    selection?.originalId === originalId
      ? sheet.frames.filter(({ id }) => selection.ids.includes(id)).map(({ id }) => id)
      : [],
  );
  const selected = selectedIds.size === 1 ? sheet.frames.find(({ id }) => selectedIds.has(id)) : undefined;

  function commit(base: Composition, next: Composition) {
    setDraft(undefined);
    if (sheet !== base || base === next) return;
    const stack = history ?? new SnapshotHistory(base);
    if (stack.commit(next)) setHistories((current) => new Map(current).set(originalId, stack));
    if (drawing) {
      setDrawOriginal(undefined);
      setSelection({ originalId, ids: next.frames.slice(-1).map(({ id }) => id) });
    }
  }

  function select(frame: Frame | undefined, extend?: boolean) {
    if (extend && !frame) return;
    const ids = new Set(extend ? selectedIds : []);
    if (frame) {
      if (ids.has(frame.id)) ids.delete(frame.id);
      else ids.add(frame.id);
    }
    setSelection({ originalId, ids: [...ids] });
  }

  return {
    sheet,
    shown: draft?.base === sheet ? draft.sheet : sheet,
    drawing,
    selected,
    selectedIds,
    select,
    commit,
    canUndo: history?.canUndo ?? false,
    canRedo: history?.canRedo ?? false,
    history(direction: "undo" | "redo") {
      setDraft(undefined);
      if (history?.[direction]()) setHistories((current) => new Map(current));
    },
    toggleDraw: () => setDrawOriginal((current) => (current === originalId ? undefined : originalId)),
    cancel() {
      setDraft(undefined);
      setDrawOriginal(undefined);
    },
    preview: (base: Composition, next: Composition) => setDraft({ base, sheet: next }),
    discardPreview: () => setDraft(undefined),
    deleteSelected() {
      if (!selectedIds.size || !sheet) return;
      commit(sheet, { ...sheet, frames: sheet.frames.filter(({ id }) => !selectedIds.has(id)) });
    },
    updateRect(rect: Rect) {
      if (selected && sheet) {
        commit(sheet, updateFrame(sheet, selected, withRect(selected, fitFrame(rect, sheet.canvas))));
      }
    },
  };
}

export type SliceMarkup = NonNullable<ReturnType<typeof useSlice>>;
