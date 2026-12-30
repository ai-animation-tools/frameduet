import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ProjectDocument, Reference, SourceKind } from "./document.js";
import type { Translate } from "./SheetControls.js";

export function AutoLayoutControls({
  document,
  active,
  newSheet,
  button,
  t,
  apply,
}: {
  document: ProjectDocument;
  active: boolean;
  newSheet: boolean;
  button: CSSProperties;
  t: Translate;
  apply: (sources: readonly Reference<SourceKind>[]) => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const groups = [
    { kind: "original", entries: document.originals, label: "layoutOriginals" },
    { kind: "fragment", entries: document.fragments, label: "layoutFragments" },
  ] as const;
  const sources = groups.flatMap(({ kind, entries }) => entries.map(({ id }) => ({ kind, id })));
  const key = ({ kind, id }: Reference<SourceKind>) => `${kind}:${id}`;
  const selected = sources.filter((source) => picked.has(key(source)));

  useEffect(() => {
    if (!active && dialog.current?.open) dialog.current.close();
  }, [active]);

  function open() {
    setPicked(new Set());
    setFailed(false);
    dialog.current?.showModal();
  }

  return (
    <>
      <button type="button" style={button} onClick={open}>
        {t("autoLayout")}
      </button>
      <dialog
        ref={dialog}
        aria-label={t("autoLayout")}
        style={{ border: button.border, borderRadius: 8, background: button.background, color: button.color }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (selected.length > 0 && apply(selected)) dialog.current?.close();
            else setFailed(true);
          }}
          style={{ display: "grid", gap: 12, width: "min(360px, 75vw)" }}
        >
          <button
            type="button"
            autoFocus
            style={button}
            onClick={() => {
              setPicked(new Set(sources.map(key)));
              setFailed(false);
            }}
          >
            {t("selectAllLayoutMaterials")}
          </button>
          <div style={{ display: "grid", gap: 8, maxHeight: "45vh", overflow: "auto" }}>
            {groups.map(
              ({ kind, entries, label }) =>
                entries.length > 0 && (
                  <fieldset key={kind} style={{ border: button.border, borderRadius: 6, minWidth: 0 }}>
                    <legend>{t(label)}</legend>
                    {entries.map(({ id, name }) => {
                      const value = key({ kind, id });
                      return (
                        <label
                          key={id}
                          style={{
                            display: "flex",
                            alignItems: "baseline",
                            gap: 6,
                            overflowWrap: "anywhere",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={picked.has(value)}
                            onChange={(event) => {
                              const checked = event.currentTarget.checked;
                              setPicked((current) => {
                                const next = new Set(current);
                                if (checked) next.add(value);
                                else next.delete(value);
                                return next;
                              });
                              setFailed(false);
                            }}
                          />
                          <span>{name}</span>
                        </label>
                      );
                    })}
                  </fieldset>
                ),
            )}
          </div>
          {failed && (
            <p role="status" style={{ margin: 0 }}>
              {t("autoLayoutTooSmall")}
            </p>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button type="submit" style={button} disabled={!selected.length}>
              {t(newSheet ? "autoLayoutNewSheet" : "arrangeMaterials")}
            </button>
            <button type="button" style={button} onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
