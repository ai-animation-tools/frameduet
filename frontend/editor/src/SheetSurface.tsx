import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { changeCrop, cropZoom, maxCropZoom } from "./crop.js";
import type { Composition, Frame, ProjectDocument } from "./document.js";
import { findRepeats } from "./duplicates.js";
import { encodeSheet, sheetLayers } from "./raster.js";
import { RepeatControls } from "./RepeatControls.js";
import { SheetCanvas, type CanvasEditing, type SheetPalette } from "./SheetCanvas.js";
import type { Translate } from "./SheetControls.js";
import { useSheetImages, type WorkspaceImage } from "./sheetImages.js";

export interface SheetOutput {
  /** Оболочка возвращает false, если уже показала ошибку записи. */
  savePNG: (png: Blob) => Promise<boolean | void>;
}

interface SheetSurfaceProps {
  active: boolean;
  document: ProjectDocument;
  sheet: Composition;
  shownSheet: Composition;
  palette: SheetPalette;
  button: CSSProperties;
  t: Translate;
  language: string;
  imageSource?: (id: string) => WorkspaceImage | undefined;
  output?: SheetOutput;
  selectedId?: string;
  select: (frame: Frame | undefined) => void;
  applyRepeat?: (next: Composition, frame?: Frame) => void;
  toggleFull: () => void;
  full: boolean;
  addFrame?: () => void;
  toggleSnap: () => void;
  canvasEditing?: CanvasEditing;
}

