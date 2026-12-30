import CollectionsOutlined from "@mui/icons-material/CollectionsOutlined";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import ExpandMore from "@mui/icons-material/ExpandMore";
import FolderOpenOutlined from "@mui/icons-material/FolderOpenOutlined";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import { alpha, Box, ButtonBase, Divider, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { useState } from "react";
import { useI18n, type MessageKey } from "../../i18n";
import {
  compositionNames,
  materialNames,
  shelves,
  type Composition,
  type Material,
  type Shelf,
} from "./demoData";

const shelfNames: Record<Shelf, MessageKey> = {
  expedition: "workspace.shelf.expedition",
  landscapes: "workspace.shelf.landscapes",
  facilities: "workspace.shelf.facilities",
};

interface Props {
  open: boolean;
  shelf: Shelf;
  material: Material | undefined;
  composition: Composition | undefined;
  thumbnails: Record<Material, string>;
  onShelf: (shelf: Shelf) => void;
  onMaterial: (material: Material) => void;
  onComposition: (composition: Composition) => void;
}

const selection = {
  justifyContent: "flex-start",
  borderRadius: 1,
  textAlign: "left",
  color: "text.primary",
  "&:hover": { bgcolor: "action.hover" },
  "&[aria-pressed=true]": { bgcolor: "action.selected" },
  "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
} as const;

export function LibraryPane({
  open,
  shelf,
  material,
  composition,
  thumbnails,
  onShelf,
  onMaterial,
  onComposition,
}: Props) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(true);
  const items = shelves[shelf];

  function collection(id: Shelf) {
    return (
      <ButtonBase
        onClick={() => onShelf(id)}
        aria-pressed={id === shelf}
        sx={{ ...selection, flex: 1, px: 0.75, py: 0.5, gap: 0.75, minWidth: 0 }}
      >
        {id === "expedition" ? (
          <FolderOpenOutlined fontSize="small" color="action" />
        ) : (
          <FolderOutlined fontSize="small" color="action" />
        )}
        <Typography variant="body2" component="span" sx={{ fontWeight: id === shelf ? 700 : 400 }}>
          {t(shelfNames[id])}
        </Typography>
      </ButtonBase>
    );
  }

  return (
    <Box
      component="aside"
      id="workspace-library"
      hidden={!open}
      aria-label={t("workspace.library")}
      sx={{
        bgcolor: "background.paper",
        borderRight: 1,
        borderColor: "divider",
        minHeight: 0,
        overflowY: "auto",
        scrollbarWidth: "thin",
        scrollbarColor: (theme) => `${alpha(theme.palette.text.secondary, 0.45)} transparent`,
      }}
    >
      <Stack spacing={1} sx={{ p: 1.5 }}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
          <CollectionsOutlined fontSize="small" color="action" />
          <Typography variant="subtitle2" component="h2">
            {t("workspace.library")}
          </Typography>
        </Stack>
        <Box component="nav" aria-label={t("workspace.collections")}>
          <Stack direction="row" spacing={0.25}>
            <Tooltip title={t(expanded ? "workspace.collapseCollections" : "workspace.expandCollections")}>
              <IconButton
                size="small"
                aria-label={t(expanded ? "workspace.collapseCollections" : "workspace.expandCollections")}
                aria-expanded={expanded}
                aria-controls="workspace-shelves"
                onClick={() => setExpanded(!expanded)}
              >
                <ExpandMore fontSize="small" sx={{ rotate: expanded ? "none" : "-90deg" }} />
              </IconButton>
            </Tooltip>
            {collection("expedition")}
          </Stack>
          <Stack
            id="workspace-shelves"
            spacing={0.125}
            sx={{
              display: expanded ? "flex" : "none",
              ml: 3.5,
              pl: 0.5,
              borderLeft: 1,
              borderColor: "divider",
            }}
          >
            {collection("landscapes")}
            {collection("facilities")}
          </Stack>
        </Box>

        <Divider />
        <Box>
          <Typography component="h2" variant="subtitle2" sx={{ mb: 0.75 }}>
            {t("workspace.compositions")}
          </Typography>
          <Stack spacing={0.25}>
            {items.compositions.map((id) => (
              <ButtonBase
                key={id}
                aria-pressed={id === composition}
                onClick={() => onComposition(id)}
                sx={{ ...selection, px: 0.75, py: 0.5, gap: 0.75 }}
              >
                <DescriptionOutlined fontSize="small" color="action" />
                <Typography variant="body2" component="span">
                  {t(compositionNames[id])}
                </Typography>
              </ButtonBase>
            ))}
          </Stack>
        </Box>

        <Divider />
        <Box>
          <Typography component="h2" variant="subtitle2" sx={{ mb: 0.75 }}>
            {t("workspace.materials")}
          </Typography>
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 0.75 }}>
            {items.materials.map((id) => (
              <ButtonBase
                key={id}
                aria-pressed={id === material}
                onClick={() => onMaterial(id)}
                sx={{
                  ...selection,
                  alignItems: "stretch",
                  flexDirection: "column",
                  border: 1,
                  borderColor: "divider",
                  overflow: "hidden",
                  "&[aria-pressed=true]": { borderColor: "primary.main", bgcolor: "action.selected" },
                }}
              >
                <Box
                  component="img"
                  src={thumbnails[id]}
                  alt=""
                  sx={{ width: "100%", aspectRatio: "2 / 1", objectFit: "cover" }}
                />
                <Typography
                  variant="caption"
                  component="span"
                  sx={{ px: 0.5, py: 0.5, lineHeight: 1.2, overflowWrap: "anywhere" }}
                >
                  {t(materialNames[id])}
                </Typography>
              </ButtonBase>
            ))}
          </Box>
        </Box>
      </Stack>
    </Box>
  );
}
