// DataSource — всё, что интерфейсу нужно от Go. Реализации: wailsSource (привязки
// в окне) и mockSource (данные в памяти для браузера и сценариев Playwright).
// Каждый метод отклоняется только с AppError (см. errors.ts).
import type {
  LayoutGeometry,
  NamedLayout,
  ProjectDocument,
  SliceExportResult,
  SlicePNG,
} from "../../editor/src";
import type { Unsubscribe } from "./events";
import type {
  Crash,
  FrontendError,
  Info,
  PNGExportLabels,
  ImportResult as NativeImportResult,
  ProjectSave,
  ProjectView as NativeProjectView,
  Settings,
  SettingsView,
  UpdateStatus,
} from "./bindings";

export type { Unsubscribe } from "./events";
export type {
  Crash,
  Dirs,
  Failure,
  FrontendError,
  Info,
  LibraryItem,
  PNGExportLabels,
  Settings,
  SettingsView,
  UI,
  UpdateStatus,
} from "./bindings";
export { UpdateFormat, UpdateInstall, UpdateState } from "./bindings";

/** Результат импорта после нормализации массивов на границе Wails. */
export type ImportResult = {
  [K in keyof NativeImportResult]: NonNullable<NativeImportResult[K]>;
};

export function importResult({ accepted, rejected, generation }: NativeImportResult): ImportResult {
  return { accepted: accepted ?? [], rejected: rejected ?? [], generation };
}

/** Снимок проекта с доступом к оригиналам. */
export type ProjectView = Omit<NativeProjectView, "document" | "originals"> & {
  document: ProjectDocument;
  originals: NonNullable<NativeProjectView["originals"]>;
};

/** Значения настроек оформления; пустая строка — как в системе. Совпадают с internal/settings. */
export const Theme = { System: "", Light: "light", Dark: "dark" } as const;
export const Language = { System: "", RU: "ru", EN: "en" } as const;

/** Источник данных интерфейса. */
export interface DataSource {
  /** Название, версия, формат сборки, ОС и каталоги. */
  info(): Promise<Info>;
  /** Первый экран отрисован; в smoke-режиме это завершает проверку запуска. */
  frontendReady(): Promise<void>;
  /** Прошлый сеанс оборвался; null — завершился штатно. */
  previousCrash(): Promise<Crash | null>;
  /** Записать необработанную ошибку интерфейса в журнал Go. */
  reportError(r: FrontendError): Promise<void>;
  /** Открыть каталог журнала в файловом менеджере. */
  openLogFolder(): Promise<void>;

  /** Выбрать и принять оригиналы. При отмене оба списка результата пусты. */
  pickImages(title: string, filter: string): Promise<ImportResult>;
  /** Браузер принимает File, в нативном окне сброс обрабатывает Go. */
  dropImages?(files: File[]): Promise<ImportResult>;
  /** Освободить ресурсы документа, которыми владеет браузерный источник. */
  releaseLibrary?(): void;
  onLibraryImported(cb: (result: ImportResult) => void): Unsubscribe;
  /** Подтвердить обработку результата перетаскивания и проверить ожидающие запросы открытия. */
  libraryDropApplied(): Promise<boolean>;

  openProject(title: string, filter: string): Promise<ProjectView | null>;
  hasRequestedOpen(): Promise<boolean>;
  resolveRequestedOpen(open: boolean): Promise<ProjectView | null>;
  onProjectOpenRequested(cb: () => void): Unsubscribe;
  newProject(): Promise<ProjectView>;
  saveProject(
    generation: number,
    revision: number,
    doc: ProjectDocument,
    saveAs: boolean,
    title: string,
  ): Promise<ProjectSave>;
  hasProjectDraft(): Promise<boolean>;
  writeProjectDraft(generation: number, revision: number, doc: ProjectDocument | null): Promise<void>;
  recoverProject(): Promise<ProjectView>;
  discardProjectDraft(generation: number, revision: number): Promise<void>;
  closeProject(generation: number, revision: number, keepDraft: boolean): Promise<void>;
  onProjectClosing(cb: () => void): Unsubscribe;

  /** Экспортировать готовый PNG. Отмена выбора назначения завершается штатно. */
  savePNG(png: Blob, title: string, filename: string): Promise<void>;
  /** Сохранить вырезы отдельными файлами и сообщить итог по каждому PNG. */
  savePNGs(files: readonly SlicePNG[], labels: PNGExportLabels): Promise<SliceExportResult>;

  listLayouts(): Promise<readonly NamedLayout[]>;
  addLayout(name: string, geometry: LayoutGeometry): Promise<NamedLayout>;
  renameLayout(id: string, name: string): Promise<NamedLayout>;
  deleteLayout(id: string): Promise<void>;

  /** Текущие настройки и признак испорченного файла. */
  getSettings(): Promise<SettingsView>;
  /** Проверить и сохранить настройки; после сохранения приходит onSettingsChanged. */
  saveSettings(s: Settings): Promise<SettingsView>;

  /** Текущий статус обновления, без сети. */
  updateStatus(): Promise<UpdateStatus>;
  /** Спросить о последнем выпуске; ошибка — в поле error статуса. */
  checkUpdate(): Promise<UpdateStatus>;
  /** Начать скачивание в фоне; прогресс приходит в onUpdateStatus. */
  downloadUpdate(): Promise<UpdateStatus>;
  cancelUpdate(): Promise<void>;
  /** Поставить скачанный пакет; некоторые форматы закрывают приложение. */
  installUpdate(): Promise<void>;

  /** Открыть адрес в браузере системы (заметки к выпуску). */
  openURL(url: string): Promise<void>;
  /** Скопировать текст в буфер обмена (команда установки пакета). */
  copyText(text: string): Promise<void>;

  onUpdateStatus(cb: (s: UpdateStatus) => void): Unsubscribe;
  onSettingsChanged(cb: (s: Settings) => void): Unsubscribe;
}
