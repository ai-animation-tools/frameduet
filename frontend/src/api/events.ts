// Типизированные подписки на события Go. Имена и типы данных генерирует wails3
// из регистрации событий в internal/app и wailsx; каждая подписка возвращает отписку.
import {
  Events,
  LibraryImported,
  ProjectClosing,
  ProjectOpenRequested,
  SettingsChanged,
  UpdateStatusEvent,
  type Settings,
  type UpdateStatus,
} from "./bindings";
import { importResult, type ImportResult } from "./source";

/** Отменяет подписку. */
export type Unsubscribe = () => void;

/** Новый снимок статуса обновления. */
export const onUpdateStatus = (cb: (s: UpdateStatus) => void): Unsubscribe =>
  Events.On(UpdateStatusEvent, (e) => cb(e.data));

/** Настройки сохранены. */
export const onSettingsChanged = (cb: (s: Settings) => void): Unsubscribe =>
  Events.On(SettingsChanged, (e) => cb(e.data));

/** Результат импорта файлов, принятых окном. */
export const onLibraryImported = (cb: (result: ImportResult) => void): Unsubscribe =>
  Events.On(LibraryImported, (e) => cb(importResult(e.data)));

/** Нативное окно запрашивает решение о закрытии. */
export const onProjectClosing = (cb: () => void): Unsubscribe => Events.On(ProjectClosing, cb);

/** Нативная оболочка приняла запрос открытия проекта. */
export const onProjectOpenRequested = (cb: () => void): Unsubscribe => Events.On(ProjectOpenRequested, cb);
