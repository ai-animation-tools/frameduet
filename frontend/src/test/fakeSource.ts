// DataSource для тестов: каждый метод — vi.fn с поведением по умолчанию поверх
// состояния в памяти, события отправляет сам тест через emit*.
import { emptyDocument, type NamedLayout } from "../../editor/src";
import { vi } from "vitest";
import {
  AppError,
  UpdateFormat,
  UpdateState,
  type Crash,
  type DataSource,
  type Info,
  type ImportResult,
  type Settings,
  type SettingsView,
  type UpdateStatus,
} from "../api";
import { defaultSettings } from "../store/appStore";

export const fakeInfo: Info = {
  name: "FrameDuet",
  version: "v1.0.0",
  format: UpdateFormat.FormatDeb,
  os: "linux",
  arch: "amd64",
  dirs: { config: "/c", data: "/d", cache: "/k", logs: "/l" },
};

export const statusOf = (s: Partial<UpdateStatus> & { revision: number }): UpdateStatus => ({
  state: UpdateState.StateIdle,
  current: "v1.0.0",
  format: UpdateFormat.FormatDeb,
  ...s,
});

/** Источник с данными по умолчанию; init — начальные значения. */
export function createFakeSource(
  init: {
    info?: Partial<Info>;
    settings?: Settings;
    broken?: boolean;
    crash?: Crash | null;
    update?: UpdateStatus;
  } = {},
) {
  let layouts: readonly NamedLayout[] = [];
  let layoutId = 1;
  let settings: Settings = structuredClone(init.settings ?? defaultSettings);
  const broken = init.broken ?? false;
  const update = new Set<(s: UpdateStatus) => void>();
  const imported = new Set<(result: ImportResult) => void>();
  const closing = new Set<(v: undefined) => void>();
  const openRequested = new Set<(v: undefined) => void>();
  const changed = new Set<(s: Settings) => void>();
  const view = (): SettingsView => ({ settings: structuredClone(settings), broken });
  const sub =
    <T>(set: Set<(v: T) => void>) =>
    (cb: (v: T) => void) => {
      set.add(cb);
      return () => {
        set.delete(cb);
      };
    };

  const source = {
    info: vi.fn(async () => ({ ...fakeInfo, ...init.info })),
    frontendReady: vi.fn(async () => {}),
    previousCrash: vi.fn(async (): Promise<Crash | null> => init.crash ?? null),
    reportError: vi.fn(async () => {}),
    openLogFolder: vi.fn(async () => {}),
    pickImages: vi.fn<DataSource["pickImages"]>(async () => ({ accepted: [], rejected: [], generation: 0 })),
    onLibraryImported: vi.fn(sub(imported)),
    libraryDropApplied: vi.fn<DataSource["libraryDropApplied"]>(async () => false),
    openProject: vi.fn<DataSource["openProject"]>(async () => null),
    hasRequestedOpen: vi.fn<DataSource["hasRequestedOpen"]>(async () => false),
    resolveRequestedOpen: vi.fn<DataSource["resolveRequestedOpen"]>(async () => null),
    onProjectOpenRequested: vi.fn(sub(openRequested)),
    newProject: vi.fn<DataSource["newProject"]>(async () => ({
      document: emptyDocument(),
      generation: 1,
      path: "",
      originals: [],
    })),
    saveProject: vi.fn<DataSource["saveProject"]>(async () => ({
      path: "/project/project.frameduet",
      recoveryFailed: false,
    })),
    hasProjectDraft: vi.fn(async () => false),
    writeProjectDraft: vi.fn<DataSource["writeProjectDraft"]>(async () => {}),
    recoverProject: vi.fn<DataSource["recoverProject"]>(async () => ({
      document: emptyDocument(),
      generation: 1,
      path: "",
      originals: [],
    })),
    discardProjectDraft: vi.fn<DataSource["discardProjectDraft"]>(async () => {}),
    closeProject: vi.fn<DataSource["closeProject"]>(async () => {}),
    onProjectClosing: vi.fn(sub(closing)),
    savePNG: vi.fn<DataSource["savePNG"]>(async () => {}),
    savePNGs: vi.fn<DataSource["savePNGs"]>(async (files) => ({
      canceled: false,
      written: files.map(({ name }) => name),
      failed: [],
    })),
    listLayouts: vi.fn<DataSource["listLayouts"]>(async () => layouts),
    addLayout: vi.fn<DataSource["addLayout"]>(async (name, geometry) => {
      const layout = { id: String(layoutId++), name, geometry };
      layouts = [...layouts, layout];
      return layout;
    }),
    renameLayout: vi.fn<DataSource["renameLayout"]>(async (id, name) => {
      const layout = layouts.find((entry) => entry.id === id);
      if (!layout) throw new AppError("layouts.missing");
      const renamed = { ...layout, name };
      layouts = layouts.map((entry) => (entry === layout ? renamed : entry));
      return renamed;
    }),
    deleteLayout: vi.fn<DataSource["deleteLayout"]>(async (id) => {
      layouts = layouts.filter((entry) => entry.id !== id);
    }),
    getSettings: vi.fn(async () => view()),
    saveSettings: vi.fn(async (s: Settings) => {
      settings = structuredClone(s);
      for (const cb of changed) cb(structuredClone(settings));
      return view();
    }),
    updateStatus: vi.fn(async () => init.update ?? statusOf({ revision: 1 })),
    checkUpdate: vi.fn(async () => statusOf({ revision: 2, state: UpdateState.StateChecking })),
    downloadUpdate: vi.fn(async () => statusOf({ revision: 3, state: UpdateState.StateDownloading })),
    cancelUpdate: vi.fn(async () => {}),
    installUpdate: vi.fn(async () => {}),
    openURL: vi.fn(async () => {}),
    copyText: vi.fn(async () => {}),
    onUpdateStatus: vi.fn(sub(update)),
    onSettingsChanged: vi.fn(sub(changed)),
  } satisfies DataSource;

  return {
    /** Источник: методы — vi.fn, их можно переопределять в тесте. */
    source,
    emitProjectClosing: () => closing.forEach((cb) => cb(undefined)),
    emitProjectOpenRequested: () => openRequested.forEach((cb) => cb(undefined)),
    emitImported: (result: ImportResult) => imported.forEach((cb) => cb(result)),
    emitUpdate: (s: UpdateStatus) => update.forEach((cb) => cb(s)),
    emitSettings: (s: Settings) => changed.forEach((cb) => cb(s)),
  };
}
