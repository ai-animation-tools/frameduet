import { useImperativeHandle, useMemo, useState, type CSSProperties, type Ref } from "react";
import { IconButton } from "./IconButton.js";
import type { SurfaceViewActions, SliceOutputActions } from "./surfaceCommands.js";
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
  grid: boolean;
  toggleGrid: () => void;
  viewActions: Ref<SurfaceViewActions>;
  exportActions: Ref<SliceOutputActions>;
  onExportMask: (mask: number) => void;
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
  grid,
  toggleGrid,
  viewActions,
  exportActions,
  onExportMask,
}: SliceSurfaceProps) {
  const [fitRequest, setFitRequest] = useState(0);
  useImperativeHandle(viewActions, () => ({ fit: () => setFitRequest((current) => current + 1) }));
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
        {editing && (
          <IconButton icon="snap" label={t("snap")} style={button} aria-pressed={snap} onClick={toggleSnap} />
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
        dividerLabel={[t("verticalDivider"), t("horizontalDivider")]}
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
            actions={exportActions}
            onMask={onExportMask}
            t={t}
          />
        )}
      </div>
    </div>
  );
}
