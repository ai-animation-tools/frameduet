import { Button, Paper, Stack, TextField, useTheme } from "@mui/material";
import { useEffect, useState } from "react";
import { Editor, type EditorProps } from "../src/index.js";

const labels = {
  ru: { panel: "Панель оболочки", input: "Имя", theme: "Сменить тему редактора" },
  en: { panel: "Host panel", input: "Name", theme: "Switch editor theme" },
};

const layout = {
  frame: { x: 40, y: 30, width: 80, height: 80 },
  crop: { x: 20, y: 10, width: 80, height: 80 },
};

function original() {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 200;
  const context = canvas.getContext("2d")!;
  ["#e21818", "#16b74c", "#2347d4", "#eed935", "#d34078", "#5426a1"].forEach((color, index) => {
    context.fillStyle = color;
    context.fillRect((index % 3) * 100, Math.floor(index / 3) * 100, 100, 100);
  });
  context.fillStyle = "#23dcdf";
  context.fillRect(104, 14, 3, 5);
  context.fillStyle = "#df168f";
  context.fillRect(38, 64, 5, 3);
  context.clearRect(35, 35, 10, 10);

  const image = new Image();
  image.src = canvas.toDataURL();
  return image.decode().then(() => image);
}

function download(png: Blob | null) {
  if (!png) throw new Error("Пустой PNG");
  const link = document.createElement("a");
  const url = URL.createObjectURL(png);
  link.href = url;
  link.download = "composition.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Стенд сквозного теста. Собственное оформление редактора меняется независимо от MUI оболочки. */
export function EditorFixture({ language }: { language: EditorProps["language"] }) {
  const theme = useTheme();
  const [mode, setMode] = useState(theme.palette.mode);
  const [image, setImage] = useState<HTMLImageElement>();
  const t = (key: keyof (typeof labels)["ru"]) => labels[language][key];
  useEffect(() => {
    void original().then(setImage);
  }, []);

  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "flex-start" }}>
      <Paper component="section" aria-label={t("panel")} sx={{ p: 2 }}>
        <Stack spacing={2}>
          <TextField label={t("input")} />
          <Button onClick={() => setMode((before) => (before === "dark" ? "light" : "dark"))}>
            {t("theme")}
          </Button>
        </Stack>
      </Paper>
      {image && (
        <Editor
          image={image}
          size={{ width: 320, height: 220 }}
          initialLayout={layout}
          language={language}
          theme={
            mode === "dark"
              ? { background: "#15181d", outline: "#92b4fd" }
              : { background: "#edf1f8", outline: "#204785" }
          }
          onExport={download}
        />
      )}
    </Stack>
  );
}
