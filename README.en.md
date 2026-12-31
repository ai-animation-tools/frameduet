# FrameDuet

[Русский](README.md)

FrameDuet combines images into sheets and splits existing sheets into regions. Choose PNG, JPEG or WebP files in the file picker or drag them into the [library](docs/desktop.md#импорт-с-диска).

- **Assemble.** Place images manually or use [Auto layout or a template](docs/desktop.md#шаблоны-и-автораскладка). Drag the divider between frames, adjust the crop and review [repeated regions](docs/desktop.md#повторы-на-листе). [Preview the sheet and export a PNG](docs/desktop.md#экспорт-листа).
- **Slice.** [Mark regions on the original](docs/desktop.md#разделение-оригинала) with a grid or draw them by hand. Export them as PNGs without saving a project, or add them to the library as named fragments for other sheets.

Sheets in a project share one library. [Collections](docs/desktop.md#коллекции) group related images and sheets. To move your work, [save the project](docs/desktop.md#проекты-и-восстановление) and copy the entire folder. After a crash, you can recover a separate draft.

In Settings, you can change the theme and language, open the log folder and check for package updates. Developers can use the [shared editor](docs/development.md#подключение-редактора).

The project was created from the [desktop-app-template-go-wails](https://github.com/yarkovaleksei/desktop-app-template-go-wails) template: Go, Wails 3, React and MUI, builds for Linux, Windows and macOS, updates from GitHub Releases.

## Requirements

| What | Version | Why |
| --- | --- | --- |
| Go | 1.26 | Application and tools |
| Node.js | 24 | Frontend |
| yarn | 4 (via `corepack enable`) | Frontend dependencies |
| Wails CLI `wails3` | v3.0.0: `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0` | Builds, tasks (`wails3 task …`), bindings |
| Linux | GTK 4 and WebKitGTK 6.0 for building (`libgtk-4-dev`, `libwebkitgtk-6.0-dev` on Ubuntu 24.04) | Window |
| Windows | WebView2 (bundled with Windows 10 and 11); NSIS only for the installer | Window, packages |
| macOS | Xcode Command Line Tools, macOS 12 or later | Builds |

You don't need to install Task separately: `wails3 task <name>` runs the tasks.

## Quick start

```bash
git clone https://github.com/ai-animation-tools/frameduet.git
cd frameduet
corepack enable
wails3 task deps
wails3 task dev
```

`wails3 task dev` opens the window in development mode: frontend changes apply immediately, settings and the log live in `.task/dev-home`. The interface without Go, in a browser on mocks, is `wails3 task ui`.

## Commands

| Command | What it does |
| --- | --- |
| `wails3 task deps` | Frontend dependencies from `yarn.lock` |
| `wails3 task dev` | Window in development mode; `REAL=true` uses the real user directories |
| `wails3 task ui` | Interface in a browser on mocks, without Go |
| `wails3 task build`, `wails3 task run` | Binary for the current OS in `bin/` and running it |
| `wails3 task check` | Everything before a commit: dependencies, tests, types, linters, docs |
| `wails3 task test`, `wails3 task test:go`, `wails3 task test:frontend` | Go and frontend tests |
| `wails3 task test:e2e` | Playwright end-to-end scenarios on mocks |
| `wails3 task check:editor` | [Build and test the npm package](docs/ci.md#npm-publish) in a separate React project |
| `wails3 task lint`, `wails3 task typecheck`, `wails3 task fmt` | Linters, type checking, formatting |
| `wails3 task check:race` | Core tests under the race detector |
| `wails3 task bindings`, `wails3 task check:bindings` | Regenerate TypeScript bindings; check that they are up to date |
| `wails3 task check:docs`, `wails3 task docs:map` | Check docs and the code map; regenerate the map |
| `wails3 task smoke` | Run the built binary and check that the window opened |
| `wails3 task smoke:desktop` | Linux: run the installed application as if from the menu |
| `wails3 task smoke:package` | Windows and macOS: check installation and startup from built packages |
| `wails3 task package` | All packages for the current OS in `bin/` |
| `wails3 task release:collect` | Packages under release names and the checksum file in `dist/` |
| `wails3 task release:plan`, `wails3 task release:verify`, `wails3 task release:promote` | State before a release, draft verification, publishing |
| `wails3 task version` | The version that goes into the build |
| `wails3 task icons`, `wails3 task icons:derive` | Draw the [FrameDuet icon](docs/packaging.md#иконка) and DMG background or update `.ico` and `.icns` from an existing PNG |

## Repository layout

```text
main.go, desktop.go   entry point and desktop integration
internal/             app (Wails services), appinfo, settings,
                      repodocs (code map), archtest (repository rules)
project/              save projects, recover drafts and access PNG files without Wails
frontend/             React + MUI: src/ (api, store, pages, i18n, theme), editor/, e2e/, bindings/
build/                Wails configuration, icons, Linux, Windows and macOS packages
scripts/              icon (icon generator), smoke-desktop.sh
docs/                 guides and the code map
.github/              check, docs, release, package-smoke workflows; issue and PR templates
Taskfile.yml          tasks
```

The detailed map is [docs/code-map.md](docs/code-map.md).

## Installation

After the first release, packages will be available on the [releases](https://github.com/ai-animation-tools/frameduet/releases/latest) page; `<version>` is the release number without `v`. Packages are not signed — how to open them on Windows and macOS is described in [docs/packaging.md](docs/packaging.md#подписи-нет) (in Russian).

| OS | Package | Installation |
| --- | --- | --- |
| Debian, Ubuntu | `frameduet_<version>_amd64.deb` | `sudo apt install ./frameduet_<version>_amd64.deb` |
| Fedora | `frameduet-<version>.x86_64.rpm` | `sudo dnf install ./frameduet-<version>.x86_64.rpm` |
| Arch Linux | `frameduet-<version>-x86_64.pkg.tar.zst` | `sudo pacman -U frameduet-<version>-x86_64.pkg.tar.zst` |
| Any Linux | `frameduet-<version>-x86_64.AppImage` | `chmod +x` and run; on Ubuntu the first run asks to install an AppArmor profile |
| Windows | `frameduet-<version>-windows-amd64-setup.exe` | Installer, no administrator rights needed |
| Windows | `frameduet-<version>-windows-amd64.exe` | Portable file, no installation |
| macOS | `frameduet-<version>-macos-universal.dmg` | Open the image and move the app to Applications |

SHA-256 checksums are in `SHA256SUMS-linux.txt`, `SHA256SUMS-windows.txt` and `SHA256SUMS-macos.txt` of the same release. An application installed from a package updates from its settings page.

## Documentation

The documentation map is [docs/README.md](docs/README.md): which document owns what and when to update it. The guides are in Russian. The main ones: architecture — [docs/development.md](docs/development.md), desktop integration — [docs/desktop.md](docs/desktop.md), code rules — [docs/code-style.md](docs/code-style.md), interface — [docs/ui.md](docs/ui.md), packages — [docs/packaging.md](docs/packaging.md), releases — [docs/release.md](docs/release.md), CI — [docs/ci.md](docs/ci.md), recipes — [docs/recipes/](docs/recipes/README.md).

## License

[MIT](LICENSE).
