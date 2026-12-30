import { useId, useState, type CSSProperties, type FormEvent } from "react";
import type { Frame } from "./document.js";
import type { Fit, Point, Rect } from "./geometry.js";
import type { Alignment } from "./frameMotion.js";
import type { Translate } from "./SheetControls.js";
import type { splitFrame } from "./sheet.js";

const fields = [
  ["x", "frameX"],
  ["y", "frameY"],
  ["width", "frameWidth"],
  ["height", "frameHeight"],
] as const;

const alignments = ["left", "centerX", "right", "top", "centerY", "bottom"] as const;

export type FrameAction = "duplicateFrame" | "clearFrame" | "deleteFrame" | "bringFront" | "sendBack";
export type SplitProblem = Extract<ReturnType<typeof splitFrame>, { problem: string }>["problem"];

interface FrameControlsProps {
  frame: Frame;
  button: CSSProperties;
  t: Translate;
  cropping: boolean;
  gap: string;
  setGap: (gap: string) => void;
  onSplit: (axis: keyof Point, offset: number | undefined, gap: number) => SplitProblem | undefined;
  onRect: (rect: Rect) => void;
  onAlign: (alignment: Alignment) => void;
  onAction: (action: FrameAction) => void;
  onFit: (fit: Fit) => void;
  onCrop: () => void;
}

interface ControlStyle {
  button: CSSProperties;
  t: Translate;
  disabled: boolean;
}

function displayValue(value: number) {
  return Number(value.toPrecision(8));
}

export function RectForm({
  rect,
  onRect,
  button,
  t,
  disabled,
  minimum = Number.EPSILON,
}: ControlStyle & { rect: Readonly<Rect>; onRect: (rect: Rect) => void; minimum?: number }) {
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
              disabled={disabled}
              min={name === "width" || name === "height" ? minimum : undefined}
              defaultValue={displayValue(rect[name])}
              style={{ ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 }}
            />
          </label>
        ))}
      </div>
      <button type="submit" style={button} disabled={disabled}>
        {t("applyFrame")}
      </button>
    </form>
  );
}

export function SplitForm({
  button,
  t,
  disabled,
  gap,
  setGap,
  onSplit,
  problem,
  setProblem,
  label = t("splitFrame"),
}: ControlStyle &
  Pick<FrameControlsProps, "gap" | "setGap" | "onSplit"> & {
    problem?: SplitProblem;
    setProblem: (value: SplitProblem | undefined) => void;
    label?: string;
  }) {
  function applySplit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const offset = data.get("offset");
    const axis = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "y" ? "y" : "x";
    const problem = onSplit(axis, offset === "" ? undefined : Number(offset), Number(data.get("gap")));
    setProblem(problem);
    if (!problem) form.reset();
  }

  return (
    <form aria-label={label} onSubmit={applySplit} style={{ display: "grid", gap: 6 }}>
      <label style={{ display: "grid", gap: 4 }}>
        {t("splitOffset")}
        <input
          type="number"
          name="offset"
          step="any"
          min={0}
          placeholder={t("splitMiddle")}
          disabled={disabled}
          style={{ ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 }}
          onChange={() => setProblem(undefined)}
        />
      </label>
      <label style={{ display: "grid", gap: 4 }}>
        {t("splitGap")}
        <input
          type="number"
          name="gap"
          required
          step="any"
          min={0}
          value={gap}
          disabled={disabled}
          style={{ ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 }}
          onChange={(event) => {
            setGap(event.target.value);
            setProblem(undefined);
          }}
        />
      </label>
      {problem && <span role="status">{t(problem)}</span>}
      <button type="submit" value="x" style={button} disabled={disabled}>
        {t("splitVertical")}
      </button>
      <button type="submit" value="y" style={button} disabled={disabled}>
        {t("splitHorizontal")}
      </button>
    </form>
  );
}

export function FrameControls({
  frame,
  button,
  t,
  cropping,
  gap,
  setGap,
  onSplit,
  onRect,
  onAlign,
  onAction,
  onFit,
  onCrop,
}: FrameControlsProps) {
  const titleId = useId();
  const [splitProblem, setSplitProblem] = useState<SplitProblem>();
  const { rect, content } = frame;
  const actions: FrameAction[] = ["duplicateFrame", "clearFrame", "deleteFrame", "bringFront", "sendBack"];

  return (
    <section aria-labelledby={titleId} style={{ display: "grid", gap: 8 }}>
      <h3 id={titleId} style={{ margin: 0, fontSize: "0.875rem" }}>
        {t(content === null ? "emptyFrame" : "chosenFrame")}
      </h3>
      <RectForm rect={rect} onRect={onRect} button={button} t={t} disabled={cropping} />
      <SplitForm
        button={button}
        t={t}
        disabled={cropping}
        gap={gap}
        setGap={setGap}
        onSplit={onSplit}
        problem={splitProblem}
        setProblem={setSplitProblem}
      />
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
              onClick={() => {
                setSplitProblem(undefined);
                onFit(fit);
              }}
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
