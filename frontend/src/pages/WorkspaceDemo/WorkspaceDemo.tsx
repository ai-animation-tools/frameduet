import CallSplitOutlined from "@mui/icons-material/CallSplitOutlined";
import DashboardCustomizeOutlined from "@mui/icons-material/DashboardCustomizeOutlined";
import VerticalSplitOutlined from "@mui/icons-material/VerticalSplitOutlined";
import {
  Box,
  Chip,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useI18n } from "../../i18n";
import { createMaterials, paintComposition, thumbnail } from "./artwork";
import {
  compositionNames,
  initialAreas,
  initialFrames,
  materialNames,
  splitArea,
  type Composition,
  type Material,
  type Shelf,
} from "./demoData";
import { InspectorPane, SlicePreview } from "./InspectorPane";
import { LibraryPane } from "./LibraryPane";
import { WorkspaceCanvas } from "./WorkspaceCanvas";

/** Браузерный макет сборки и разделения листа на синтетических материалах. */
export function WorkspaceDemo() {
  const { t } = useI18n();
  const [images] = useState(createMaterials);
  const [thumbnails] = useState(() => ({
    source: thumbnail(images.source),
    summit: thumbnail(images.summit),
    station: thumbnail(images.station),
    river: thumbnail(images.river),
    dish: thumbnail(images.dish),
  }));
  const [mode, setMode] = useState<"assemble" | "slice">("assemble");
  const [shelf, setShelf] = useState<Shelf>("expedition");
  const [material, setMaterial] = useState<Material>();
  const [composition, setComposition] = useState<Composition>("route");
  const [compositions, setCompositions] = useState(initialFrames);
  const [selectedFrames, setSelectedFrames] = useState({ route: 2, observatory: 1 });
  const [areas, setAreas] = useState(initialAreas);
  const [areaId, setAreaId] = useState(1);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);

  const frames = compositions[composition];
  const frameId = selectedFrames[composition];
  const frame = frames.find((entry) => entry.id === frameId);
  const area = areas.find((entry) => entry.id === areaId);
  const assembled = useMemo(() => paintComposition(frames, images), [frames, images]);
  const slicing = mode === "slice";
  const focus = slicing ? area : frame;

  function selectMaterial(id: Material) {
    setMaterial(id);
    if (slicing && id !== "source") setMode("assemble");
  }

  function selectComposition(id: Composition) {
    setComposition(id);
    setMode("assemble");
  }

  function selectRegion(id: number) {
    if (slicing) setAreaId(id);
    else setSelectedFrames((before) => ({ ...before, [composition]: id }));
  }

  function fillSelected() {
    if (!material) return;
    setCompositions((current) => ({
      ...current,
      [composition]: current[composition].map((entry) =>
        entry.id === frameId ? { ...entry, material } : entry,
      ),
    }));
  }

  const toggleLabel = libraryOpen ? "workspace.hideLibrary" : "workspace.showLibrary";
  const inspectorLabel = inspectorOpen ? "workspace.hideInspector" : "workspace.showInspector";

  return (
    <Box sx={{ height: "100%", display: "grid", gridTemplateRows: "auto minmax(0, 1fr)" }}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
          alignItems: "center",
          gap: 1,
          px: 1.5,
          py: 1,
          bgcolor: "background.paper",
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
          <Tooltip title={t(toggleLabel)}>
            <IconButton
              aria-label={t(toggleLabel)}
              aria-expanded={libraryOpen}
              aria-controls="workspace-library"
              onClick={() => setLibraryOpen(!libraryOpen)}
            >
              <VerticalSplitOutlined />
            </IconButton>
          </Tooltip>
          <Typography component="h1" variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t("workspace.title")}
          </Typography>
        </Stack>
        <ToggleButtonGroup
          value={mode}
          exclusive
          size="small"
          aria-label={t("workspace.mode")}
          onChange={(_, next: typeof mode | null) => next && setMode(next)}
          sx={{ "& .MuiToggleButton-root": { gap: 0.75, px: 1.25, py: 0.75, textTransform: "none" } }}
        >
          <ToggleButton value="assemble">
            <DashboardCustomizeOutlined fontSize="small" />
            {t("workspace.assemble")}
          </ToggleButton>
          <ToggleButton value="slice">
            <CallSplitOutlined fontSize="small" />
            {t("workspace.slice")}
          </ToggleButton>
        </ToggleButtonGroup>
        <Stack
          direction="row"
          spacing={1}
          sx={{ justifyContent: "flex-end", alignItems: "center", minWidth: 0 }}
        >
          <Chip label={t("workspace.demo")} variant="outlined" size="small" />
          <Tooltip title={t(inspectorLabel)}>
            <IconButton
              aria-label={t(inspectorLabel)}
              aria-expanded={inspectorOpen}
              aria-controls="workspace-inspector"
              onClick={() => setInspectorOpen(!inspectorOpen)}
            >
              <VerticalSplitOutlined sx={{ transform: "scaleX(-1)" }} />
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: `${libraryOpen ? "clamp(194px, 21vw, 276px)" : ""} minmax(0, 1fr) ${inspectorOpen ? "clamp(209px, 22vw, 284px)" : ""}`,
          minHeight: 0,
        }}
      >
        <LibraryPane
          open={libraryOpen}
          shelf={shelf}
          material={slicing ? "source" : material}
          composition={slicing ? undefined : composition}
          thumbnails={thumbnails}
          onShelf={setShelf}
          onMaterial={selectMaterial}
          onComposition={selectComposition}
        />
        <WorkspaceCanvas
          image={slicing ? images.source : assembled}
          title={slicing ? materialNames.source : compositionNames[composition]}
          mode={mode}
          areas={slicing ? areas : frames}
          active={slicing ? areaId : frameId}
          onSelect={selectRegion}
        />
        {focus && (
          <InspectorPane
            open={inspectorOpen}
            mode={mode}
            focus={focus}
            frameMaterial={frame?.material}
            selectedMaterial={material}
            materialPreview={material && thumbnails[material]}
            onFill={fillSelected}
            onSlice={() => setMode("slice")}
            onSplit={(axis) => area && setAreas((current) => splitArea(current, area, axis))}
            onPreview={() => setPreviewOpen(true)}
          />
        )}
      </Box>
      {previewOpen && (
        <SlicePreview source={images.source} areas={areas} onClose={() => setPreviewOpen(false)} />
      )}
    </Box>
  );
}
