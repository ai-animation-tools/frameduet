# Поставки

Документ описывает семь форматов поставки: что где собирается, как устроен каждый пакет, как обновляется приложение, установленное из него, и как проверить пакет. Порядок выпуска — в [release.md](release.md), сборка в CI — в [ci.md](ci.md).

## Форматы

| ОС | Формат | Файл выпуска (версия 1.2.3) | Чем собирается | Обновление из приложения |
| --- | --- | --- | --- | --- |
| Linux amd64 | deb | `frameduet_1.2.3_amd64.deb` | `wails3 tool package` по `build/linux/nfpm/nfpm.yaml` | показывает файл и команду `sudo apt install …`; выполняет её пользователь |
| Linux amd64 | rpm | `frameduet-1.2.3.x86_64.rpm` | то же | показывает команду `sudo dnf install …` |
| Linux amd64 | пакет Arch | `frameduet-1.2.3-x86_64.pkg.tar.zst` | то же | показывает команду `sudo pacman -U …` |
| Linux amd64 | AppImage | `frameduet-1.2.3-x86_64.AppImage` | `build/linux/appimage/linuxdeploy.sh`, `wails3 generate appimage`, `build/linux/appimage/finalize.sh` | заменяет файл и перезапускается после выхода |
| Windows amd64 | установщик NSIS | `frameduet-1.2.3-windows-amd64-setup.exe` | задача Wails `create:nsis:installer` | запускает установщик, приложение выходит |
| Windows amd64 | переносимый exe | `frameduet-1.2.3-windows-amd64.exe` | та же сборка с другим форматом | показывает папку со скачанным файлом; заменяет его пользователь |
| macOS universal | dmg | `frameduet-1.2.3-macos-universal.dmg` | задачи Wails `build:universal`, `create:app:bundle`, `create:dmg` | открывает образ в Finder |

Имена файлов выпуска задаёт `updater.Naming` из go-desktop-kit; полный состав печатает `go tool relkit names -app frameduet -version 1.2.3`. Список форматов проекта — переменная `RELEASE_FORMATS` в `Taskfile.yml`, единственное место, где он записан.

Обновление скачивает пакет того формата, из которого установлена сборка, и сверяет его SHA-256 с файлом сумм выпуска (`SHA256SUMS-linux.txt`, `SHA256SUMS-windows.txt`, `SHA256SUMS-macos.txt`) и с `digest` вложения на GitHub. Сборка из исходников (`wails3 task build`) формата не знает и обновляться из приложения не умеет. Подробности и коды ошибок — в документации go-desktop-kit (пакет `updater`).

## Где что собирается

`wails3 task package` собирает все пакеты текущей ОС в `bin/`; кросс-сборки нет.

| Где | Что получается | Что нужно |
| --- | --- | --- |
| Linux x86_64 | deb, rpm, пакет Arch, AppImage | Go, Node 24, yarn (`corepack enable`), `wails3`, GTK 4 и WebKitGTK 6.0 для сборки (`libgtk-4-dev`, `libwebkitgtk-6.0-dev`) |
| Windows | установщик и переносимый exe | Go, Node 24, yarn, `wails3`, NSIS (`makensis` в `PATH`) |
| macOS | dmg с универсальным `.app` | Go, Node 24, yarn, `wails3`, Xcode Command Line Tools |

Сборка выпуска: `-tags production -trimpath -buildvcs=false` и `-ldflags "-w -s -X main.version=<версия>"`. Версия — из последнего тега `vX.Y.Z` (`wails3 task version`), переопределяется `APP_VERSION=1.2.3`. Установщик Windows и `Info.plist` принимают только числовую часть `X.Y.Z`.

После `package` команда `wails3 task release:collect APP_VERSION=1.2.3` раскладывает пакеты из `bin/` в `dist/` под именами выпуска и пишет файл сумм своей ОС. Так же собирает выпуск CI.

## Как пакет знает свой формат

- **deb, rpm, Arch.** Бинарь один на три пакета; формат лежит в файле-метке `/usr/share/frameduet/package-format` (`deb`, `rpm` или `arch`), его ставит пакет. Метки — `build/linux/nfpm/package-format/`. Имя формата для nfpm — `archlinux`.
- **AppImage, NSIS, exe, dmg.** Формат вшит при сборке: `-X main.packageFormat=<формат>`; переменная `PACKAGE_FORMAT` в задачах `build/linux/Taskfile.yml`, `build/windows/Taskfile.yml`, `build/darwin/Taskfile.yml`.

`frameduet --version` печатает формат последним полем: `FrameDuet 1.2.3 (linux/amd64; deb)`; `source` — сборка из исходников. Согласованность меток и форматов проверяет `internal/archtest/packaging_test.go`.

## Linux

### deb, rpm, пакет Arch

