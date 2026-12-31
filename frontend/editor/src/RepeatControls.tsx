import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import type { Composition, Frame, ProjectDocument } from "./document.js";
import { keepRepeatFrame, toggleRepeatAcceptance, type RepeatFrame, type RepeatMatch } from "./duplicates.js";
import { sheetLayers } from "./raster.js";
import { SheetCanvas, type SheetPalette } from "./SheetCanvas.js";
import type { Translate } from "./SheetControls.js";

interface RepeatControlsProps {
  action: Ref<() => void>;
  reportCaption: (caption: string) => void;
  showButton: boolean;
  active: boolean;
  disabled: boolean;
  document: ProjectDocument;
  sheet: Composition;
  matches: readonly RepeatMatch[];
  images: ReadonlyMap<string, CanvasImageSource>;
  previewWarning?: string;
  palette: SheetPalette;
  button: CSSProperties;
  language: string;
  t: Translate;
  locate: (frame: Frame) => void;
  apply?: (sheet: Composition, frame?: Frame) => void;
}

function CropPreview({
  candidate,
  images,
  palette,
  label,
}: {
  candidate: RepeatFrame;
  images: RepeatControlsProps["images"];
  palette: SheetPalette;
  label: string;
}) {
  const { width, height } = candidate.visible;
  const destination = { x: 0, y: 0, width, height };
  return (
    <SheetCanvas
      sheet={{
        id: candidate.frame.id,
        name: label,
        canvas: { width, height, background: null },
        frames: [],
      }}
      layers={[{ ...candidate.layer, source: candidate.visible, destination, frame: destination }]}
      images={images}
      palette={palette}
      label={label}
    />
  );
}

