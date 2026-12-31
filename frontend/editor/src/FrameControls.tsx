import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { changeCrop, cropZoom, maxCropZoom } from "./crop.js";
import { IconButton, iconRow } from "./IconButton.js";
import type { Frame, FrameContent } from "./document.js";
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

export const frameActions = [
  "duplicateFrame",
  "clearFrame",
  "deleteFrame",
  "bringFront",
  "sendBack",
] as const;
export type FrameAction = (typeof frameActions)[number];
export type SplitProblem = Extract<ReturnType<typeof splitFrame>, { problem: string }>["problem"];

interface FrameControlsProps {
  frame: Frame;
  button: CSSProperties;
  t: Translate;
  name?: string;
  number: number;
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
  label = t("splitFrame"),
}: ControlStyle &
  Pick<FrameControlsProps, "gap" | "setGap" | "onSplit"> & {
    label?: string;
  }) {
  const [problem, setProblem] = useState<SplitProblem>();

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
  name,
  number,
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
  const { rect, content } = frame;

  return (
    <section aria-labelledby={titleId} style={{ display: "grid", gap: 8 }}>
      <header style={{ display: "grid", gap: 2 }}>
        <h3 id={titleId} style={{ margin: 0, fontSize: "0.875rem" }}>
          {t("frameHeading")} {String(number).padStart(2, "0")}
        </h3>
        <span>{name ?? t("emptyFrame")}</span>
      </header>
      <div role="group" aria-label={t("frameActions")} style={iconRow(5)}>
        {frameActions.map((action) => (
          <IconButton
            key={action}
            icon={action}
            label={t(action)}
            description={t(action === "deleteFrame" && !content ? "deleteEmptyHint" : `${action}Hint`)}
            style={button}
            reason={action === "clearFrame" && !content ? t("alreadyEmptyFrame") : undefined}
            onClick={() => onAction(action)}
          />
        ))}
      </div>
      <select
        aria-label={t("alignFrame")}
        value=""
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
      {content && <PhotoControls content={content} button={button} t={t} onFit={onFit} onCrop={onCrop} />}
      <details>
        <summary>{t("geometry")}</summary>
        <RectForm key={frame.id} rect={rect} onRect={onRect} button={button} t={t} disabled={false} />
      </details>
      <details>
        <summary>{t("division")}</summary>
        <SplitForm
          key={`${frame.id}:${content?.fit ?? ""}`}
          button={button}
          t={t}
          disabled={false}
          gap={gap}
          setGap={setGap}
          onSplit={onSplit}
        />
      </details>
    </section>
  );
}

function PhotoControls({
  content,
  button,
  t,
  onFit,
  onCrop,
}: {
  content: FrameContent;
  button: CSSProperties;
  t: Translate;
  onFit: (fit: Fit) => void;
  onCrop?: () => void;
}) {
  return (
    <section aria-label={t("photo")} style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
        <strong>{t("photo")}</strong>
        <span>{t(!onCrop ? "cropFrame" : content.crop ? "croppedPhoto" : content.fit)}</span>
      </div>
      <div style={iconRow(3)}>
        {(["contain", "cover"] as const).map((fit) => (
          <IconButton
            key={fit}
            icon={fit}
            label={t(fit)}
            description={t(`${fit}Hint`)}
            style={button}
            aria-pressed={!content.crop && content.fit === fit}
            onClick={() => onFit(fit)}
          />
        ))}
        <IconButton
          icon="cropFrame"
          label={t("cropFrame")}
          description={t("cropFrameHint")}
          style={button}
          aria-pressed={!onCrop || content.crop !== null}
          reason={!onCrop ? t("cropInProgress") : undefined}
          onClick={onCrop}
        />
      </div>
    </section>
  );
}

export function CropControls({
  frame,
  source,
  content,
  button,
  t,
  onChange,
  onFit,
  onFinish,
}: {
  frame: Frame;
  source: Readonly<Rect>;
  content: FrameContent;
  button: CSSProperties;
  t: Translate;
  onChange: (content: FrameContent) => void;
  onFit: (fit: Fit) => void;
  onFinish: (accept: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const { rect } = frame;
  const zoom = cropZoom(rect, source, content);
  return (
    <section aria-label={t("cropFrame")} style={{ display: "grid", gap: 8, padding: 8 }}>
      <PhotoControls content={content} button={button} t={t} onFit={onFit} />
      <label style={{ display: "grid", gap: 4 }}>
        {t("cropZoom")}
        <input
          ref={input}
          type="range"
          min={100}
          max={Math.max(maxCropZoom, zoom) * 100}
          step={1}
          value={Math.round(zoom * 100)}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "Enter") {
              event.preventDefault();
              onFinish(event.key === "Enter");
            }
          }}
          onChange={(event) =>
            onChange(
              changeCrop(rect, source, content, {
                zoom: event.currentTarget.valueAsNumber / 100,
                pivot: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
              }),
            )
          }
        />
        <output>{Math.round(zoom * 100)}%</output>
      </label>
      <button type="button" style={button} onClick={() => onFinish(true)}>
        {t("applyCrop")}
      </button>
      <button type="button" style={button} onClick={() => onFinish(false)}>
        {t("cancelCrop")}
      </button>
    </section>
  );
}
