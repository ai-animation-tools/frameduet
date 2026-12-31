// Единственная точка импорта сгенерированных привязок Wails и рантайма. Длинные пути
// пакетов Go живут только здесь; остальной код берёт привязки через DataSource.
export {
  AppService,
  ExportService,
  LayoutService,
  LibraryService,
  ProjectService,
  SettingsService,
} from "../../bindings/github.com/ai-animation-tools/frameduet/internal/app";
export type {
  Crash,
  Dirs,
  FrontendError,
  Info,
  ImportResult,
  LibraryItem,
  PNGExportLabels,
  PNGExportResult,
  ProjectSave,
  ProjectView,
  SettingsView,
} from "../../bindings/github.com/ai-animation-tools/frameduet/internal/app";
export type { Template as NativeLayout } from "../../bindings/github.com/ai-animation-tools/frameduet/internal/layouts";
export type { Settings, UI } from "../../bindings/github.com/ai-animation-tools/frameduet/internal/settings";
export { UpdatesService } from "../../bindings/github.com/yarkovaleksei/go-desktop-kit/wailsx";
export {
  Format as UpdateFormat,
  Install as UpdateInstall,
  State as UpdateState,
} from "../../bindings/github.com/yarkovaleksei/go-desktop-kit/updater";
export type {
  Failure,
  Status as UpdateStatus,
} from "../../bindings/github.com/yarkovaleksei/go-desktop-kit/updater";
// Модуль событий заодно регистрирует в рантайме создание данных событий.
export {
  LibraryImported,
  ProjectClosing,
  ProjectOpenRequested,
  SettingsChanged,
  UpdateStatus as UpdateStatusEvent,
} from "../../bindings/events";
export { Browser, Clipboard, Events } from "@wailsio/runtime";
