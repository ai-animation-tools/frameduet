import { useEffect, useRef, useState, type CSSProperties } from "react";
import { builtInLayouts, sheetLayout, type LayoutGeometry, type NamedLayout } from "./layouts.js";
import type { Composition } from "./document.js";
import type { Message } from "./messages.js";
import type { Translate } from "./SheetControls.js";

/** Оболочка управляет библиотекой, общей для всех её проектов. */
export interface TemplateLibrary {
  items: readonly NamedLayout[];
  add: (name: string, geometry: LayoutGeometry) => Promise<NamedLayout | false>;
  rename: (id: string, name: string) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
}

type Operation = { kind: "add"; sheet: Composition } | { kind: "rename" | "delete"; item: NamedLayout };

const captions = { add: "saveLayout", rename: "renameLayout", delete: "deleteLayout" } as const;

export function TemplateControls({
  active,
  sheet,
  library,
  button,
  t,
  newSheet,
  apply,
}: {
  active: boolean;
  sheet?: Composition;
  library?: TemplateLibrary;
  button: CSSProperties;
  t: Translate;
  newSheet: boolean;
  apply: (geometry: LayoutGeometry, name: string) => boolean;
}) {
  const initial = builtInLayouts[0].label;
  const [selected, setSelected] = useState<string>(initial);
  const [tooSmall, setTooSmall] = useState(false);
  const [operation, setOperation] = useState<Operation>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const userItem = library?.items.find(({ id }) => selected === `user:${id}`);
  const preset = builtInLayouts.find(({ label }) => selected === label) ?? builtInLayouts[0];
  const value = userItem ? `user:${userItem.id}` : preset.label;
  const name = userItem?.name ?? t(preset.label);
  const title: Message = operation ? captions[operation.kind] : "saveLayout";

  useEffect(() => {
    const target = dialog.current;
    if (!active && target?.open) target.close();
    else if (active && operation && !target?.open) target?.showModal();
  }, [active, operation]);

  function open(next: Operation) {
    setFailed(false);
    setOperation(next);
  }

  async function submit(name: string) {
    if (!operation || !library || pending) return;
    setPending(true);
    setFailed(false);
    let changed = false;
    if (operation.kind === "add") {
      const saved = await library.add(name, sheetLayout(operation.sheet));
      if (saved) {
        setSelected(`user:${saved.id}`);
        changed = true;
      }
    } else if (operation.kind === "rename") {
      changed = await library.rename(operation.item.id, name);
    } else {
      changed = await library.remove(operation.item.id);
      if (changed) setSelected(initial);
    }
    setPending(false);
    setFailed(!changed);
    if (changed) {
      setTooSmall(false);
      dialog.current?.close();
    }
  }

  return (
    <section aria-label={t("layouts")} style={{ display: "grid", gap: 6 }}>
      <label style={{ display: "grid", gap: 4 }}>
        {t("layoutTemplate")}
        <select
          style={{ ...button, width: "100%", boxSizing: "border-box", minWidth: 0 }}
          value={value}
          disabled={pending}
          onChange={(event) => {
            setSelected(event.currentTarget.value);
            setTooSmall(false);
          }}
        >
          <optgroup label={t("builtInLayouts")}>
            {builtInLayouts.map(({ label }) => (
              <option key={label} value={label}>
                {t(label)}
              </option>
            ))}
          </optgroup>
          {!!library?.items.length && (
            <optgroup label={t("userLayouts")}>
              {library.items.map(({ id, name }) => (
                <option key={id} value={`user:${id}`}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <button
        type="button"
        style={button}
        disabled={pending}
        onClick={() => setTooSmall(!apply(userItem?.geometry ?? preset.geometry, name))}
      >
        {t(newSheet ? "applyLayoutToNewSheet" : "applyLayout")}
      </button>
      {tooSmall && (
        <p role="status" style={{ margin: 0 }}>
          {t("layoutTooSmall")}
        </p>
      )}
      {library && sheet && sheet.frames.length > 0 && (
        <button type="button" style={button} disabled={pending} onClick={() => open({ kind: "add", sheet })}>
          {t("saveLayout")}
        </button>
      )}
      {library && userItem && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          <button
            type="button"
            style={button}
            disabled={pending}
            onClick={() => open({ kind: "rename", item: userItem })}
          >
            {t("renameLayout")}
          </button>
          <button
            type="button"
            style={button}
            disabled={pending}
            onClick={() => open({ kind: "delete", item: userItem })}
          >
            {t("deleteLayout")}
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label={t(title)}
        onClose={() => setOperation(undefined)}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        style={{ border: button.border, borderRadius: 8, background: button.background, color: button.color }}
      >
        {operation && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
              if (operation.kind === "delete" || name) void submit(name);
            }}
            style={{ display: "grid", gap: 12, maxWidth: 320 }}
          >
            {operation.kind === "delete" ? (
              <p style={{ margin: 0, overflowWrap: "anywhere" }}>
                {t("confirmDeleteLayout")} {operation.item.name}
              </p>
            ) : (
              <label style={{ display: "grid", gap: 4 }}>
                {t("layoutName")}
                <input
                  name="name"
                  type="text"
                  autoFocus
                  required
                  readOnly={pending}
                  defaultValue={operation.kind === "rename" ? operation.item.name : ""}
                  style={button}
                />
              </label>
            )}
            {failed && (
              <p role="alert" style={{ margin: 0 }}>
                {t("layoutChangeFailed")}
              </p>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button type="submit" style={button} disabled={pending}>
                {t(operation.kind === "delete" ? "confirmRemoveLayout" : "saveLayoutName")}
              </button>
              <button type="button" style={button} disabled={pending} onClick={() => dialog.current?.close()}>
                {t("cancel")}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
