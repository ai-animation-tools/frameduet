import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Fragment } from "./document.js";
import type { DocumentChange } from "./history.js";
import { newId } from "./sheet.js";
import type { Translate } from "./SheetControls.js";
import type { SliceMarkup } from "./slice.js";

interface SliceFragmentsProps {
  active: boolean;
  markup: SliceMarkup;
  apply: (change: DocumentChange) => void;
  button: CSSProperties;
  t: Translate;
}

export function SliceFragments({ active, markup, apply, button, t }: SliceFragmentsProps) {
  const [fragments, setFragments] = useState<readonly Fragment[]>();
  const [saved, setSaved] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { sheet, selectedIds } = markup;

  useEffect(() => {
    if (active && fragments && !dialog.current?.open) dialog.current?.showModal();
    else if (!active && dialog.current?.open) dialog.current.close();
  }, [active, fragments]);

  function prepare(onlySelected: boolean) {
    setSaved(false);
    setFragments(
      sheet.frames.flatMap(({ id, rect }, index) =>
        !onlySelected || selectedIds.has(id)
          ? [{ id: newId(), originalId: sheet.id, rect, name: `${sheet.name} — ${t("region")} ${index + 1}` }]
          : [],
      ),
    );
  }

  return (
    <>
      <div style={{ display: "grid", gap: 6 }}>
        <button type="button" style={button} disabled={!sheet.frames.length} onClick={() => prepare(false)}>
          {t("saveAllRegions")}
        </button>
        <button type="button" style={button} disabled={!selectedIds.size} onClick={() => prepare(true)}>
          {t("saveSelectedRegions")}
        </button>
        {saved && <span role="status">{t("fragmentsSaved")}</span>}
      </div>
      <dialog
        ref={dialog}
        aria-label={t("nameFragments")}
        onClose={() => setFragments(undefined)}
        style={{
          width: "min(400px, calc(100% - 32px))",
          boxSizing: "border-box",
          border: button.border,
          borderRadius: 8,
          background: button.background,
          color: button.color,
          padding: 12,
        }}
      >
        {fragments && (
          <form
            style={{ display: "grid", gap: 12 }}
            onSubmit={(event) => {
              event.preventDefault();
              if (!fragments.length || fragments.some(({ name }) => !name.trim())) return;
              apply((current) => ({
                ...current,
                fragments: [
                  ...current.fragments,
                  ...fragments.map((fragment) => ({ ...fragment, name: fragment.name.trim() })),
                ],
              }));
              dialog.current?.close();
              setSaved(true);
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1rem" }}>{t("nameFragments")}</h2>
            <div style={{ display: "grid", gap: 8, maxHeight: "55vh", overflow: "auto" }}>
              {fragments.map((fragment, index) => (
                <label key={fragment.id} style={{ display: "grid", gap: 4 }}>
                  {t("fragmentName")} {index + 1}
                  <input
                    type="text"
                    required
                    value={fragment.name}
                    style={{ ...button, minWidth: 0 }}
                    onChange={(event) => {
                      const name = event.currentTarget.value;
                      setFragments((current) =>
                        current?.map((item) => (item.id === fragment.id ? { ...item, name } : item)),
                      );
                    }}
                  />
                </label>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="submit" style={button} disabled={fragments.some(({ name }) => !name.trim())}>
                {t("confirmFragments")}
              </button>
              <button type="button" style={button} onClick={() => dialog.current?.close()}>
                {t("cancel")}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
