// Один стор приложения (zustand vanilla). Источник данных передаётся в конструктор:
// в окне — wailsSource, в браузере — mockSource, в тестах — fakeSource.
// Стор держит снимки настроек и обновлений Go, а также открытый документ
// редактора и адреса принятых оригиналов.
import {
  DocumentEditor,
  documentFormatVersion,
  type DocumentChange,
  type ProjectDocument,
} from "../../editor/src";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  AppError,
  Language,
  Theme,
  toAppError,
  type Crash,
  type DataSource,
  type FrontendError,
  type Info,
  type ImportResult,
  type LibraryItem,
  type Settings,
  type Unsubscribe,
  type UpdateStatus,
} from "../api";

/** Ошибка для уведомления: код и параметры для словаря (errors.<код>). */
export interface ErrorNotice {
  /** растёт на каждое уведомление: повтор той же ошибки показывается заново */
  id: number;
  code: string;
  params: Record<string, string>;
}

export interface AppState {
  /** первая загрузка закончилась (успешно или с ошибкой в notice) */
  ready: boolean;
  info: Info | null;
  /** прошлый сеанс оборвался; null — завершился штатно */
  previousCrash: Crash | null;
  settings: Settings;
  /** файл настроек испорчен: показаны умолчания, сохранение откажет */
  settingsBroken: boolean;
  update: UpdateStatus | null;
  notice: ErrorNotice | null;
  document: ProjectDocument;
  canUndo: boolean;
  canRedo: boolean;
  applyDocument(change: DocumentChange): void;
  undoDocument(): void;
  redoDocument(): void;
  savePNG(png: Blob, title: string, filename: string): Promise<boolean>;
  library: ReadonlyMap<string, LibraryItem>;
  importing: boolean;
  pickImages(title: string, filter: string): Promise<void>;
  dropImages?: (files: File[]) => Promise<void>;

  /** Загрузить всё и подписаться на события Go. */
  init(): Promise<void>;
  /** Отписаться от событий. */
  dispose(): void;

  setTheme(theme: string): Promise<void>;
  setLanguage(language: string): Promise<void>;

  checkUpdate(): Promise<void>;
  downloadUpdate(): Promise<void>;
  cancelUpdate(): Promise<void>;
  installUpdate(): Promise<void>;

  openLogFolder(): Promise<void>;
  openURL(url: string): Promise<void>;
  /** Скопировать текст; false — не удалось (ошибка уже в notice). */
  copyText(text: string): Promise<boolean>;
  /** Отправить отчёт о необработанной ошибке в журнал Go; сбой отправки не показывается. */
  reportError(r: FrontendError): Promise<void>;

  /** Показать ошибку в уведомлении. */
  showError(err: unknown): void;
  dismissNotice(): void;
}

export type AppStore = StoreApi<AppState>;

/** Настройки до загрузки и при испорченном файле — как умолчания Go. */
export const defaultSettings: Settings = {
  ui: { theme: Theme.System, language: Language.System },
};

