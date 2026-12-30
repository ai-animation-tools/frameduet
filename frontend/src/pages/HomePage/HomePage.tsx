import { useTheme } from "@mui/material/styles";
import { Workspace } from "../../../editor/src";
import { AppError } from "../../api";
import { useI18n } from "../../i18n";
import { useApp } from "../../store/context";
import { useLang } from "../../store/selectors";

const nativeDropTarget = { id: "library-file-drop", "data-file-drop-target": true };

/** Рабочее пространство редактора с документом, открытым в текущем сеансе. */
export function HomePage() {
  const language = useLang();
  const { t } = useI18n();
  const { app: theme } = useTheme();
  const document = useApp((s) => s.document);
  const library = useApp((s) => s.library);
  const importing = useApp((s) => s.importing);
  const pickImages = useApp((s) => s.pickImages);
  const dropImages = useApp((s) => s.dropImages);
  const showError = useApp((s) => s.showError);

  return (
    <Workspace
      document={document}
      language={language}
      theme={theme}
      library={{
        busy: importing,
        imageSource: (id) => {
          const item = library.get(id);
          return (
            item && {
              url: item.url,
              orientation: item.mediaType === "image/jpeg" ? "from-image" : "none",
            }
          );
        },
        onPick: () => void pickImages(t("library.picker.title"), t("library.picker.filter")),
        onDropFiles: dropImages,
        onImageError: (name) => showError(new AppError("library.read-failed", { name })),
        dropTargetProps: dropImages ? undefined : nativeDropTarget,
      }}
    />
  );
}
