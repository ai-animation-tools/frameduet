import { useMemo, useState, type CSSProperties } from "react";
import type { Fragment, Original } from "./document.js";
import { wholeImageLayers } from "./raster.js";
import { SheetCanvas, type SheetPalette } from "./SheetCanvas.js";
import type { Translate } from "./SheetControls.js";
import { useSheetImages, type WorkspaceImage } from "./sheetImages.js";
import type { SliceMarkup } from "./slice.js";
import { SliceExport, type SliceOutput } from "./SliceExport.js";

interface SliceSurfaceProps {
  active: boolean;
  original: Original;
  fragment?: Fragment;
  source?: WorkspaceImage;
  markup: SliceMarkup;
  editing: boolean;
  palette: SheetPalette;
  button: CSSProperties;
  t: Translate;
  full: boolean;
  toggleFull: () => void;
  snap: boolean;
  toggleSnap: () => void;
  output?: SliceOutput;
}

export function SliceSurface({
  active,
  original,
  fragment,
  source,
  markup,
  editing,
  palette,
  button,
  t,
  full,
  toggleFull,
  snap,
  toggleSnap,
  output,
}: SliceSurfaceProps) {
  const [grid, setGrid] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const toggleGrid = () => setGrid((current) => !current);
  const url = source?.url;
  const orientation = source?.orientation;
  const requests = useMemo(
    () => (url ? [{ original, source: { url, orientation } }] : []),
    [original, orientation, url],
  );
  const { images, loading } = useSheetImages(requests);
  const layers = useMemo(() => wholeImageLayers(original), [original]);
  const available = !loading && images.has(original.id);

  return (
    <div style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto", minHeight: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 8 }}>
        {editing && (
          <button
            type="button"
            style={button}
            aria-pressed={markup.drawing}
            disabled={!available}
            onClick={markup.toggleDraw}
          >
            {t("drawRegion")}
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
        {editing && (
          <button type="button" style={button} aria-pressed={snap} onClick={toggleSnap}>
            {t("snap")}
          </button>
        )}
        <span aria-label={t("canvasDimensions")}>
          {original.width} × {original.height}
        </span>
      </div>
      <SheetCanvas
        active={active}
        sheet={markup.shown}
        layers={layers}
        images={images}
        palette={palette}
        label={t("canvas")}
        instructions={t("sliceNavigation")}
        tools={{
          grid,
          toggleGrid,
          fitRequest,
          selectedId: markup.selected?.id,
          select: markup.select,
          slice: {
            selected: markup.selectedIds,
            editing:
              editing && available
                ? {
                    snap,
                    draw: markup.drawing,
                    previewMotion: markup.preview,
                    finishMotion: markup.commit,
                    cancelMotion: markup.discardPreview,
                  }
                : undefined,
          },
        }}
      />
      <div>
        {!available && (
          <div role={loading ? "status" : "alert"} style={{ padding: 8 }}>
            {t(loading ? "imageLoading" : "canvasImageFailed")}
          </div>
        )}
        {output && (
          <SliceExport
            sheet={markup.sheet}
            fragment={fragment}
            images={images}
            selected={markup.selectedIds}
            available={available && markup.shown === markup.sheet}
            output={output}
            button={button}
            t={t}
          />
        )}
      </div>
    </div>
  );
}