`build/linux/nfpm/nfpm.yaml` кладёт бинарь в `/usr/bin/frameduet`, ярлык в `/usr/share/applications`, значок приложения в тему `hicolor` и метку формата. Зависимости включают GTK 4 и WebKitGTK 6.0 (`libgtk-4-1` и `libwebkitgtk-6.0-4` для deb). Скрипты `build/linux/nfpm/scripts/postinstall.sh` и `build/linux/nfpm/scripts/preremove.sh` загружают и выгружают профиль AppArmor.

Файл `build/linux/mime/frameduet.xml` регистрирует `*.frameduet` как `application/x-frameduet`. Значок документа `build/linux/mime/application-x-frameduet.svg` устанавливается в `hicolor/scalable/mimetypes`. Ярлык `build/linux/frameduet.desktop` объявляет поддержку этого типа и через `Exec=frameduet %f` принимает один локальный путь от файлового менеджера. Если в системе выбран другой обработчик, FrameDuet доступен в меню «Открыть с помощью». Проект [переносят целой папкой](document.md#папка-проекта-и-версия), а в файловом менеджере открывают файл `.frameduet` внутри неё.

Запасной значок для типа проекта — значок приложения `frameduet`. Без него GTK может выбрать общий документ из текущей темы раньше значка проекта из `hicolor`. После установки проверяйте вид файла в файловом менеджере. Поиск SVG по точному имени не проверяет выбор темы.

Зависимости `shared-mime-info` и `desktop-file-utils` обновляют базы типов и ярлыков после установки, обновления и удаления пакета. В deb срабатывают триггеры dpkg, в rpm — файловые триггеры транзакции, в Arch — хуки pacman. Приложение по умолчанию выбирает рабочее окружение с учётом настроек пользователя.

Иконку окна на Linux даёт установленный ярлык: Wails v3.0.0 на GTK 4 иконку из бинаря не применяет, поэтому окно, запущенное из `bin/`, иконки не имеет.

### AppArmor

В Ubuntu 23.10 и новее AppArmor запрещает программам без профиля создавать user namespace, а WebKitGTK запускает в нём свою песочницу. Без профиля окно падает при старте. Песочница не отключается ни в одном из форматов.

- **deb** ставит профиль `build/linux/apparmor/frameduet` в `/etc/apparmor.d/frameduet` (как conffile). Профиль ничего не ограничивает и разрешает только `userns`; местные дополнения — `/etc/apparmor.d/local/frameduet`. `apt purge` удаляет и файл профиля, `apt remove` только выгружает его.
- **rpm и Arch** профиля не ставят: Fedora живёт на SELinux, в Arch AppArmor по умолчанию выключен. Где AppArmor с ограничением включён вручную, профиль ставится так же, как для deb.
- **AppImage** несёт загрузчик `appimage-bootstrap` из kit. При запуске он проверяет, может ли песочница создать user namespace, и если нет — с согласия пользователя ставит профиль для пути этого файла AppImage (`frameduet-appimage-<sha256 пути>`) через `pkexec`, затем перезапускает образ. Без окна согласия (`zenity`) печатает команду для ручной установки. Поставить профиль заранее: `./frameduet-1.2.3-x86_64.AppImage --setup-apparmor`. Перенесённый в другое место файл получает новый профиль.
- **Сборка из исходников** под Ubuntu: профиль для пути `bin/frameduet` загружается вручную — так делает CI перед smoke (см. [ci.md](ci.md#check)).

`wails3 task smoke:desktop` запускает установленный бинарь как из меню через пользовательский systemd с временным профилем. По умолчанию окно должно проработать 8 секунд. Затем проверка отправляет SIGTERM только приложению и даёт ему ещё 5 секунд на закрытие окна и остановку WebKit. Досрочный выход и принудительное завершение считаются ошибкой.

### AppImage

`build/linux/appimage/linuxdeploy.sh` кладёт linuxdeploy закреплённой версии с проверкой SHA-256 в каталог сборки до `wails3 generate appimage`: без этого Wails скачал бы последнюю версию без проверки. Бинарь AppImage собирается отдельно, в `build/linux/appimage/build`, с вшитым форматом `appimage`. `build/linux/appimage/finalize.sh` переименовывает `AppRun` Wails в `AppRun.wails`, кладёт загрузчик kit и `build/linux/appimage/AppRun` и упаковывает образ заново. Сборка — только на Linux x86_64.

AppImage содержит тот же ярлык с `%f`. Для открытия файла из файлового менеджера через AppImage нужна отдельная интеграция с рабочим столом. Обычный запуск AppImage обходится без регистрации типов и изменения ассоциаций.

## Windows

Установщик NSIS ставит приложение без прав администратора (`INSTALL_SCOPE=user`), в ресурсах — числовая версия. Переносимый exe — один файл без установки. Сценарий установщика — `build/windows/nsis/project.nsi`, манифест и сведения о файле — `build/windows/`. Тихую установку и запуск обоих форматов проверяет [package-smoke](ci.md#package-smoke). Ручная установка и обновление проверяются отдельно.

Для файлов `.frameduet` установщик текущего пользователя добавляет FrameDuet в список «Открыть с помощью». Windows может предложить выбрать приложение при первом открытии. Переносимый exe ассоциации не регистрирует.

Сценарий `build/windows/nsis/project.nsi` подключает `build/windows/nsis/project-association.nsh` отдельно от обновляемых Wails макросов. Он записывает в HKCU тип `FrameDuet.Project`, значок и команду с отдельными кавычками для путей к программе и проекту. Деинсталлятор снимает эту регистрацию, только если команда по-прежнему указывает на удаляемую копию. Значок `build/windows/project.ico` подготовлен из `build/linux/mime/application-x-frameduet.svg`.

## macOS

Универсальный `frameduet.app` (arm64 и amd64) с ad-hoc подписью в образе dmg; минимальная версия macOS — 12.0. Версия записывается в `CFBundleShortVersionString` и `CFBundleVersion` при сборке; шаблоны — `build/darwin/Info.plist` и `build/darwin/Info.dev.plist`. Собирается только на macOS. Монтирование dmg и запуск скопированного приложения проверяет [package-smoke](ci.md#package-smoke). Ручная установка через Finder и обновление проверяются отдельно.

## Подписи нет

Пакеты не подписаны: ни ключом deb и rpm, ни сертификатом Windows, ни Developer ID с нотаризацией Apple (ad-hoc подпись macOS не в счёт). Целостность при обновлении из приложения обеспечивает сверка SHA-256 с файлом сумм выпуска и `digest` GitHub; доверие — к владельцу репозитория. Подпись и нотаризация — [рецепт](recipes/code-signing.md).

Как открыть неподписанный пакет:

- **Windows.** SmartScreen показывает «Система Windows защитила ваш компьютер»: «Подробнее» → «Выполнить в любом случае». Браузер может предупредить о редко скачиваемом файле — «Сохранить».
- **macOS.** Gatekeeper не даёт открыть приложение неизвестного разработчика: открыть его через контекстное меню Finder → «Открыть» → «Открыть», или «Системные настройки» → «Конфиденциальность и безопасность» → «Всё равно открыть». В терминале: `xattr -dr com.apple.quarantine /Applications/frameduet.app`.
- **Linux.** deb и rpm ставятся из файла без проверки ключа; AppImage нужно сделать исполняемым: `chmod +x frameduet-1.2.3-x86_64.AppImage`.

## Иконка

На иконке FrameDuet одна панорама разделена на два кадра. [Генератор](../scripts/icon/draw.go) рисует её средствами стандартной библиотеки Go. Windows использует значок приложения и для установщика, macOS — для приложения, файла dmg и смонтированного тома. У [файлов проекта](#linux) отдельный значок.

| Файл | Что это |
| --- | --- |
| `build/appicon.png` | 1024×1024, иконка приложения; из неё делаются `.ico` и `.icns` |
| `build/windows/icon.ico`, `build/darwin/icons.icns` | производные, генерируются |
| `build/darwin/dmg-background.png` | 540×380, [панорама и стрелка](../scripts/icon/dmg.go) между приложением и папкой Applications. Значки и подписи размещает Finder |

- `wails3 task icons` заново рисует иконку и фон окна dmg, обновляет оба производных файла. Параметр `COLOR=#RRGGBB` задаёт базовый цвет фона только для иконки.
- `wails3 task icons:derive` обновляет только производные файлы. Используйте эту команду, если подготовили свой PNG и хотите сохранить его при генерации.

## Проверка пакета

| Формат | Состав | Формат в приложении |
| --- | --- | --- |
| deb | `dpkg-deb -I` (версия, зависимости), `dpkg-deb -c` (файлы) | после установки `frameduet --version` — `deb` |
| rpm | `rpm -qpl` или `7z x` и `cpio -it` | `rpm` |
| Arch | `tar -tf` (`zstd`) и `.PKGINFO` | `arch` |
| AppImage | `./<файл>.AppImage --appimage-extract` | `./<файл>.AppImage --version` — `appimage` |
| NSIS | `7z l` | после установки — `nsis` |
| exe | — | `frameduet.exe --version` — `exe` |
| dmg | смонтировать образ | `frameduet.app/Contents/MacOS/frameduet --version` — `dmg` |

Суммы файлов выпуска: `sha256sum -c SHA256SUMS-linux.txt` в каталоге `dist/` (на macOS — `shasum -a 256 -c`).
