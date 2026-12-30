import { Box, CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { createRoot } from "react-dom/client";
import { EditorFixture } from "./EditorFixture.js";

const params = new URLSearchParams(location.search);
const language = params.get("lang") === "ru" ? "ru" : "en";
const mode = params.get("theme") === "dark" ? "dark" : "light";
document.documentElement.lang = language;
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={createTheme({ palette: { mode } })}>
    <CssBaseline />
    <Box sx={{ p: 2 }}>
      <EditorFixture language={language} />
    </Box>
  </ThemeProvider>,
);