export function SheetSurface({
  active,
  document,
  sheet,
  shownSheet,
  palette,
  button,
  t,
  language,
  imageSource,
  output,
  selectedId,
  select,
  applyRepeat,
  toggleFull,
  full,
  addFrame,
  toggleSnap,
  canvasEditing,
}: SheetSurfaceProps) {
  const [grid, setGrid] = useState(false);
  const toggleGrid = () => setGrid((current) => !current);
  const [fitRequest, setFitRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"encodeFailed" | "saveFailed">();
  const dialog = useRef<HTMLDialogElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const layers = useMemo(() => sheetLayers(document, sheet), [document, sheet]);
  const shownLayers = useMemo(
    () => (shownSheet === sheet ? layers : sheetLayers(document, shownSheet)),
    [document, layers, sheet, shownSheet],
  );
  const crop = canvasEditing?.crop;
  const cropContent = crop?.frame.content;
  const zoom = crop && cropContent ? cropZoom(crop.frame.rect, crop.source, cropContent) : 1;
  const pendingEdit = shownSheet !== sheet || !!crop;
  const requests = useMemo(() => {
    const ids = new Set(layers.map(({ id }) => id));
    return document.originals.flatMap((original) => {
      const source = ids.has(original.id) && imageSource?.(original.id);
      return source ? [{ original, source }] : [];
    });
  }, [document.originals, imageSource, layers]);
  const { images, failures, loading } = useSheetImages(requests);
  const repeats = useMemo(() => {
    const identity = new Map<string, string>();
    for (const { original, source } of requests) {
      if (source.fingerprint) {
        identity.set(
          original.id,
          JSON.stringify([
            source.fingerprint,
            source.orientation ?? "from-image",
            original.width,
            original.height,
          ]),
        );
      }
    }
    return findRepeats(sheet, layers, identity);
  }, [requests, sheet, layers]);
  const unavailable = layers.some(({ id }) => !images.has(id));
  const size = `${sheet.canvas.width} × ${sheet.canvas.height}`;

  useEffect(() => {
    if (!active) {
      dialog.current?.close();
      help.current?.close();
    } else if (previewOpen && !dialog.current?.open) {
      dialog.current?.showModal();
    }
  }, [active, previewOpen]);

  async function savePNG() {
    if (!output || saving || loading || unavailable || pendingEdit) return;
    setSaving(true);
    setProblem(undefined);
    try {
      let png: Blob;
      try {
        png = await encodeSheet(sheet.canvas, layers, images);
      } catch {
        setProblem("encodeFailed");
        return;
      }
      if ((await output.savePNG(png)) === false) {
        if (dialog.current?.open) dialog.current.close();
        if (full) setProblem("saveFailed");
      }
    } catch {
      setProblem("saveFailed");
    } finally {
      setSaving(false);
    }
  }

  const warning = loading
    ? t("imageLoading")
    : failures.length > 0
      ? `${t("canvasImageFailed")} ${failures.map((item) => item.name).join(", ")}`
      : unavailable
        ? t("canvasImageFailed")
        : undefined;
  const exportButton = (
    <button
      type="button"
      disabled={saving || loading || unavailable || pendingEdit}
      style={button}
      onClick={() => void savePNG()}
    >
      {t(saving ? "saving" : "export")}
    </button>
  );

  return (
    <>
      <div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 8 }}>
          {addFrame && (
            <button type="button" style={button} disabled={!!crop} onClick={addFrame}>
              {t("addFrame")}
            </button>
          )}
          <button type="button" style={button} onClick={() => setFitRequest((current) => current + 1)}>
            {t("fitView")}
          </button>
          <button type="button" style={button} aria-pressed={grid} onClick={toggleGrid}>
            {t("grid")}
          </button>
          <button type="button" style={button} aria-pressed={full} onClick={toggleFull}>
            {t(full ? "exitFullView" : "fullView")}
          </button>
          {canvasEditing && (
            <button type="button" style={button} aria-pressed={canvasEditing.snap} onClick={toggleSnap}>
              {t("snap")}
            </button>
          )}
          <button type="button" style={button} disabled={pendingEdit} onClick={() => setPreviewOpen(true)}>
            {t("preview")}
          </button>
          {output && exportButton}
          <RepeatControls
            active={active}
            disabled={pendingEdit}
            document={document}
            sheet={sheet}
            matches={repeats}
            images={images}
            previewWarning={warning}
            palette={palette}
            button={button}
            language={language}
            t={t}
            apply={
              applyRepeat &&
              ((next, frame) => {
                applyRepeat(next, frame);
                if (frame) canvas.current?.focus();
              })
            }
            locate={(frame) => {
              select(frame);
              setFitRequest((current) => current + 1);
              canvas.current?.focus();
            }}
          />
          <button type="button" style={button} onClick={() => help.current?.showModal()}>
            {t("help")}
          </button>
          <span aria-label={t("canvasDimensions")}>{size}</span>
        </div>
        {crop && cropContent && (
          <div
            role="group"
            aria-label={t("cropFrame")}
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "0 8px 8px" }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {t("cropZoom")}
              <input
                type="range"
                min={100}
                max={Math.max(maxCropZoom, zoom) * 100}
                step={1}
                value={Math.round(zoom * 100)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" || event.key === "Enter") {
                    event.preventDefault();
                    canvasEditing.endCrop(event.key === "Enter");
                  }
                }}
                onChange={(event) => {
                  const { rect } = crop.frame;
                  canvasEditing.previewCrop(
                    changeCrop(rect, crop.source, cropContent, {
                      zoom: event.currentTarget.valueAsNumber / 100,
                      pivot: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
                    }),
                  );
                }}
              />
              <output>{Math.round(zoom * 100)}%</output>
            </label>
            <button type="button" style={button} onClick={() => canvasEditing.endCrop(true)}>
              {t("applyCrop")}
            </button>
            <button type="button" style={button} onClick={() => canvasEditing.endCrop(false)}>
              {t("cancelCrop")}
            </button>
          </div>
        )}
      </div>
      <SheetCanvas
        active={active}
        elementRef={canvas}
        sheet={shownSheet}
        layers={shownLayers}
        images={images}
        palette={palette}
        label={t("canvas")}
        instructions={t(canvasEditing ? "sheetNavigation" : "sheetReadNavigation")}
        tools={{ grid, toggleGrid, fitRequest, selectedId, select, editing: canvasEditing }}
      />
      {(warning || problem) && (
        <div role={loading ? "status" : "alert"} style={{ padding: 8 }}>
          {warning ?? (problem && t(problem))}
        </div>
      )}
      <dialog
        ref={help}
        aria-label={t("help")}
        style={{
          maxWidth: "min(520px, calc(100% - 32px))",
          border: `1px solid ${palette.line}`,
          borderRadius: 8,
          background: palette.paper,
          color: palette.text,
          padding: 12,
        }}
      >
        <h2 style={{ margin: 0, fontSize: "1rem" }}>{t("help")}</h2>
        <p>{t(canvasEditing ? "sheetNavigation" : "sheetReadNavigation")}</p>
        {canvasEditing && (
          <>
            <p>{t("frameShortcuts")}</p>
            <p>{t("splitShortcuts")}</p>
            <p>{t("cropShortcuts")}</p>
            <p>{t("historyShortcuts")}</p>
          </>
        )}
        <button type="button" style={button} onClick={() => help.current?.close()}>
          {t("closePreview")}
        </button>
      </dialog>
      <dialog
        ref={dialog}
        aria-label={t("preview")}
        onClose={() => setPreviewOpen(false)}
        style={{
          width: "min(900px, calc(100% - 32px))",
          boxSizing: "border-box",
          border: `1px solid ${palette.line}`,
          borderRadius: 8,
          background: palette.paper,
          color: palette.text,
          padding: 12,
        }}
      >
        {previewOpen && (
          <div
            style={{
              display: "grid",
              gridTemplateRows: "auto minmax(0, 1fr) auto",
              gap: 8,
              height: "min(70vh, 640px)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>{t("preview")}</strong>
              <span>{size}</span>
            </div>
            <SheetCanvas
              sheet={sheet}
              layers={layers}
              images={images}
              palette={palette}
              label={t("previewCanvas")}
            />
            <div
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                justifyContent: "end",
                flexWrap: "wrap",
              }}
            >
              {(warning || problem) && (
                <span role={loading ? "status" : "alert"}>{warning ?? (problem && t(problem))}</span>
              )}
              {output && exportButton}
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
