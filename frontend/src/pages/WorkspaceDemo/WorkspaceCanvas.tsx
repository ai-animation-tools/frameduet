import AddOutlined from "@mui/icons-material/AddOutlined";
import { alpha, Box, ButtonBase, Stack, Typography, useTheme } from "@mui/material";
import { EditorCanvas } from "../../../editor/src/Editor";
import { useI18n, type MessageKey } from "../../i18n";
import { sheetSize, wholeSheet, type Frame } from "./demoData";

const layout = { frame: wholeSheet, crop: wholeSheet };

interface Props {
  image: HTMLCanvasElement;
  title: MessageKey;
  mode: "assemble" | "slice";
  areas: Frame[];
  active: number;
  onSelect: (id: number) => void;
}

export function WorkspaceCanvas({ image, title, mode, areas, active, onSelect }: Props) {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const slicing = mode === "slice";

  return (
    <Box
      component="section"
      aria-label={t("workspace.canvas")}
      sx={{ minWidth: 0, minHeight: 0, display: "grid", gridTemplateRows: "minmax(0, 1fr) auto" }}
    >
      <Box
        sx={{
          minHeight: 0,
          minWidth: 0,
          p: 2,
          display: "flex",
          bgcolor: "background.default",
          backgroundImage: `radial-gradient(circle, ${alpha(theme.palette.text.secondary, 0.18)} 1px, transparent 1px)`,
          backgroundSize: "16px 16px",
        }}
      >
        <Box sx={{ flex: 1, containerType: "size", display: "grid", placeItems: "center" }}>
          <Box
            sx={{
              position: "relative",
              width: `min(100cqw, calc(100cqh * ${sheetSize.width / sheetSize.height}))`,
              outline: "1px solid",
              outlineColor: "divider",
            }}
          >
            <EditorCanvas
              image={image}
              size={sheetSize}
              layout={layout}
              theme={{ background: theme.palette.background.paper, outline: theme.palette.primary.main }}
              language={lang}
            />
            {areas.map((area) => {
              const empty = !slicing && !area.material;
              const selected = area.id === active;
              const label = t(slicing ? "workspace.area" : "workspace.frame", { number: area.id });
              return (
                <ButtonBase
                  key={area.id}
                  aria-label={empty ? t("workspace.emptyFrame", { number: area.id }) : label}
                  aria-pressed={selected}
                  onClick={() => onSelect(area.id)}
                  sx={{
                    position: "absolute",
                    left: `${(100 * area.x) / sheetSize.width}%`,
                    top: `${(100 * area.y) / sheetSize.height}%`,
                    width: `${(100 * area.width) / sheetSize.width}%`,
                    height: `${(100 * area.height) / sheetSize.height}%`,
                    border: "1px solid",
                    borderStyle: empty ? "dashed" : "solid",
                    borderColor: slicing ? "background.paper" : "transparent",
                    overflow: "hidden",
                    ...(empty && {
                      bgcolor: "background.paper",
                      color: "text.secondary",
                      borderColor: "text.secondary",
                      backgroundImage: `repeating-linear-gradient(135deg, transparent 0 7px, ${alpha(theme.palette.text.secondary, 0.06)} 7px 8px)`,
                    }),
                    ...(selected && {
                      zIndex: 1,
                      border: "2px solid",
                      borderColor: "primary.main",
                      boxShadow: `inset 0 0 0 1px ${theme.palette.background.paper}`,
                    }),
                    "&:hover": { borderColor: "primary.main" },
                    "&.Mui-focusVisible": {
                      zIndex: 2,
                      outline: "2px solid",
                      outlineColor: "primary.main",
                      outlineOffset: 2,
                    },
                    "@container (max-width: 400px)": {
                      "& [data-frame-text]": { display: "none" },
                    },
                  }}
                >
                  <Typography
                    component="span"
                    variant="caption"
                    sx={{
                      position: "absolute",
                      top: 0.25,
                      left: 0.25,
                      px: 0.5,
                      borderRadius: 0.5,
                      bgcolor: selected ? "primary.main" : "background.paper",
                      color: selected ? "primary.contrastText" : "text.primary",
                      fontFamily: theme.app.monoFontFamily,
                      lineHeight: 1.5,
                    }}
                  >
                    {area.id}
                  </Typography>
                  {empty && (
                    <Stack component="span" spacing={0.25} sx={{ alignItems: "center", p: 0.5 }}>
                      <AddOutlined fontSize="small" />
                      <Typography data-frame-text component="span" variant="caption" sx={{ lineHeight: 1.1 }}>
                        {t("workspace.empty")}
                      </Typography>
                    </Stack>
                  )}
                </ButtonBase>
              );
            })}
          </Box>
        </Box>
      </Box>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          px: 1.5,
          py: 0.75,
          borderTop: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Typography variant="caption" sx={{ fontWeight: 700 }}>
          {t(title)}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontFamily: theme.app.monoFontFamily, whiteSpace: "nowrap" }}
        >
          {t("workspace.dimensions", sheetSize)}
        </Typography>
      </Stack>
    </Box>
  );
}
