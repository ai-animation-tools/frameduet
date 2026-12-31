// DataSource поверх привязок Wails: используется в окне приложения.
import {
  AppService,
  Browser,
  Clipboard,
  ExportService,
  LayoutService,
  LibraryService,
  ProjectService,
  SettingsService,
  UpdatesService,
} from "./bindings";
import { AppError, call } from "./errors";
import {
  onLibraryImported,
  onProjectClosing,
  onProjectOpenRequested,
  onSettingsChanged,
  onUpdateStatus,
} from "./events";
import { decodeDocument, encodeDocument, type NamedLayout } from "../../editor/src";
import type { NativeLayout, ProjectView as NativeProjectView } from "./bindings";
import { importResult, type DataSource, type ProjectView } from "./source";

function pngBytes(png: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result.slice(reader.result.indexOf(",") + 1));
      else reject(new Error("Не удалось прочитать PNG"));
    });
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(png);
  });
}

function projectView(view: NativeProjectView | null): ProjectView {
  if (!view) throw new AppError("project.open-failed");
  return {
    ...view,
    document: decodeDocument(JSON.stringify(view.document)),
    originals: view.originals ?? [],
  };
}

function namedLayout({ id, name, geometry }: NativeLayout): NamedLayout {
  return { id, name, geometry: { ...geometry, rectangles: geometry.rectangles ?? [] } };
}

export const wailsSource: DataSource = {
  info: () => call(() => AppService.Info()),
  frontendReady: () => call(() => AppService.FrontendReady()),
  previousCrash: () => call(() => AppService.PreviousCrash()),
  reportError: (r) => call(() => AppService.ReportFrontendError(r)),
  openLogFolder: () => call(() => AppService.OpenLogFolder()),

  pickImages: (title, filter) => call(() => LibraryService.PickImages(title, filter)).then(importResult),
  onLibraryImported,
  libraryDropApplied: () => call(() => ProjectService.LibraryDropApplied()),
  openProject: (title, filter) =>
    call(() => ProjectService.Open(title, filter)).then((view) => view && projectView(view)),
  hasRequestedOpen: () => call(() => ProjectService.HasRequestedOpen()),
  resolveRequestedOpen: (open) =>
    call(() => ProjectService.ResolveRequestedOpen(open)).then((view) => view && projectView(view)),
  onProjectOpenRequested,
  newProject: () => call(() => ProjectService.NewDocument()).then(projectView),
  saveProject: (generation, revision, doc, saveAs, title) =>
    call(() => ProjectService.Save(generation, revision, encodeDocument(doc), saveAs, title)),
  hasProjectDraft: () => call(() => ProjectService.HasDraft()),
  writeProjectDraft: (generation, revision, doc) =>
    call(() => ProjectService.WriteDraft(generation, revision, doc ? encodeDocument(doc) : "")),
  recoverProject: () => call(() => ProjectService.Recover()).then(projectView),
  discardProjectDraft: (generation, revision) =>
    call(() => ProjectService.DiscardDraft(generation, revision)),
  closeProject: (generation, revision, keepDraft) =>
    call(() => ProjectService.Close(generation, revision, keepDraft)),
  onProjectClosing,
  savePNG: (png, title, filename) =>
    call(async () => ExportService.SavePNG(await pngBytes(png), title, filename)),
  savePNGs: (files, labels) =>
    call(async () => {
      const inputs = [];
      for (const { name, png } of files) inputs.push({ name, data: await pngBytes(png) });
      const { canceled, written, failed } = await ExportService.SavePNGs(inputs, labels);
      return { canceled, written: written ?? [], failed: failed ?? [] };
    }),

  listLayouts: () => call(() => LayoutService.List()).then((items) => (items ?? []).map(namedLayout)),
  addLayout: (name, geometry) =>
    call(() => LayoutService.Add(name, { ...geometry, rectangles: [...geometry.rectangles] })).then(
      namedLayout,
    ),
  renameLayout: (id, name) => call(() => LayoutService.Rename(id, name)).then(namedLayout),
  deleteLayout: (id) => call(() => LayoutService.Delete(id)),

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
