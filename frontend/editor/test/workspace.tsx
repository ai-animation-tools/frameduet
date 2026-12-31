import { Box, Button, CssBaseline, TextField, ThemeProvider, createTheme } from "@mui/material";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DocumentEditor, emptyDocument, Workspace, type SheetExportContext } from "../src/index.js";

const params = new URLSearchParams(location.search);
const language = params.get("lang") === "ru" ? "ru" : "en";
const mode = params.get("theme") === "dark" ? "dark" : "light";
const theme = createTheme({ palette: { mode } });
const labels =
  language === "ru"
    ? { panel: "Внешняя оболочка", name: "Имя", hide: "Скрыть редактор", show: "Открыть редактор" }
    : { panel: "External host", name: "Name", hide: "Hide editor", show: "Show editor" };

function savePNG(png: Blob, name: string) {
  const url = URL.createObjectURL(png);
  const download = document.createElement("a");
  download.href = url;
  download.download = name;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExternalHost() {
  const [editor] = useState(() => new DocumentEditor(emptyDocument()));
  const [snapshot, setSnapshot] = useState(editor.document);
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [lastExport, setLastExport] = useState<SheetExportContext>();
  const [images] = useState(() => new Map<string, { url: string }>());
  const picker = useRef<HTMLInputElement>(null);

  async function importPNG(file: File) {
    setBusy(true);
    setProblem("");
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      const id = crypto.randomUUID();
      images.set(id, { url: URL.createObjectURL(file) });
      editor.apply((current) => ({
        ...current,
        originals: [
          ...current.originals,
          { id, name: file.name, path: `originals/${id}.png`, width, height },
        ],
      }));
      setSnapshot(editor.document);
    } catch (error) {
      setProblem(String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column" }}>
      <Box component="section" aria-label={labels.panel} sx={{ display: "flex", gap: 2, p: 1 }}>
        <TextField label={labels.name} size="small" />
        <Button onClick={() => setActive(!active)}>{active ? labels.hide : labels.show}</Button>
        <input
          ref={picker}
          type="file"
          accept="image/png"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void importPNG(file);
          }}
        />
        {problem && <div role="alert">{problem}</div>}
        <output hidden data-sheet-export={lastExport && JSON.stringify(lastExport)} />
      </Box>
      <div hidden={!active} style={{ position: "relative", flex: 1, minHeight: 0 }}>
        <Workspace
          active={active}
          document={snapshot}
          language={language}
          theme={{
            bg: theme.palette.background.default,
            paper: theme.palette.background.paper,
            line: theme.palette.divider,
            text: theme.palette.text.primary,
            muted: theme.palette.text.secondary,
            primary: theme.palette.primary.main,
            onPrimary: theme.palette.primary.contrastText,
          }}
          editing={{
            apply: (change) => {
              if (editor.apply(change)) setSnapshot(editor.document);
            },
            undo: () => {
              if (editor.undo()) setSnapshot(editor.document);
            },
            redo: () => {
              if (editor.redo()) setSnapshot(editor.document);
            },
            canUndo: editor.canUndo,
            canRedo: editor.canRedo,
            output: {
              savePNG: async (png, context) => {
                setLastExport(context);
                savePNG(png, "Workspace.png");
              },
            },
            sliceOutput: {
              savePNGs: async (files) => {
                for (const { png, name } of files) savePNG(png, name);
                return { canceled: false, written: files.map(({ name }) => name), failed: [] };
              },
            },
          }}
          library={{
            imageSource: (id) => images.get(id),
            busy,
            onImageError: setProblem,
            onPick: () => picker.current?.click(),
          }}
        />
      </div>
    </Box>
  );
}

document.documentElement.lang = language;
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <ExternalHost />
  </ThemeProvider>,
);
