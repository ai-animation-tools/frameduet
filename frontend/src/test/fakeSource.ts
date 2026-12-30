// DataSource для тестов: каждый метод — vi.fn с поведением по умолчанию поверх
// состояния в памяти, события отправляет сам тест через emit*.
import { vi } from "vitest";
import {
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
  let settings: Settings = structuredClone(init.settings ?? defaultSettings);
  const broken = init.broken ?? false;
  const update = new Set<(s: UpdateStatus) => void>();
  const imported = new Set<(result: ImportResult) => void>();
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
    pickImages: vi.fn<DataSource["pickImages"]>(async () => ({ accepted: [], rejected: [] })),
    onLibraryImported: vi.fn(sub(imported)),
    savePNG: vi.fn<DataSource["savePNG"]>(async () => {}),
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
    emitImported: (result: ImportResult) => imported.forEach((cb) => cb(result)),
    emitUpdate: (s: UpdateStatus) => update.forEach((cb) => cb(s)),
    emitSettings: (s: Settings) => changed.forEach((cb) => cb(s)),
  };
}