/** Выбор рамки в группе повторов с предпросмотром результата до правки документа. */
export function RepeatControls({
  action,
  reportCaption,
  showButton,
  active,
  disabled,
  document,
  sheet,
  matches,
  images,
  previewWarning,
  palette,
  button,
  language,
  t,
  locate,
  apply,
}: RepeatControlsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [inspecting, setInspecting] = useState(false);
  const [groupKey, setGroupKey] = useState<string>();
  const [frameId, setFrameId] = useState<string>();
  const pending = matches.filter(({ accepted }) => !accepted);
  const extra = pending.reduce((total, match) => {
    return total + (match.kind === "exact" ? repeatCount(match) : 0);
  }, 0);
  const similar = pending.filter(({ kind }) => kind === "similar").length;
  const accepted = matches.length - pending.length;
  const match = matches.find(({ key }) => key === groupKey) ?? pending[0] ?? matches[0];
  const frames = match?.crops.flatMap((crop) => crop.frames).sort((a, b) => a.position - b.position) ?? [];
  const selected = frames.find(({ frame }) => frame.id === frameId) ?? frames[0];
  const canInspect = active && !disabled && !!match;
  const count = new Intl.NumberFormat(language, { maximumFractionDigits: 5 });
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 });
  const after =
    inspecting && match?.kind === "exact" && selected
      ? keepRepeatFrame(sheet, match, selected.frame)
      : undefined;
  const names = new Map(document.originals.map(({ id, name }) => [id, name]));

  function frameLocation({ x, y }: Frame["rect"]) {
    return `X ${count.format(x)} · Y ${count.format(y)}`;
  }

  useEffect(() => {
    const target = dialog.current;
    if (inspecting && canInspect && !target?.open) target?.showModal();
    else if (!canInspect && target?.open) target.close();
  }, [canInspect, inspecting]);

  const caption = [
    t("repeats"),
    extra > 0 && `${t("extraFrames")} (${count.format(extra)})`,
    similar > 0 && `${t("similarCrops")} (${count.format(similar)})`,
    accepted > 0 && `${t("acceptedRepeats")} (${count.format(accepted)})`,
  ]
    .filter(Boolean)
    .join(" · ");

  function open() {
    if (!canInspect || !match) return;
    setGroupKey((pending[0] ?? match).key);
    setFrameId(undefined);
    setInspecting(true);
  }

  useImperativeHandle(action, () => open);
  const visibleCaption = match ? caption : "";
  useLayoutEffect(() => {
    reportCaption(visibleCaption);
    return () => reportCaption("");
  }, [reportCaption, visibleCaption]);

  return (
    <>
      {match && showButton && (
        <button type="button" disabled={disabled} style={button} onClick={open}>
          {caption}
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={title}
        onClose={() => setInspecting(false)}
        style={{
          width: "min(830px, calc(100% - 32px))",
          maxHeight: "calc(100% - 32px)",
          boxSizing: "border-box",
          border: `1px solid ${palette.line}`,
          borderRadius: 8,
          background: palette.paper,
          color: palette.text,
          padding: 12,
        }}
      >
        {inspecting && match && selected && (
          <div style={{ display: "grid", gap: 8 }}>
            <h2 id={title} style={{ margin: 0, fontSize: "1rem" }}>
              {t("repeats")}
            </h2>
            <label style={{ display: "grid", gap: 4 }}>
              {t("repeatGroup")}
              <select
                style={{ ...button, minWidth: 0 }}
                value={match.key}
                onChange={(event) => {
                  setGroupKey(event.target.value);
                  setFrameId(undefined);
                }}
              >
                {matches.map((item, index) => (
                  <option value={item.key} key={item.key}>
                    {[
                      count.format(index + 1),
                      t(item.kind === "exact" ? "exactRepeat" : "similarCrops"),
                      item.kind === "exact"
                        ? `${t("extraFrames")} (${count.format(repeatCount(item))})`
                        : percent.format(item.overlap),
                      item.accepted && t("repeatAccepted"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
              </select>
            </label>
            <p style={{ margin: 0 }}>{t(after ? "exactRepeatHelp" : "similarRepeatHelp")}</p>
            <div
              style={{
                minHeight: 180,
                height: "min(40vh, 360px)",
                display: "grid",
                gridTemplateColumns: "minmax(155px, 1fr) minmax(0, 2fr)",
                gap: 8,
              }}
            >
              <div
                role="group"
                aria-label={t("repeatFrames")}
                style={{
                  display: "grid",
                  gap: 4,
                  alignContent: "start",
                  overflow: "auto",
                  padding: 3,
                }}
              >
                {frames.map((candidate) => (
                  <button
                    key={candidate.frame.id}
                    type="button"
                    aria-pressed={candidate === selected}
                    style={{
                      ...button,
                      display: "grid",
                      gap: 2,
                      textAlign: "start",
                      overflowWrap: "anywhere",
                      borderColor: candidate === selected ? palette.primary : palette.line,
                    }}
                    onClick={() => setFrameId(candidate.frame.id)}
                  >
                    <strong>{`${t("repeatFrame")} ${count.format(candidate.position)}`}</strong>
                    <span>{names.get(candidate.layer.id)}</span>
                    <small>{frameLocation(candidate.frame.rect)}</small>
                  </button>
                ))}
              </div>
              {after ? (
                <div style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", gap: 4 }}>
                  <strong>{t("remainingPreview")}</strong>
                  <SheetCanvas
                    sheet={after}
                    layers={sheetLayers(document, after)}
                    images={images}
                    palette={palette}
                    highlight={selected.frame.rect}
                    label={t("remainingPreview")}
                  />
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
                  {match.crops.map(({ frames }) => {
                    const candidate = frames.find(({ frame }) => frame === selected.frame) ?? frames[0];
                    if (!candidate) return null;
                    const label = `${t("repeatFrame")} ${count.format(candidate.position)}`;
                    const { width, height } = candidate.visible;
                    return (
                      <div
                        key={frames[0]?.frame.id}
                        style={{
                          display: "grid",
                          gridTemplateRows: "auto minmax(0, 1fr)",
                          minWidth: 0,
                          gap: 4,
                        }}
                      >
                        <strong>
                          {label} · {count.format(width)} × {count.format(height)}
                        </strong>
                        <CropPreview {...{ candidate, images, palette, label }} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {previewWarning && (
              <p role="status" style={{ margin: 0 }}>
                {previewWarning}
              </p>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "end", gap: 6 }}>
              <button
                type="button"
                style={button}
                onClick={() => {
                  dialog.current?.close();
                  locate(selected.frame);
                }}
              >
                {t("locateRepeatFrame")}
              </button>
              {apply && (
                <button
                  type="button"
                  style={button}
                  onClick={() => {
                    apply(toggleRepeatAcceptance(sheet, match));
                    dialog.current?.close();
                  }}
                >
                  {t(match.accepted ? "restoreRepeatWarning" : "acceptRepeat")}
                </button>
              )}
              {apply && after && (
                <button
                  type="button"
                  style={button}
                  disabled={!!previewWarning}
                  onClick={() => {
                    dialog.current?.close();
                    apply(after, selected.frame);
                  }}
                >
                  {t("removeOtherRepeats")} ({count.format(repeatCount(match))})
                </button>
              )}
              <button type="button" style={button} onClick={() => dialog.current?.close()}>
                {t("closePreview")}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

function repeatCount(match: RepeatMatch) {
  return (match.crops[0]?.frames.length ?? 1) - 1;
}
