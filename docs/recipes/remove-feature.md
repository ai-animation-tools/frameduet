# Как убрать ненужную возможность

## Когда нужно

Функция больше не нужна проекту. Уберите её код, настройки, тексты, тесты, ресурсы и документацию.

## Что убрать

Проверьте все точки входа: флаги, сервисы, события, настройки, состояние фронтенда, моки, сценарии и локализации. Если удаляемая функция связана с рабочим столом, отдельно проверьте закрытие окна, сохранение положения и один экземпляр. [Поведение окна](../desktop.md).

- **AppImage.** Формат `appimage` из `RELEASE_FORMATS` в `Taskfile.yml`; задача `create:appimage` в `build/linux/Taskfile.yml`; каталог `build/linux/appimage/`; строка AppImage в таблице установки `README.md` и `README.en.md` и в `docs/packaging.md`. Загрузчик `appimage-bootstrap` из kit тогда не нужен.

После удаления: `wails3 task bindings`, если менялись сервисы; `internal/repodocs/areas.go` и `wails3 task docs:map`, если удалён пакет; строки возможности в документах `docs/`.

## На что смотреть в образцах

- `ai-memory/build/linux/Taskfile.yml` — проект без AppImage: пакеты Linux только deb, rpm и Arch.

## Как проверить

- `wails3 task check` и `wails3 task check:bindings`: тесты имён, форматов и меток (`internal/archtest`) ловят рассогласование списка форматов с задачами и документами; проверка документов — ссылки на удалённое.
- `wails3 task build` и `wails3 task smoke`; для удалённого формата — `wails3 task package` без него и `wails3 task release:collect APP_VERSION=0.0.1`.
- Вживую: пройдите соседние сценарии рабочего пространства, окна и настроек, которые затронуло удаление.
