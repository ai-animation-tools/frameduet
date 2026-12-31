import { useState, type CSSProperties } from "react";
import { RectForm, SplitForm } from "./FrameControls.js";
import type { DocumentChange } from "./history.js";
import type { Translate } from "./SheetControls.js";
import type { SliceMarkup } from "./slice.js";
import { gridRegions, splitRegion } from "./sliceGeometry.js";
import { SliceFragments } from "./SliceFragments.js";

interface SliceControlsProps {
  markup: SliceMarkup;
  active: boolean;
  apply: (change: DocumentChange) => void;
  button: CSSProperties;
  t: Translate;
}

export function SliceControls({ markup, active, apply, button, t }: SliceControlsProps) {
  const [gap, setGap] = useState("4");
  const [gridProblem, setGridProblem] = useState(false);
  const [gridTarget, setGridTarget] = useState("original");
  const { sheet, selected } = markup;
  const target = selected && gridTarget === "selected" ? selected : undefined;
  const inputStyle: CSSProperties = { ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 };

  return (
    <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        <button
          type="button"
          style={button}
          disabled={!markup.canUndo}
          onClick={() => markup.history("undo")}
        >
          {t("undo")}
        </button>
        <button
          type="button"
          style={button}
          disabled={!markup.canRedo}
          onClick={() => markup.history("redo")}
        >
          {t("redo")}
        </button>
      </div>
      <form
        key={`grid:${target?.id ?? sheet.id}`}
        aria-label={t("sliceGrid")}
        style={{ display: "grid", gap: 6 }}
        onChange={() => setGridProblem(false)}
        onSubmit={(event) => {
          event.preventDefault();
          const inputs = new FormData(event.currentTarget);
          const result = gridRegions(
            sheet,
            inputs.get("target") === "selected" ? selected : undefined,
            Number(inputs.get("columns")),
            Number(inputs.get("rows")),
            Number(inputs.get("margin")),
            Number(inputs.get("gap")),
          );
          setGridProblem(!result);
          if (result) markup.commit(sheet, result);
        }}
      >
        <h3 style={{ margin: 0, fontSize: "0.875rem" }}>{t("sliceGrid")}</h3>
        <label style={{ display: "grid", gap: 4 }}>
          {t("gridTarget")}
          <select
            name="target"
            style={inputStyle}
            value={selected ? gridTarget : "original"}
            onChange={(event) => setGridTarget(event.currentTarget.value)}
          >
            <option value="original">{t("wholeOriginal")}</option>
            <option value="selected" disabled={!selected}>
              {t("selectedRegion")}
            </option>
          </select>
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
          {(
            [
              ["columns", "gridColumns", 3, 1],
              ["rows", "gridRows", 2, 1],
              ["margin", "gridMargin", 0, 0],
              ["gap", "gridGap", 0, 0],
            ] as const
          ).map(([field, label, initial, min]) => (
            <label key={field} style={{ display: "grid", gap: 4 }}>
              {t(label)}
              <input
                type="number"
                name={field}
                required
                min={min}
                defaultValue={initial}
                style={inputStyle}
              />
            </label>
          ))}
        </div>
        {gridProblem && <span role="status">{t("gridTooSmall")}</span>}
        <button type="submit" style={button}>
          {t("applyGrid")}
        </button>
      </form>
      <section aria-label={t("regions")} style={{ display: "grid", gap: 6 }}>
        <h3 style={{ margin: 0, fontSize: "0.875rem" }}>{t("regions")}</h3>
        {markup.sheet.frames.length === 0 && <p style={{ margin: 0 }}>{t("noRegions")}</p>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 4 }}>
          {markup.sheet.frames.map((frame, index) => (
            <label key={frame.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <input
                type="checkbox"
                checked={markup.selectedIds.has(frame.id)}
                onChange={() => markup.select(frame, true)}
              />
              {t("region")} {index + 1}
            </label>
          ))}
        </div>
        {markup.sheet.frames.length > 0 && (
          <button
            type="button"
            style={button}
            disabled={!markup.selectedIds.size}
            onClick={markup.deleteSelected}
          >
            {t("deleteRegions")}
          </button>
        )}
      </section>
      {sheet.frames.length > 0 && (
        <SliceFragments active={active} markup={markup} apply={apply} button={button} t={t} />
      )}
      {markup.selected && (
        <details>
          <summary>{t("geometry")}</summary>
          <RectForm
            key={markup.selected.id}
            rect={
              markup.shown.frames.find(({ id }) => id === markup.selected?.id)?.rect ?? markup.selected.rect
            }
            onRect={markup.updateRect}
            button={button}
            t={t}
            disabled={false}
            minimum={1}
          />
        </details>
      )}
      {(selected || !sheet.frames.length) && (
        <details>
          <summary>{t("division")}</summary>
          <SplitForm
            key={selected?.id ?? sheet.id}
            label={t(selected ? "splitRegion" : "splitOriginal")}
            button={button}
            t={t}
            disabled={false}
            gap={gap}
            setGap={setGap}
            onSplit={(axis, offset, spacing) => {
              const result = splitRegion(sheet, selected, axis, offset, spacing);
              if (!result) return "splitTooSmall";
              markup.commit(sheet, result);
            }}
          />
        </details>
      )}
    </div>
  );
}
