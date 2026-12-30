import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Composition, Frame, ProjectDocument } from "./document.js";
import { encodeSheet, sheetLayers } from "./raster.js";
import { SheetCanvas, type SheetPalette } from "./SheetCanvas.js";
import type { Translate } from "./SheetControls.js";
import { useSheetImages, type WorkspaceImage } from "./sheetImages.js";

export interface SheetOutput {
  /** Оболочка возвращает false, если уже показала ошибку записи. */
  savePNG: (png: Blob) => Promise<boolean | void>;
}

interface SheetSurfaceProps {
  document: ProjectDocument;
  sheet: Composition;
  palette: SheetPalette;
  button: CSSProperties;
  t: Translate;
  imageSource?: (id: string) => WorkspaceImage | undefined;
  output?: SheetOutput;
  selectedId?: string;
  select: (frame: Frame | undefined) => void;
  toggleFull: () => void;
  full: boolean;
}

export function SheetSurface({
  document,
  sheet,
  palette,
  button,
  t,
  imageSource,
  output,
  selectedId,
  select,
  toggleFull,
  full,
}: SheetSurfaceProps) {
  const [grid, setGrid] = useState(false);
  const toggleGrid = () => setGrid((current) => !current);
  const [fitRequest, setFitRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"encodeFailed" | "saveFailed">();
  const dialog = useRef<HTMLDialogElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const layers = useMemo(() => sheetLayers(document, sheet), [document, sheet]);
  const requests = useMemo(() => {
    const ids = new Set(layers.map(({ id }) => id));
    return document.originals.flatMap((original) => {
      const source = ids.has(original.id) && imageSource?.(original.id);
      return source ? [{ original, source }] : [];
    });
  }, [document.originals, imageSource, layers]);
  const { images, failures, loading } = useSheetImages(requests);
  const unavailable = layers.some(({ id }) => !images.has(id));
  const size = `${sheet.canvas.width} × ${sheet.canvas.height}`;

  useEffect(() => {
    if (previewOpen && !dialog.current?.open) dialog.current?.showModal();
  }, [previewOpen]);

  async function savePNG() {
    if (!output || saving || loading || unavailable) return;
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
      disabled={saving || loading || unavailable}
      style={button}
      onClick={() => void savePNG()}
    >
      {t(saving ? "saving" : "export")}
    </button>
  );

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 8 }}>
        <button type="button" style={button} onClick={() => setFitRequest((current) => current + 1)}>
          {t("fitView")}
        </button>
        <button type="button" style={button} aria-pressed={grid} onClick={toggleGrid}>
          {t("grid")}
        </button>
        <button type="button" style={button} aria-pressed={full} onClick={toggleFull}>
          {t(full ? "exitFullView" : "fullView")}
        </button>
        <button type="button" style={button} onClick={() => setPreviewOpen(true)}>
          {t("preview")}
        </button>
        {output && exportButton}
        <span aria-label={t("canvasDimensions")}>{size}</span>
      </div>
      <SheetCanvas
        sheet={sheet}
        layers={layers}
        images={images}
        palette={palette}
        label={t("canvas")}
        instructions={t("sheetNavigation")}
        tools={{ grid, toggleGrid, fitRequest, selectedId, select }}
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
