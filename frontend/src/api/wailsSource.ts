// DataSource поверх привязок Wails: используется в окне приложения.
import { AppService, Browser, Clipboard, LibraryService, SettingsService, UpdatesService } from "./bindings";
import { call } from "./errors";
import { onLibraryImported, onSettingsChanged, onUpdateStatus } from "./events";
import { importResult, type DataSource } from "./source";

export const wailsSource: DataSource = {
  info: () => call(() => AppService.Info()),
  frontendReady: () => call(() => AppService.FrontendReady()),
  previousCrash: () => call(() => AppService.PreviousCrash()),
  reportError: (r) => call(() => AppService.ReportFrontendError(r)),
  openLogFolder: () => call(() => AppService.OpenLogFolder()),

  pickImages: (title, filter) => call(() => LibraryService.PickImages(title, filter)).then(importResult),
  onLibraryImported,

  getSettings: () => call(() => SettingsService.Get()),
  saveSettings: (s) => call(() => SettingsService.Save(s)),

  updateStatus: () => call(() => UpdatesService.Status()),
  checkUpdate: () => call(() => UpdatesService.Check()),
  downloadUpdate: () => call(() => UpdatesService.Download()),
  cancelUpdate: () => call(() => UpdatesService.Cancel()),
  installUpdate: () => call(() => UpdatesService.Install()),

  openURL: (url) => call(() => Browser.OpenURL(url)),
  copyText: (text) => call(() => Clipboard.SetText(text)),

  onUpdateStatus,
  onSettingsChanged,
};
