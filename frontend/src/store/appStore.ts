// Один стор приложения (zustand vanilla). Источник данных передаётся в конструктор:
// в окне — wailsSource, в браузере — mockSource, в тестах — fakeSource.
// Стор держит снимки настроек и обновлений Go, а также открытый документ
// редактора и адреса принятых оригиналов.
import {
  DocumentEditor,
  emptyDocument,
  type DocumentChange,
  type NamedLayout,
  type ProjectDocument,
  type SliceExportResult,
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
  type ProjectView,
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

export type ProjectCommand = "new" | "open" | "close";
type ProjectPrompt = ProjectCommand | "open-request";

export interface ProjectLabels {
  openTitle: string;
  openFilter: string;
  saveTitle: string;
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
  documentGeneration: number;
  projectPath: string;
  projectDirty: boolean;
  projectBusy: boolean;
  projectPrompt: ProjectPrompt | null;
  recoveryAvailable: boolean;
  externalOpenCount: number;
  draftStatus: "idle" | "writing" | "ready" | "failed";
  closeRequested: boolean;
  saveProject(saveAs: boolean, title: string): Promise<void>;
  requestProject(command: ProjectCommand, labels: ProjectLabels): Promise<void>;
  resolveProject(choice: "save" | "discard" | "cancel", labels: ProjectLabels): Promise<void>;
  resolveRecovery(recover: boolean): Promise<void>;
  canUndo: boolean;
  canRedo: boolean;
  applyDocument(change: DocumentChange): void;
  undoDocument(): void;
  redoDocument(): void;
  savePNG(png: Blob, title: string, filename: string): Promise<boolean>;
  savePNGs(...args: Parameters<DataSource["savePNGs"]>): Promise<SliceExportResult | false>;
  layouts: readonly NamedLayout[];
  addLayout(...args: Parameters<DataSource["addLayout"]>): Promise<NamedLayout | false>;
  renameLayout(...args: Parameters<DataSource["renameLayout"]>): Promise<boolean>;
  deleteLayout(id: string): Promise<boolean>;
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
  setHideHints(hideHints: boolean): Promise<void>;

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
  ui: { theme: Theme.System, language: Language.System, hideHints: false },
};

/** Создаёт стор поверх источника данных. */
export function createAppStore(source: DataSource): AppStore {
  let unsubscribe: Unsubscribe[] = [];
  let noticeId = 0;
  let documentGeneration = 0;
  let revision = 0;
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingImports = 0;
  let checkOpenRequests = false;
  let checkingOpenRequests = false;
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
      projectDirty: editor.dirty,
    });

    const changedDocument = () => {
      revision += 1;
      const changed = revision;
      const generation = documentGeneration;
      const snapshot = editor.dirty ? editor.committedDocument : null;
      clearTimeout(draftTimer);
      set({ ...editorState(), draftStatus: snapshot ? "writing" : "idle" });
      // Последовательность коротких команд заменяется одним завершённым снимком.
      draftTimer = setTimeout(() => {
        source.writeProjectDraft(generation, changed, snapshot).then(
          () => {
            if (generation === documentGeneration && changed === revision && editor.dirty) {
              set({ draftStatus: "ready" });
            }
          },
          (err: unknown) => {
            if (generation === documentGeneration && changed === revision) {
              set({ draftStatus: "failed" });
              showError(err);
            }
          },
        );
      }, 250);
    };

    const replaceDocument = (view: ProjectView, recovered = false) => {
      clearTimeout(draftTimer);
      revision = 0;
      documentGeneration = view.generation;
      editor = new DocumentEditor(view.document);
      if (recovered) editor.markSaved(emptyDocument());
      set({
        ...editorState(),
        documentGeneration,
        library: new Map(view.originals.map((item) => [item.original.id, item])),
        projectPath: view.path,
        draftStatus: recovered ? "ready" : "idle",
        recoveryAvailable: false,
      });
    };

    const save = async (saveAs: boolean, title: string) => {
      const current = editor.committedDocument;
      const saved = await source.saveProject(documentGeneration, revision, current, saveAs, title);
      if (!saved.path) return false;
      editor.markSaved(current);
      if (!editor.dirty) clearTimeout(draftTimer);
      set({
        ...editorState(),
        projectPath: saved.path,
        ...(!editor.dirty && { draftStatus: "idle" as const }),
      });
      if (saved.recoveryFailed) showError(new AppError("project.draft-failed"));
      return !editor.dirty;
    };

    const projectAction = async (action: () => Promise<void>) => {
      if (get().projectBusy || get().importing) return;
      set({ projectBusy: true });
      try {
        await run(action);
      } finally {
        set({ projectBusy: false });
        void processOpenRequests();
      }
    };

    const resolveOpenRequest = async (open: boolean) => {
      checkOpenRequests = true;
      const view = await source.resolveRequestedOpen(open);
      if (view) {
        replaceDocument(view);
        set(({ externalOpenCount }) => ({ externalOpenCount: externalOpenCount + 1 }));
      }
    };

    const canOpenRequestedProject = () => {
      const { ready, importing, projectBusy, projectPrompt, recoveryAvailable, closeRequested } = get();
      return ready && !importing && !projectBusy && !projectPrompt && !recoveryAvailable && !closeRequested;
    };

    // Событие лишь будит обработчик. Первый запрос в Go остаётся на месте
    // до открытия или отказа, поэтому новые запросы не подменяют его в диалоге.
    const processOpenRequests = async () => {
      if (checkingOpenRequests || !checkOpenRequests || !canOpenRequestedProject()) return;
      checkingOpenRequests = true;
      try {
        while (checkOpenRequests && canOpenRequestedProject()) {
          checkOpenRequests = false;
          if (!(await source.hasRequestedOpen())) continue;
          if (!canOpenRequestedProject()) {
            checkOpenRequests = true;
            break;
          }
          if (editor.dirty) set({ projectPrompt: "open-request" });
          else await projectAction(() => resolveOpenRequest(true));
        }
      } catch (error) {
        showError(error);
      } finally {
        checkingOpenRequests = false;
      }
    };

    const perform = async (command: ProjectCommand, labels: ProjectLabels) => {
      switch (command) {
        case "close":
          await source.closeProject(documentGeneration, revision, get().recoveryAvailable);
          break;
        case "open": {
          const view = await source.openProject(labels.openTitle, labels.openFilter);
          if (view) replaceDocument(view);
          break;
        }
        case "new":
          replaceDocument(await source.newProject());
          break;
      }
    };

    const acceptImport = ({ accepted, rejected, generation }: ImportResult) => {
      if (generation !== documentGeneration) return;
      if (accepted.length > 0) {
        const library = new Map(get().library);
        for (const item of accepted) library.set(item.original.id, item);
        editor.apply((current) => ({
          ...current,
          originals: [...current.originals, ...accepted.map((item) => item.original)],
        }));
        set({ library });
        changedDocument();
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
          void processOpenRequests();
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
      documentGeneration,
      projectPath: "",
      projectBusy: false,
      projectPrompt: null,
      recoveryAvailable: false,
      externalOpenCount: 0,
      draftStatus: "idle",
      closeRequested: false,
      saveProject: (saveAs, title) =>
        projectAction(async () => {
          if (!get().recoveryAvailable && !get().projectPrompt) await save(saveAs, title);
        }),
      async requestProject(command, labels) {
        const { projectBusy, importing, projectPrompt, recoveryAvailable } = get();
        if (projectBusy || importing) return;
        set({ closeRequested: false });
        if (projectPrompt || (recoveryAvailable && command !== "close")) return;
        if (editor.dirty) set({ projectPrompt: command });
        else await projectAction(() => perform(command, labels));
      },
      async resolveProject(choice, labels) {
        const command = get().projectPrompt;
        set({ projectPrompt: null });
        if (command === "open-request") {
          await projectAction(async () => {
            let open = choice === "discard";
            try {
              if (choice === "save") open = await save(false, labels.saveTitle);
            } finally {
              await resolveOpenRequest(open);
            }
          });
          return;
        }
        if (!command || choice === "cancel") {
          void processOpenRequests();
          return;
        }
        await projectAction(async () => {
          if (choice !== "save" || (await save(false, labels.saveTitle))) {
            await perform(command, labels);
          }
        });
      },
      resolveRecovery: (recover) =>
        projectAction(async () => {
          if (recover) replaceDocument(await source.recoverProject(), true);
          else {
            await source.discardProjectDraft(documentGeneration, revision);
            set({ recoveryAvailable: false });
          }
        }),
      applyDocument: (change) => {
        if (!get().projectBusy && editor.apply(change)) changedDocument();
      },
      undoDocument: () => {
        if (!get().projectBusy && editor.undo()) changedDocument();
      },
      redoDocument: () => {
        if (!get().projectBusy && editor.redo()) changedDocument();
      },
      async savePNG(png, title, filename) {
        let saved = false;
        await run(async () => {
          await source.savePNG(png, title, filename);
          saved = true;
        });
        return saved;
      },
      async savePNGs(files, labels) {
        let result: SliceExportResult | false = false;
        await run(async () => {
          result = await source.savePNGs(files, labels);
        });
        return result;
      },
      layouts: [],
      async addLayout(name, geometry) {
        let saved: NamedLayout | false = false;
        await run(async () => {
          const layout = await source.addLayout(name, geometry);
          set(({ layouts }) => ({ layouts: [...layouts, layout] }));
          saved = layout;
        });
        return saved;
      },
      async renameLayout(id, name) {
        let saved = false;
        await run(async () => {
          const layout = await source.renameLayout(id, name);
          set(({ layouts }) => ({ layouts: layouts.map((item) => (item.id === id ? layout : item)) }));
          saved = true;
        });
        return saved;
      },
      async deleteLayout(id) {
        let removed = false;
        await run(async () => {
          await source.deleteLayout(id);
          set(({ layouts }) => ({ layouts: layouts.filter((item) => item.id !== id) }));
          removed = true;
        });
        return removed;
      },
      library: new Map(),
      importing: false,
      async pickImages(title, filter) {
        if (!get().projectBusy && !get().importing)
          await importImages(() => source.pickImages(title, filter));
      },
      dropImages:
        dropImages &&
        (async (files) => {
          if (!get().projectBusy) await importImages(() => dropImages(files));
        }),

      async init() {
        unsubscribeAll();
        unsubscribe = [
          source.onUpdateStatus(applyStatus),
          source.onLibraryImported((result) => {
            acceptImport(result);
            void run(async () => {
              if (await source.libraryDropApplied()) {
                checkOpenRequests = true;
                await processOpenRequests();
              }
            });
          }),
          source.onProjectClosing(() => set({ closeRequested: true })),
          source.onProjectOpenRequested(() => {
            checkOpenRequests = true;
            void processOpenRequests();
          }),
          source.onSettingsChanged((settings) => set({ settings })),
        ];
        const [info, view, update, crash, recovery, layouts] = await Promise.allSettled([
          source.info(),
          source.getSettings(),
          source.updateStatus(),
          source.previousCrash(),
          source.hasProjectDraft(),
          source.listLayouts(),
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
        if (recovery.status === "fulfilled") set({ recoveryAvailable: recovery.value });
        else showError(recovery.reason);
        if (layouts.status === "fulfilled") set({ layouts: layouts.value });
        else showError(layouts.reason);
        set({ ready: true });
        checkOpenRequests = true;
        await processOpenRequests();
      },

      dispose() {
        unsubscribeAll();
        documentGeneration += 1;
        pendingImports = 0;
        checkOpenRequests = false;
        clearTimeout(draftTimer);
        source.releaseLibrary?.();
        editor = new DocumentEditor(emptyDocument());
        set({ library: new Map(), ...editorState(), importing: false, ready: false });
      },

      setTheme: (theme) => {
        const s = get().settings;
        return saveSettings({ ...s, ui: { ...s.ui, theme } });
      },
      setLanguage: (language) => {
        const s = get().settings;
        return saveSettings({ ...s, ui: { ...s.ui, language } });
      },

      setHideHints: (hideHints) => {
        const s = get().settings;
        return saveSettings({ ...s, ui: { ...s.ui, hideHints } });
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
