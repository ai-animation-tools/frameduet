// Корень интерфейса: словарь и тема из настроек, граница ошибок и маршруты.
import { CssBaseline, ThemeProvider } from "@mui/material";
import { useEffect, useRef } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { ProjectDialogs } from "../components/ProjectCommands";
import type { DataSource } from "../api";
import { I18nProvider } from "../i18n";
import { HomePage } from "../pages/HomePage";
import { SettingsPage } from "../pages/SettingsPage";
import type { AppStore } from "../store/appStore";
import { AppStoreProvider, useApp } from "../store/context";
import { useAppTheme, useLang } from "../store/selectors";
import { ErrorBoundary } from "./ErrorBoundary";
import { Shell } from "./Shell";

/** Сообщает Go, что первый экран с загруженными данными отрисован (для smoke — успех). */
function ReportReady({ source }: { source: DataSource }) {
  const ready = useApp((s) => s.ready);
  const showError = useApp((s) => s.showError);
  const sent = useRef(false);
  useEffect(() => {
    if (!ready || sent.current) return;
    sent.current = true;
    source.frontendReady().catch(showError);
  }, [ready, source, showError]);
  return null;
}

function Themed({ source }: { source: DataSource }) {
  const lang = useLang();
  const theme = useAppTheme();
  const reportError = useApp((s) => s.reportError);
  return (
    <I18nProvider lang={lang}>
      <ThemeProvider theme={theme}>
        <CssBaseline enableColorScheme />
        <ErrorBoundary onError={(r) => void reportError(r)}>
          <HashRouter>
            <Shell workspace={<HomePage />}>
              <Routes>
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Shell>
            <ProjectDialogs />
          </HashRouter>
          <ReportReady source={source} />
        </ErrorBoundary>
      </ThemeProvider>
    </I18nProvider>
  );
}

/** Интерфейс приложения поверх стора store и источника source. */
export function App({ source, store }: { source: DataSource; store: AppStore }) {
  return (
    <AppStoreProvider store={store}>
      <Themed source={source} />
    </AppStoreProvider>
  );
}
