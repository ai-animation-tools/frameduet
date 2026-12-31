import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import type { Composition, Frame, ProjectDocument } from "./document.js";
import { findRepeats } from "./duplicates.js";
import { encodeSheet, sheetLayers } from "./raster.js";
import { IconButton } from "./IconButton.js";
import type { SurfaceViewActions } from "./surfaceCommands.js";
import { RepeatControls } from "./RepeatControls.js";
import { SheetCanvas, type CanvasEditing, type SheetPalette } from "./SheetCanvas.js";
import type { Translate } from "./SheetControls.js";
import { useSheetImages, type WorkspaceImage } from "./sheetImages.js";

/** Снимок документа и выбранный лист на момент запуска кодирования PNG. */
export interface SheetExportContext {
  readonly document: ProjectDocument;
  readonly compositionId: Composition["id"];
}

export interface SheetOutput {
  /** Оболочка возвращает false, если уже показала ошибку записи. */
  savePNG: (png: Blob, context: SheetExportContext) => Promise<boolean | void>;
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
  grid: boolean;
  toggleGrid: () => void;
  viewActions: Ref<SurfaceViewActions>;
  exportAction: Ref<() => void>;
  exportAvailable: (available: boolean) => void;
  repeatAction: Ref<() => void>;
  reportRepeatCaption: (caption: string) => void;
  showRepeatButton: boolean;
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
  grid,
  toggleGrid,
  viewActions,
  exportAction,
  exportAvailable,
  repeatAction,
  reportRepeatCaption,
  showRepeatButton,
}: SheetSurfaceProps) {
  const [fitRequest, setFitRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"encodeFailed" | "saveFailed">();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const layers = useMemo(() => sheetLayers(document, sheet), [document, sheet]);
  const shownLayers = useMemo(
    () => (shownSheet === sheet ? layers : sheetLayers(document, shownSheet)),
    [document, layers, sheet, shownSheet],
  );
  const crop = canvasEditing?.crop;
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
    } else if (previewOpen && !dialog.current?.open) {
      dialog.current?.showModal();
    }
  }, [active, previewOpen]);

  async function savePNG() {
    if (!output || saving || loading || unavailable || pendingEdit) return;
    const context: SheetExportContext = { document, compositionId: sheet.id };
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
      if ((await output.savePNG(png, context)) === false) {
        if (dialog.current?.open) dialog.current.close();
        if (full) setProblem("saveFailed");
      }
    } catch {
      setProblem("saveFailed");
    } finally {
      setSaving(false);
    }
  }

  const canExport = !!output && !saving && !loading && !unavailable && !pendingEdit;
  useImperativeHandle(exportAction, () => () => void savePNG());
  useImperativeHandle(viewActions, () => ({
    fit: () => setFitRequest((current) => current + 1),
    preview: pendingEdit ? undefined : () => setPreviewOpen(true),
  }));
  useLayoutEffect(() => {
    exportAvailable(canExport);
    return () => exportAvailable(false);
  }, [canExport, exportAvailable]);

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
          <IconButton
            icon="fitView"
            label={t("fitView")}
            style={button}
            onClick={() => setFitRequest((current) => current + 1)}
          />
          <IconButton icon="grid" label={t("grid")} style={button} aria-pressed={grid} onClick={toggleGrid} />
          <IconButton
            icon="fullView"
            label={t(full ? "exitFullView" : "fullView")}
            style={button}
            aria-pressed={full}
            onClick={toggleFull}
          />
          {canvasEditing && (
            <IconButton
              icon="snap"
              label={t("snap")}
              style={button}
              aria-pressed={canvasEditing.snap}
              onClick={toggleSnap}
            />
          )}
          <IconButton
            icon="preview"
            label={t("preview")}
            style={button}
            disabled={pendingEdit}
            onClick={() => setPreviewOpen(true)}
          />
          <RepeatControls
            action={repeatAction}
            reportCaption={reportRepeatCaption}
            showButton={showRepeatButton}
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
          <span aria-label={t("canvasDimensions")}>{size}</span>
        </div>
      </div>
      <SheetCanvas
        active={active}
        elementRef={canvas}
        sheet={shownSheet}
        layers={shownLayers}
        images={images}
        palette={palette}
        label={t("canvas")}
        dividerLabel={[t("verticalDivider"), t("horizontalDivider")]}
        instructions={t(canvasEditing ? "sheetNavigation" : "sheetReadNavigation")}
        tools={{ grid, toggleGrid, fitRequest, selectedId, select, editing: canvasEditing }}
      />
      {(warning || problem) && (
        <div role={loading ? "status" : "alert"} style={{ padding: 8 }}>
          {warning ?? (problem && t(problem))}
        </div>
      )}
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
