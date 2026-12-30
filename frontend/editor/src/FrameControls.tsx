import { useId, type CSSProperties, type FormEvent } from "react";
import type { Frame } from "./document.js";
import type { Fit, Rect } from "./geometry.js";
import type { Alignment } from "./frameMotion.js";
import type { Translate } from "./SheetControls.js";

const fields = [
  ["x", "frameX"],
  ["y", "frameY"],
  ["width", "frameWidth"],
  ["height", "frameHeight"],
] as const;

const alignments = ["left", "centerX", "right", "top", "centerY", "bottom"] as const;

export type FrameAction = "duplicateFrame" | "clearFrame" | "deleteFrame" | "bringFront" | "sendBack";

interface FrameControlsProps {
  frame: Frame;
  button: CSSProperties;
  t: Translate;
  cropping: boolean;
  onRect: (rect: Rect) => void;
  onAlign: (alignment: Alignment) => void;
  onAction: (action: FrameAction) => void;
  onFit: (fit: Fit) => void;
  onCrop: () => void;
}

function displayValue(value: number) {
  return Number(value.toPrecision(8));
}

export function FrameControls({
  frame,
  button,
  t,
  cropping,
  onRect,
  onAlign,
  onAction,
  onFit,
  onCrop,
}: FrameControlsProps) {
  const titleId = useId();
  const { rect, content } = frame;
  const actions: FrameAction[] = ["duplicateFrame", "clearFrame", "deleteFrame", "bringFront", "sendBack"];

  function applyRect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    function value(field: keyof Rect) {
      const shown = displayValue(rect[field]);
      const input = Number(data.get(field));
      return input === shown ? rect[field] : input;
    }
    const x = value("x");
    const y = value("y");
    const width = value("width");
    const height = value("height");
    if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0)
      onRect({ x, y, width, height });
  }

  return (
    <section aria-labelledby={titleId} style={{ display: "grid", gap: 8 }}>
      <h3 id={titleId} style={{ margin: 0, fontSize: "0.875rem" }}>
        {t(content === null ? "emptyFrame" : "chosenFrame")}
      </h3>
      <form
        key={fields.map(([name]) => rect[name]).join(",")}
        onSubmit={applyRect}
        style={{ display: "grid", gap: 8 }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
          {fields.map(([name, label]) => (
            <label key={name} style={{ display: "grid", gap: 4 }}>
              {t(label)}
              <input
                name={name}
                type="number"
                required
                step="any"
                max={Number.MAX_SAFE_INTEGER}
                disabled={cropping}
                min={name === "width" || name === "height" ? Number.EPSILON : undefined}
                defaultValue={displayValue(rect[name])}
                style={{ ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 }}
              />
            </label>
          ))}
        </div>
        <button type="submit" style={button} disabled={cropping}>
          {t("applyFrame")}
        </button>
      </form>
      <select
        aria-label={t("alignFrame")}
        value=""
        disabled={cropping}
        style={{ ...button, width: "100%", minWidth: 0 }}
        onChange={(event) => {
          const alignment = alignments.find((value) => value === event.target.value);
          if (alignment) onAlign(alignment);
        }}
      >
        <option value="">{t("alignFrame")}</option>
        {alignments.map((alignment) => (
          <option value={alignment} key={alignment}>
            {t(alignment)}
          </option>
        ))}
      </select>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            style={button}
            disabled={cropping || (action === "clearFrame" && !content)}
            onClick={() => onAction(action)}
          >
            {t(action)}
          </button>
        ))}
      </div>
      {content && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {(["contain", "cover"] as const).map((fit) => (
            <button
              type="button"
              key={fit}
              style={button}
              aria-pressed={content.fit === fit}
              onClick={() => onFit(fit)}
            >
              {t(fit)}
            </button>
          ))}
          <button type="button" style={button} disabled={cropping} onClick={onCrop}>
            {t("cropFrame")}
          </button>
        </div>
      )}
    </section>
  );
}
