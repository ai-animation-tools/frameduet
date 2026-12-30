import CropLandscapeOutlined from "@mui/icons-material/CropLandscapeOutlined";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import SplitscreenOutlined from "@mui/icons-material/SplitscreenOutlined";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import ViewColumnOutlined from "@mui/icons-material/ViewColumnOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import {
  alpha,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import { useI18n } from "../../i18n";
import { thumbnail } from "./artwork";
import { materialNames, type Area, type Material, type SplitAxis } from "./demoData";

interface Props {
  open: boolean;
  mode: "assemble" | "slice";
  focus: Area;
  frameMaterial?: Material;
  selectedMaterial?: Material;
  materialPreview?: string;
  onFill: () => void;
  onSlice: () => void;
  onSplit: (axis: SplitAxis) => void;
  onPreview: () => void;
}

export function InspectorPane({
  open,
  mode,
  focus,
  frameMaterial,
  selectedMaterial,
  materialPreview,
  onFill,
  onSlice,
  onSplit,
  onPreview,
}: Props) {
  const { t } = useI18n();
  const slicing = mode === "slice";
  const label = t(slicing ? "workspace.area" : "workspace.frame", { number: focus.id });

  return (
    <Box
      component="aside"
      id="workspace-inspector"
      hidden={!open}
      aria-label={t("workspace.inspector")}
      sx={{
        bgcolor: "background.paper",
        borderLeft: 1,
        borderColor: "divider",
        minHeight: 0,
        overflowY: "auto",
        scrollbarWidth: "thin",
        scrollbarColor: (theme) => `${alpha(theme.palette.text.secondary, 0.45)} transparent`,
      }}
    >
      <Stack spacing={1.5} sx={{ p: 1.5 }}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
          <TuneOutlined fontSize="small" color="action" />
          <Typography variant="subtitle2" component="h2">
            {t("workspace.inspector")}
          </Typography>
        </Stack>
        <Stack
          spacing={0.75}
          sx={{ p: 1.25, border: 1, borderColor: "divider", borderRadius: 1, bgcolor: "background.default" }}
        >
          <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
            <CropLandscapeOutlined fontSize="small" color="primary" />
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {label}
            </Typography>
          </Stack>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontFamily: (theme) => theme.app.monoFontFamily }}
          >
            {t("workspace.dimensions", { width: focus.width, height: focus.height })}
          </Typography>
          {!slicing && (
            <Typography variant="body2">
              {frameMaterial
                ? t("workspace.filledWith", { material: t(materialNames[frameMaterial]) })
                : t("workspace.frameEmpty")}
            </Typography>
          )}
        </Stack>
        <Divider />
        {slicing ? (
          <Stack spacing={1}>
            <Typography variant="subtitle2" component="h2">
              {t("workspace.splitHeading")}
            </Typography>
            <Button
              variant="outlined"
              size="small"
              startIcon={<ViewColumnOutlined />}
              disabled={focus.width < 2}
              onClick={() => onSplit("width")}
            >
              {t("workspace.splitVertical")}
            </Button>
            <Button
              variant="outlined"
              size="small"
              startIcon={<SplitscreenOutlined />}
              disabled={focus.height < 2}
              onClick={() => onSplit("height")}
            >
              {t("workspace.splitHorizontal")}
            </Button>
            <Typography variant="caption" color="text.secondary">
              {t("workspace.sliceHelp")}
            </Typography>
            <Button variant="contained" size="small" startIcon={<VisibilityOutlined />} onClick={onPreview}>
              {t("workspace.preview")}
            </Button>
          </Stack>
        ) : (
          <Stack spacing={1}>
            <Typography variant="subtitle2" component="h2">
              {t("workspace.selectedMaterial")}
            </Typography>
            {selectedMaterial && (
              <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                <Box
                  component="img"
                  src={materialPreview}
                  alt=""
                  sx={{ width: 52, height: 36, borderRadius: 0.5, objectFit: "cover" }}
                />
                <Typography variant="body2">{t(materialNames[selectedMaterial])}</Typography>
              </Stack>
            )}
            <Button
              variant="contained"
              size="small"
              startIcon={<ImageOutlined />}
              disabled={!selectedMaterial || frameMaterial === selectedMaterial}
              onClick={onFill}
            >
              {t("workspace.place")}
            </Button>
            {!selectedMaterial && (
              <Typography variant="caption" color="text.secondary">
                {t("workspace.fillHelp")}
              </Typography>
            )}
            {selectedMaterial === "source" && (
              <Button variant="outlined" size="small" onClick={onSlice}>
                {t("workspace.openSheet")}
              </Button>
            )}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

interface PreviewProps {
  source: HTMLCanvasElement;
  areas: Area[];
  onClose: () => void;
}

export function SlicePreview({ source, areas, onClose }: PreviewProps) {
  const { t } = useI18n();
  return (
    <Dialog open={true} maxWidth="sm" fullWidth aria-labelledby="workspace-preview-title" onClose={onClose}>
      <DialogTitle id="workspace-preview-title">{t("workspace.preview")}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("workspace.previewNote")}
        </Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 1.5 }}>
          {areas.map((area) => (
            <Box
              key={area.id}
              component="figure"
              sx={{ m: 0, p: 1, border: 1, borderColor: "divider", borderRadius: 1 }}
            >
              <Box
                component="img"
                src={thumbnail(source, area)}
                alt={t("workspace.area", { number: area.id })}
                sx={{
                  display: "block",
                  width: "100%",
                  aspectRatio: "16 / 9",
                  objectFit: "contain",
                  bgcolor: "background.default",
                }}
              />
              <Typography component="figcaption" variant="caption" sx={{ mt: 0.75 }}>
                {t("workspace.previewSize", { number: area.id, width: area.width, height: area.height })}
              </Typography>
            </Box>
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} autoFocus>
          {t("workspace.close")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
