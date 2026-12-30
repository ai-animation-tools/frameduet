import { useTheme } from "@mui/material/styles";
import { useState } from "react";
import { DocumentEditor, documentFormatVersion, Workspace } from "../../../editor/src";
import { useLang } from "../../store/selectors";

/** Рабочее пространство редактора с документом, открытым в текущем сеансе. */
export function HomePage() {
  const language = useLang();
  const { app: theme } = useTheme();
  const [editor] = useState(
    () =>
      new DocumentEditor({
        formatVersion: documentFormatVersion,
        originals: [],
        fragments: [],
        compositions: [],
        collections: [],
      }),
  );
  return <Workspace document={editor.document} language={language} theme={theme} />;
}
