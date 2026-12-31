# Карта кода

<!-- Сгенерировано `wails3 task docs:map` из internal/repodocs/areas.go и комментариев `// Package` и описаний страниц. Не править вручную. -->

Карта показывает, где лежит код каждой области и какие документы ей принадлежат. После изменения поведения области обновите её документы в том же коммите. Назначение пакета — первое предложение его комментария `// Package`, страницы — комментария её компонента: чтобы поправить описание, правьте комментарий и перегенерируйте карту (`wails3 task docs:map`).

## Точка входа и граница Wails

Документы: [docs/development.md#порядок-запуска](development.md#порядок-запуска), [docs/development.md#сервисы](development.md#сервисы), [docs/development.md#контракт-go--typescript](development.md#контракт-go--typescript).

| Пакет | Назначение |
| --- | --- |
| [`.`](../main.go) | FrameDuet — десктоп-приложение на Wails 3 и React. |
| [`internal/app`](../internal/app) | Сервисы Wails: тонкий слой между ядром в internal/ и фронтендом. |

Ещё: [`frontend/bindings`](../frontend/bindings).

## Настройки и сведения о приложении

Документы: [docs/development.md#настройки](development.md#настройки), [docs/development.md#каталоги-и-переменные-окружения](development.md#каталоги-и-переменные-окружения).

| Пакет | Назначение |
| --- | --- |
| [`internal/appinfo`](../internal/appinfo) | Имена приложения. |
| [`internal/settings`](../internal/settings) | Схема настроек приложения, их умолчания и проверка. |

## Библиотека шаблонов

Документы: [docs/development.md#рабочее-пространство](development.md#рабочее-пространство), [docs/development.md#каталоги-и-переменные-окружения](development.md#каталоги-и-переменные-окружения).

| Пакет | Назначение |
| --- | --- |
| [`internal/layouts`](../internal/layouts) | Хранит пользовательские шаблоны раскладок отдельно от проекта. |

## Рабочий стол

Документы: [docs/desktop.md](desktop.md).

Ещё: [`desktop.go`](../desktop.go).

## Интерфейс: каркас

Документы: [docs/development.md#контракт-go--typescript](development.md#контракт-go--typescript), [docs/development.md#ошибки](development.md#ошибки), [docs/development.md#события](development.md#события), [docs/ui.md](ui.md).

Ещё: [`frontend/src/main.tsx`](../frontend/src/main.tsx), [`frontend/src/app`](../frontend/src/app), [`frontend/src/api`](../frontend/src/api), [`frontend/src/store`](../frontend/src/store), [`frontend/src/i18n`](../frontend/src/i18n), [`frontend/src/theme`](../frontend/src/theme), [`frontend/src/components`](../frontend/src/components), [`frontend/src/logic`](../frontend/src/logic), [`frontend/src/test`](../frontend/src/test), [`frontend/index.html`](../frontend/index.html), [`frontend/package.json`](../frontend/package.json).

## Интерфейс: страницы

Документы: [docs/development.md#страница](development.md#страница), [docs/ui.md](ui.md).

| Страница | Назначение |
| --- | --- |
| [`HomePage`](../frontend/src/pages/HomePage/HomePage.tsx) | Рабочее пространство редактора с документом, открытым в текущем сеансе. |
| [`SettingsPage`](../frontend/src/pages/SettingsPage/SettingsPage.tsx) | Страница настроек — язык, тема, сведения о сборке, обновления и папка журнала. |

Ещё: [`frontend/e2e`](../frontend/e2e).

## Документ и редактор для внешних оболочек

Документы: [docs/document.md](document.md), [docs/desktop.md#проекты-и-восстановление](desktop.md#проекты-и-восстановление), [docs/desktop.md#справка-и-подсказки](desktop.md#справка-и-подсказки), [docs/development.md#подключение-редактора](development.md#подключение-редактора).

| Пакет | Назначение |
| --- | --- |
| [`project`](../project) | Читает и сохраняет переносимые проекты, восстанавливает черновики и записывает PNG без участия оконной оболочки. |

Ещё: [`frontend/editor`](../frontend/editor).

## Сборка и поставки

Документы: [docs/packaging.md](packaging.md), [docs/release.md](release.md), [docs/ci.md](ci.md).

| Пакет | Назначение |
| --- | --- |
| [`scripts/icon`](../scripts/icon) | Icon рисует шаблонную иконку приложения: белое окно на цветной плашке. |

Ещё: [`Taskfile.yml`](../Taskfile.yml), [`build`](../build), [`scripts/smoke-desktop.sh`](../scripts/smoke-desktop.sh), [`scripts/smoke-package.py`](../scripts/smoke-package.py), [`scripts/check-editor.py`](../scripts/check-editor.py), [`.github/workflows/npm-publish.yml`](../.github/workflows/npm-publish.yml), [`.github/workflows/check.yml`](../.github/workflows/check.yml), [`.github/workflows/release.yml`](../.github/workflows/release.yml), [`.github/workflows/package-smoke.yml`](../.github/workflows/package-smoke.yml).

## Проверки репозитория

Документы: [docs/development.md#тесты](development.md#тесты), [docs/code-style.md](code-style.md), [docs/ci.md#docs](ci.md#docs).

| Пакет | Назначение |
| --- | --- |
| [`internal/repodocs`](../internal/repodocs) | Хранит таблицу областей карты кода; тесты пакета сверяют карту и документы репозитория с кодом. |
| [`internal/archtest`](../internal/archtest) | Тесты правил архитектуры шаблона. |

Ещё: [`.github/workflows/docs.yml`](../.github/workflows/docs.yml), [`.github/actionlint.yaml`](../.github/actionlint.yaml), [`go.mod`](../go.mod), [`README.md`](../README.md), [`README.en.md`](../README.en.md), [`docs/README.md`](README.md).

## Инструкции для агентов

Документы: [AGENTS.md](../AGENTS.md), [CLAUDE.md](../CLAUDE.md).

Ещё: [`.agents/skills`](../.agents/skills), [`.claude/skills`](../.claude/skills), [`.claude/launch.json`](../.claude/launch.json).
