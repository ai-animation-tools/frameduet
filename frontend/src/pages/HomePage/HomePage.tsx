import { useCallback } from "react";
import { useLocation } from "react-router-dom";
import { useTheme } from "@mui/material/styles";
import { Workspace } from "../../../editor/src";
import { AppError } from "../../api";
import { useI18n } from "../../i18n";
import { useApp } from "../../store/context";
import { useLang } from "../../store/selectors";

const nativeDropTarget = { id: "library-file-drop", "data-file-drop-target": true };

/** Рабочее пространство редактора с документом, открытым в текущем сеансе. */
export function HomePage() {
  const { pathname } = useLocation();
  const language = useLang();
  const { t } = useI18n();
  const { app: theme } = useTheme();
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
  const savePNG = useApp((s) => s.savePNG);
  const imageSource = useCallback(
    (id: string) => {
      const item = library.get(id);
      return (
        item && {
          url: item.url,
          orientation: item.mediaType === "image/jpeg" ? ("from-image" as const) : ("none" as const),
        }
      );
    },
    [library],
  );

  return (
    <Workspace
      active={pathname === "/"}
      document={document}
      language={language}
      theme={theme}
      editing={{
        apply,
        undo,
        redo,
        canUndo,
        canRedo,
        output: { savePNG: (png) => savePNG(png, t("export.picker.title"), t("export.picker.filename")) },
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
  );
}
