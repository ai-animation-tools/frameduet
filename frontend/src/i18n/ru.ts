// Русский словарь — эталон: по нему типизированы ключи, en.ts обязан иметь тот же набор.
// Ключи плоские; «{name}» заменяется параметром. Множественное число — объект
// с формами Intl.PluralRules, форма выбирается по параметру count.
// Тексты ошибок — ключи errors.<код>: коды отдаёт Go (список — error-codes.json).
import type { Message } from "./index";

export const ru = {
  "menu.file": "Файл",
  "menu.edit": "Правка",
  "menu.view": "Вид",
  "menu.help": "Справка",
  "nav.workspace": "Редактор",
  "nav.settings": "Настройки",
  "nav.label": "Разделы",

  "settings.title": "Настройки",
  "settings.hints": "Подсказки редактора",
  "settings.appearance": "Оформление",
  "settings.language": "Язык",
  "settings.language.system": "Как в системе",
  "settings.language.ru": "Русский",
  "settings.language.en": "English",
  "settings.theme": "Тема",
  "settings.theme.system": "Как в системе",
  "settings.theme.light": "Светлая",
  "settings.theme.dark": "Тёмная",
  "settings.broken":
    "Файл настроек повреждён или записан более новой версией. Показаны значения по умолчанию, сохранить изменения не получится.",
  "settings.about": "О программе",
  "settings.version": "Версия {version}",
  "settings.format": "Формат поставки: {format}",
  "settings.format.none": "сборка из исходников",
  "settings.openLogs": "Открыть папку журнала",

  "updates.title": "Обновления",
  "updates.unsupported": "Эта сборка не из пакета и обновляется вручную.",
  "updates.check": "Проверить обновления",
  "updates.checking": "Проверка…",
  "updates.upToDate": "Установлена последняя версия {version}",
  "updates.available": "Доступна версия {version}, размер {size}",
  "updates.notes": "Что нового",
  "updates.releases": "Выпуски на GitHub",
  "updates.download": "Скачать",
  "updates.downloading": "Скачано {received} из {size}",
  "updates.cancel": "Отменить",
  "updates.retry": "Повторить",
  "updates.ready.command":
    "Пакет {version} скачан и сверен. Установите его командой ниже — понадобится пароль администратора — и перезапустите приложение.",
  "updates.ready.open":
    "Пакет {version} скачан и сверен. Откройте образ диска и перетащите приложение в «Программы».",
  "updates.ready.run": "Пакет {version} скачан и сверен. Установщик заменит приложение, окно закроется.",
  "updates.ready.replace":
    "Пакет {version} скачан и сверен. Файл AppImage заменится новым, приложение перезапустится.",
  "updates.ready.reveal":
    "Пакет {version} скачан и сверен. Закройте приложение и замените его файл скачанным.",
  "updates.install.command": "Открыть папку с пакетом",
  "updates.install.open": "Открыть образ диска",
  "updates.install.run": "Запустить установщик",
  "updates.install.replace": "Установить и перезапустить",
  "updates.install.reveal": "Показать файл",
  "updates.copy": "Скопировать команду",
  "updates.copied": "Команда скопирована",

  "crash.title": "Что-то пошло не так",
  "crash.body": "В интерфейсе произошла ошибка, отчёт записан в журнал.",
  "crash.reload": "Перезагрузить интерфейс",
  "crash.previous": "Прошлый сеанс, начатый {at}, завершился неожиданно.",
  "crash.previousUnknown": "Прошлый сеанс завершился неожиданно.",

  "export.picker.title": "Экспорт PNG",
  "export.picker.filename": "Лист.png",
  "export.regions.title": "Экспорт областей в PNG",
  "export.regions.conflict": "Файлы с такими именами уже есть в папке. Заменить их?",
  "export.regions.replace": "Заменить файлы",
  "errors.export.extension": "Укажите имя файла с расширением .png.",
  "errors.export.original": "Этот файл — оригинал из библиотеки. Выберите другое имя для экспорта.",
  "errors.export.pick-failed": "Не удалось открыть диалог выбора файла для экспорта.",
  "errors.export.write-failed": "Не удалось записать PNG. Проверьте назначение и права доступа.",
  "library.picker.title": "Добавить изображения",
  "library.picker.filter": "Изображения PNG, JPEG и WebP",
  "errors.library.image-invalid":
    "«{name}» повреждён или имеет неподдерживаемый формат. Выберите PNG, JPEG или WebP.",
  "errors.library.import-failed": "Не удалось скопировать «{name}» в рабочую библиотеку.",
  "errors.library.pick-failed": "Не удалось открыть диалог выбора изображений.",
  "errors.library.read-failed": "Изображение «{name}» недоступно.",
  "errors.layouts.invalid": "Введите имя и проверьте границы рамок.",
  "errors.layouts.missing": "Шаблон уже удалён из библиотеки.",
  "errors.layouts.read-failed": "Не удалось прочитать библиотеку шаблонов.",
  "errors.layouts.write-failed": "Не удалось записать библиотеку шаблонов.",

  "project.commands": "Команды проекта",
  "project.new": "Новый проект",
  "project.open": "Открыть проект",
  "project.save": "Сохранить",
  "project.saveAs": "Сохранить как…",
  "project.untitled": "Проект без имени",
  "project.filter": "Проекты FrameDuet",
  "project.pickFolder": "Выберите отдельную папку проекта",
  "project.dirty": "Есть несохранённые изменения",
  "project.writing": "Запись черновика…",
  "project.draftReady": "Изменения не сохранены. Черновик готов.",
  "project.draftFailed": "Черновик не обновлён",
  "project.working": "Работа с проектом…",
  "project.unsavedTitle": "Сохранить изменения?",
  "project.unsavedBody": "В проекте есть несохранённые изменения.",
  "project.unsavedOpenRequestedBody": "Сохранить правки в текущем проекте перед открытием выбранного файла?",
  "project.cancel": "Отменить",
  "project.discard": "Не сохранять",
  "project.discardDraft": "Отказаться от черновика",
  "project.recoveryTitle": "Восстановить черновик?",
  "project.recoveryBody":
    "Откроется несохранённый проект. Для его сохранения выберите отдельную папку. Если проект уже сохраняли, прежняя версия доступна в её папке.",
  "project.recover": "Восстановить",
  "errors.project.pick-failed": "Не удалось открыть диалог выбора проекта или папки.",
  "errors.project.open-failed":
    "Не удалось открыть проект. Проверьте файл .frameduet и копии оригиналов в его папке.",
  "errors.project.save-failed":
    "Не удалось записать проект. Проверьте свободное место и права доступа к папке.",
  "errors.project.folder-occupied":
    "Эта папка занята проектом или служебными данными FrameDuet. Выберите другую папку.",
  "errors.project.draft-failed":
    "Не удалось обновить состояние черновика. Проверьте свободное место и доступ к каталогу данных FrameDuet.",
  "errors.project.recover-failed":
    "Не удалось прочитать черновик. Сохранённый проект можно открыть из его папки.",

  "errors.unknown": "Неизвестная ошибка: {detail}",
  "errors.app.open-log-folder-failed": "Не удалось открыть папку журнала: {detail}",
  "errors.settings.broken": "Файл настроек повреждён: изменения не сохранятся, пока его не исправят",
  "errors.settings.newer-version":
    "Файл настроек записан более новой версией приложения: изменения не сохранятся",
  "errors.settings.write-failed": "Не удалось сохранить настройки: {detail}",
  "errors.settings.invalid-theme": "Неизвестная тема «{value}»",
  "errors.settings.invalid-language": "Неизвестный язык «{value}»",
  "errors.update.bad-release": "GitHub вернул непонятный ответ о выпуске",
  "errors.update.canceled": "Скачивание отменено",
  "errors.update.host": "Загрузка ушла на посторонний адрес и прервана",
  "errors.update.http": "GitHub ответил ошибкой {status}",
  "errors.update.launch": "Не удалось запустить установку — поставьте пакет вручную",
  "errors.update.mismatch": "Пакет не совпал с контрольной суммой и удалён — попробуйте скачать снова",
  "errors.update.network": "Не удалось связаться с GitHub — проверьте подключение к сети",
  "errors.update.no-package": "В выпуске {version} нет пакета {package} — обновите приложение вручную",
  "errors.update.no-release": "На GitHub нет подходящего опубликованного выпуска",
  "errors.update.no-sums": "В выпуске нет контрольной суммы пакета ({file}), без неё пакет не скачивается",
  "errors.update.not-ready": "Пакет ещё не скачан",
  "errors.update.rate-limited": "GitHub временно ограничил запросы — попробуйте через час",
  "errors.update.size": "Размер пакета не совпал с заявленным или превышает допустимый",
  "errors.update.unknown": "Обновление не удалось: {detail}",
  "errors.update.write": "Не удалось сохранить пакет на диск",
} as const satisfies Record<string, Message>;

/** Ключ словаря. */
export type MessageKey = keyof typeof ru;

/** Словарь любого языка: те же ключи, у множественного числа — свои формы. */
export type Dictionary = {
  readonly [K in MessageKey]: (typeof ru)[K] extends string ? string : Exclude<Message, string>;
};
