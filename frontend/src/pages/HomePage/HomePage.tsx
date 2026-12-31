import { useCallback } from "react";
import { useLocation } from "react-router-dom";
import { Box } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { Workspace } from "../../../editor/src";
import { AppError } from "../../api";
import { WorkspaceShellMenus } from "../../app/Shell";
import { useOpenProjectCommand } from "../../components/ProjectCommands";
import { errorText, useI18n } from "../../i18n";
import { useApp } from "../../store/context";
import { useLang } from "../../store/selectors";

const nativeDropTarget = { id: "library-file-drop", "data-file-drop-target": true };

/** Рабочее пространство редактора с документом, открытым в текущем сеансе. */
export function HomePage() {
  const { pathname } = useLocation();
  const language = useLang();
  const { t } = useI18n();
  const { app: theme } = useTheme();
  const active = pathname === "/";
  const openProject = useOpenProjectCommand();
  const showHints = useApp((s) => !s.settings.ui.hideHints);
  const generation = useApp((s) => s.documentGeneration);
  const blocked = useApp((s) => !s.ready || s.projectBusy || s.recoveryAvailable || s.projectPrompt !== null);
  const document = useApp((s) => s.document);
  const library = useApp((s) => s.library);
  const importing = useApp((s) => s.importing);
  const pickImages = useApp((s) => s.pickImages);
  const dropImages = useApp((s) => s.dropImages);
  const showError = useApp((s) => s.showError);
  const apply = useApp((s) => s.applyDocument);
  const undo = useApp((s) => s.undoDocument);
  const redo = useApp((s) => s.redoDocument);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const layouts = useApp((s) => s.layouts);
  const addLayout = useApp((s) => s.addLayout);
  const renameLayout = useApp((s) => s.renameLayout);
  const deleteLayout = useApp((s) => s.deleteLayout);
  const savePNG = useApp((s) => s.savePNG);
  const savePNGs = useApp((s) => s.savePNGs);
  const imageSource = useCallback(
    (id: string) => {
      const item = library.get(id);
      return (
        item && {
          url: item.url,
          fingerprint: item.fingerprint,
          orientation: item.mediaType === "image/jpeg" ? ("from-image" as const) : ("none" as const),
        }
      );
    },
    [library],
  );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <Box inert={blocked} sx={{ flex: 1, minHeight: 0 }}>
        <Workspace
          key={generation}
          active={active && !blocked}
          menuBar={WorkspaceShellMenus}
          openProject={openProject}
          showHints={showHints}
          desktopHelp
          document={document}
          language={language}
          theme={theme}
          editing={{
            apply,
            undo,
            redo,
            canUndo,
            canRedo,
            layouts: { items: layouts, add: addLayout, rename: renameLayout, remove: deleteLayout },
            output: { savePNG: (png) => savePNG(png, t("export.picker.title"), t("export.picker.filename")) },
            sliceOutput: {
              savePNGs: (files) =>
                savePNGs(files, {
                  title: t("export.regions.title"),
                  conflict: t("export.regions.conflict"),
                  replace: t("export.regions.replace"),
                  cancel: t("project.cancel"),
                }),
              failureText: (code) => errorText(t, { code }),
            },
          }}
          library={{
            busy: importing,
            imageSource,
            onPick: () => void pickImages(t("library.picker.title"), t("library.picker.filter")),
            onDropFiles: dropImages,
            onImageError: (name) => showError(new AppError("library.read-failed", { name })),
            dropTargetProps: dropImages ? undefined : nativeDropTarget,
          }}
        />
      </Box>
    </Box>
  );
}