/** Создаёт стор поверх источника данных. */
export function createAppStore(source: DataSource): AppStore {
  let unsubscribe: Unsubscribe[] = [];
  let noticeId = 0;
  let documentGeneration = 0;
  let pendingImports = 0;
  const emptyDocument = (): ProjectDocument => ({
    formatVersion: documentFormatVersion,
    originals: [],
    fragments: [],
    compositions: [],
    collections: [],
  });
  let editor = new DocumentEditor(emptyDocument());

  const unsubscribeAll = () => {
    for (const off of unsubscribe) off();
    unsubscribe = [];
  };

  return createStore<AppState>()((set, get) => {
    const showError = (err: unknown) => {
      const e = toAppError(err);
      noticeId += 1;
      set({ notice: { id: noticeId, code: e.code, params: e.params } });
    };

    // Снимки статуса приходят ответами вызовов и событиями в любом порядке:
    // устаревший (с меньшей ревизией) отбрасывается.
    const applyStatus = (s: UpdateStatus) => {
      const cur = get().update;
      if (cur && s.revision < cur.revision) return;
      set({ update: s });
    };

    // Сохранить настройки: интерфейс меняется сразу, при отказе — откат и уведомление.
    const saveSettings = async (next: Settings) => {
      const prev = get().settings;
      set({ settings: next });
      try {
        const view = await source.saveSettings(next);
        set({ settings: view.settings, settingsBroken: view.broken });
      } catch (err) {
        set({ settings: prev });
        showError(err);
      }
    };

    const run = async (fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (err) {
        showError(err);
      }
    };

    const editorState = () => ({
      document: editor.document,
      canUndo: editor.canUndo,
      canRedo: editor.canRedo,
    });

    const acceptImport = ({ accepted, rejected }: ImportResult) => {
      if (accepted.length > 0) {
        const library = new Map(get().library);
        for (const item of accepted) library.set(item.original.id, item);
        editor.apply((current) => ({
          ...current,
          originals: [...current.originals, ...accepted.map((item) => item.original)],
        }));
        set({ library, ...editorState() });
      }
      const failure = rejected[0];
      if (failure) showError(new AppError(failure.code, { name: failure.name }));
    };

    const importImages = async (action: () => Promise<ImportResult>) => {
      const current = documentGeneration;
      pendingImports += 1;
      set({ importing: true });
      try {
        const result = await action();
        if (current === documentGeneration) acceptImport(result);
      } catch (error) {
        if (current === documentGeneration) showError(error);
      } finally {
        if (current === documentGeneration) {
          pendingImports -= 1;
          set({ importing: pendingImports > 0 });
        }
      }
    };

    const updateCall = async (fn: () => Promise<UpdateStatus>) => {
      try {
        applyStatus(await fn());
      } catch (err) {
        showError(err);
      }
    };

    const dropImages = source.dropImages;

    return {
      ready: false,
      info: null,
      previousCrash: null,
      settings: defaultSettings,
      settingsBroken: false,
      update: null,
      notice: null,
      ...editorState(),
      applyDocument: (change) => {
        if (editor.apply(change)) set(editorState());
      },
      undoDocument: () => {
        if (editor.undo()) set(editorState());
      },
      redoDocument: () => {
        if (editor.redo()) set(editorState());
      },
      async savePNG(png, title, filename) {
        let saved = false;
        await run(async () => {
          await source.savePNG(png, title, filename);
          saved = true;
        });
        return saved;
      },
      library: new Map(),
      importing: false,
      async pickImages(title, filter) {
        if (!get().importing) await importImages(() => source.pickImages(title, filter));
      },
      dropImages: dropImages && ((files) => importImages(() => dropImages(files))),

      async init() {
        unsubscribeAll();
        unsubscribe = [
          source.onUpdateStatus(applyStatus),
          source.onLibraryImported(acceptImport),
          source.onSettingsChanged((settings) => set({ settings })),
        ];
        const [info, view, update, crash] = await Promise.allSettled([
          source.info(),
          source.getSettings(),
          source.updateStatus(),
          source.previousCrash(),
        ]);
        if (info.status === "fulfilled") set({ info: info.value });
        else showError(info.reason);
        if (view.status === "fulfilled")
          set({ settings: view.value.settings, settingsBroken: view.value.broken });
        else showError(view.reason);
        if (update.status === "fulfilled") applyStatus(update.value);
        else showError(update.reason);
        // Отметка о прошлом сбое не главное: её ошибку не показываем.
        if (crash.status === "fulfilled") set({ previousCrash: crash.value });
        set({ ready: true });
      },

      dispose() {
        unsubscribeAll();
        documentGeneration += 1;
        pendingImports = 0;
        source.releaseLibrary?.();
        editor = new DocumentEditor(emptyDocument());
        set({ library: new Map(), ...editorState(), importing: false });
      },

      setTheme: (theme) => {
        const s = get().settings;
        return saveSettings({ ...s, ui: { ...s.ui, theme } });
      },
      setLanguage: (language) => {
        const s = get().settings;
        return saveSettings({ ...s, ui: { ...s.ui, language } });
      },

      checkUpdate: () => updateCall(() => source.checkUpdate()),
      downloadUpdate: () => updateCall(() => source.downloadUpdate()),
      cancelUpdate: () => run(() => source.cancelUpdate()),
      installUpdate: () => run(() => source.installUpdate()),

      openLogFolder: () => run(() => source.openLogFolder()),
      openURL: (url) => run(() => source.openURL(url)),
      async copyText(text) {
        try {
          await source.copyText(text);
          return true;
        } catch (err) {
          showError(err);
          return false;
        }
      },
      async reportError(r) {
        try {
          await source.reportError(r);
        } catch (err) {
          console.error("отчёт об ошибке не отправлен", err);
        }
      },

      showError,
      dismissNotice: () => set({ notice: null }),
    };
  });
}
