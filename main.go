// FrameDuet — десктоп-приложение на Wails 3 и React.
//
// main.go только собирает зависимости: каталоги, журнал, настройки, сервисы,
// окно. Код, который знает о Wails, живёт здесь и в internal/app; ядро в
// internal/ от него не зависит.
package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/yarkovaleksei/go-desktop-kit/appdirs"
	"github.com/yarkovaleksei/go-desktop-kit/applog"
	"github.com/yarkovaleksei/go-desktop-kit/smoke"
	"github.com/yarkovaleksei/go-desktop-kit/updater"
	"github.com/yarkovaleksei/go-desktop-kit/wailsx"

	"github.com/ai-animation-tools/frameduet/internal/app"
	"github.com/ai-animation-tools/frameduet/internal/appinfo"
	"github.com/ai-animation-tools/frameduet/internal/layouts"
	"github.com/ai-animation-tools/frameduet/internal/settings"
	"github.com/ai-animation-tools/frameduet/project"
)

// version задаётся при сборке флагом -ldflags "-X main.version=…" из тега vX.Y.Z.
var version = "0.0.1-dev"

// packageFormat — формат пакета этой сборки (deb, dmg, nsis, …). Его вшивают
// задачи упаковки флагом -ldflags "-X main.packageFormat=…"; пакеты Linux
// вместо этого ставят файл-метку (updater.Naming.Marker). Пусто — сборка из
// исходников, обновление из приложения недоступно.
var packageFormat = ""

// Размер окна при запуске и минимальный размер.
const (
	windowWidth     = 1280
	windowHeight    = 800
	windowMinWidth  = 960
	windowMinHeight = 600
)

// defaultSmokeTimeout — сколько smoke-режим ждёт ответа фронтенда.
const defaultSmokeTimeout = 30 * time.Second

// Собранный фронтенд встраивается в бинарь.
//
//go:embed all:frontend/dist
var assets embed.FS

// Иконка приложения. На Linux Wails 3 с GTK 4 её не применяет: иконку окна
// там берёт рабочий стол из установленного .desktop-файла (D-041).
//
//go:embed build/appicon.png
var appIcon []byte

func main() {
	os.Exit(run())
}

// run запускает приложение и возвращает код выхода: ненулевой, если
// приложение не запустилось или smoke-проверка не пройдена.
func run() int {
	showVersion := flag.Bool("version", false, "напечатать версию и выйти")
	smokeReport := flag.String("smoke-report", "", "проверка запуска: дождаться ответа фронтенда, записать отчёт JSON в этот файл и выйти")
	smokeTimeout := flag.Duration("smoke-timeout", defaultSmokeTimeout, "сколько проверка запуска ждёт ответа фронтенда")
	flag.Parse()

	format := detectFormat()
	if *showVersion {
		fmt.Println(versionLine(format))
		return 0
	}
	if *smokeReport != "" && *smokeTimeout <= 0 {
		fmt.Fprintln(os.Stderr, "--smoke-timeout должен быть положительным")
		return 2
	}

	env := appdirs.FromEnvironment()
	dirs, err := appdirs.Resolve(appinfo.Slug, appinfo.EnvPrefix, env)
	if err != nil {
		fmt.Fprintf(os.Stderr, "каталоги приложения не определены: %v\n", err)
		return 1
	}

	// Без журнала приложение работает: записи идут в stderr.
	var crash *applog.Crash
	appLog, err := applog.Open(applog.Options{Path: filepath.Join(dirs.Logs, appinfo.Slug+".log")})
	if err != nil {
		slog.Error("журнал не открыт, записи идут в stderr", "error", err)
	} else {
		defer appLog.Close()
		slog.SetDefault(appLog.Logger())
		crash = appLog.PreviousCrash()
	}
	log := slog.Default()
	log.Info("запуск", "version", version, "format", string(format), "os", runtime.GOOS, "arch", runtime.GOARCH)

	store := settings.New(filepath.Join(dirs.Config, "settings.json"))
	if _, err := store.Open(); err != nil {
		log.Warn("настройки не прочитаны, действуют умолчания", "path", store.Path(), "error", err)
	}

	updates := wailsx.NewUpdatesService(updater.Options{
		App:      appinfo.Slug,
		Repo:     appinfo.Repo,
		Current:  version,
		Format:   format,
		Dir:      filepath.Join(dirs.Data, "updates"),
		AppImage: os.Getenv("APPIMAGE"),
		Log:      log,
	})

	var wailsApp *application.App
	var check *smokeCheck
	if *smokeReport != "" {
		check = &smokeCheck{result: smoke.New(*smokeReport), log: log}
	}

	var frontendReady, closeApproved atomic.Bool
	smokeReady := check.onReady(func() { wailsApp.Quit() })
	appService := app.NewAppService(app.AppOptions{
		Version: version,
		Format:  format,
		Dirs:    dirs,
		Log:     log,
		Crash:   crash,
		OnFrontendReady: func() {
			frontendReady.Store(true)
			if smokeReady != nil {
				smokeReady()
			}
		},
	})
	settingsService := app.NewSettingsService(app.SettingsOptions{Store: store, Log: log})
	layoutService := app.NewLayoutService(layouts.New(filepath.Join(dirs.Data, "layouts.json")), log)

	// window объявлен до application.New: повторный запуск показывает окно,
	// которое создаётся после.
	var window *application.WebviewWindow
	library := project.NewWorkingLibrary(dirs.Cache)
	defer func() {
		if err := library.Close(); err != nil {
			log.Warn("рабочая библиотека не удалена", "error", err)
		}
	}()
	session, cancelSession := context.WithCancel(context.Background())
	defer cancelSession()
	libraryService := app.NewLibraryService(app.LibraryOptions{
		Library: library, Log: log,
		Pick: func(title, filter string) ([]string, error) {
			return dialogResult(wailsApp.Dialog.OpenFile().
				AttachToWindow(window).
				SetTitle(title).
				AddFilter(filter, "*.png;*.PNG;*.jpg;*.JPG;*.jpeg;*.JPEG;*.webp;*.WEBP").
				PromptForMultipleSelection())
		},
	})

	directoryDialog := func(title string) *application.OpenFileDialogStruct {
		return wailsApp.Dialog.OpenFile().
			AttachToWindow(window).
			SetTitle(title).
			CanChooseFiles(false).
			CanChooseDirectories(true).
			CanCreateDirectories(true)
	}
	exportService := app.NewExportService(app.ExportOptions{
		Library: library, Log: log,
		Pick: func(title, filename string) (string, error) {
			dialog := wailsApp.Dialog.SaveFile()
			dialog.SetOptions(&application.SaveFileDialogOptions{
				Title: title, Filename: filename, Window: window, CanCreateDirectories: true,
			})
			return dialogResult(dialog.AddFilter("PNG", "*.png;*.PNG").PromptForSingleSelection())
		},
		PickDirectory: func(title string) (string, error) {
			return dialogResult(directoryDialog(title).PromptForSingleSelection())
		},
		ConfirmReplace: func(ctx context.Context, labels app.PNGExportLabels, conflicts []string) bool {
			choice := make(chan bool, 1)
			dialog := wailsApp.Dialog.Question().
				AttachToWindow(window).
				SetTitle(labels.Title).
				SetMessage(labels.Conflict + "\n\n" + strings.Join(conflicts, "\n"))
			dialog.AddButton(labels.Replace).OnClick(func() { choice <- true })
			dialog.AddButton(labels.Cancel).SetAsDefault().SetAsCancel().OnClick(func() { choice <- false })
			dialog.Show()
			select {
			case replace := <-choice:
				return replace
			case <-ctx.Done():
				return false
			}
		},
	})

	projects := project.NewSession(library, filepath.Join(dirs.Data, "recovery"))
	projectService := app.NewProjectService(app.ProjectOptions{
		Session: projects,
		Log:     log,
		PickProject: func(title, filter string) (string, error) {
			return dialogResult(wailsApp.Dialog.OpenFile().
				AttachToWindow(window).
				SetTitle(title).
				AddFilter(filter, "*.frameduet;*.FRAMEDUET").
				PromptForSingleSelection())
		},
		PickDirectory: func(title string) (string, error) {
			return dialogResult(directoryDialog(title).SetDirectory(projectFolderStart(env, projects.Path())).PromptForSingleSelection())
		},
		FinishClose: func() {
			closeApproved.Store(true)
			window.Close()
		},
	})
	queueProject := func(args []string, cwd string) {
		if check != nil {
			return
		}
		if path := launchProjectPath(args, cwd); path != "" {
			app.QueueProjectOpen(projectService, path)
		}
	}
	cwd, _ := os.Getwd()
	queueProject(flag.Args(), cwd)

	// Kit задаёт ключ экземпляра по каталогу настроек. Сохраняем также
	// WorkingDir второго запуска для разрешения его относительного пути.
	singleInstance := wailsx.SingleInstance(appinfo.ProductID, dirs.Config, nil)
	if !slices.Contains(os.Args, wailsx.HiddenFlag) {
		allowInstanceFocus(singleInstance.UniqueID)
	}
	singleInstance.OnSecondInstanceLaunch = func(data application.SecondInstanceData) {
		if slices.Contains(data.Args, wailsx.HiddenFlag) {
			return
		}
		if len(data.Args) > 0 {
			queueProject(data.Args[1:], data.WorkingDir)
		}
		log.Info("повторный запуск: показать окно")
		if frontendReady.Load() {
			showWindow(window)
		}
	}
	requestClose := func() bool {
		if closeApproved.Load() || !frontendReady.Load() || check != nil {
			return true
		}
		wailsx.Emit(app.EventProjectClosing, true)
		return false
	}

	services := []application.Service{
		application.NewService(appService),
		application.NewService(settingsService),
		application.NewService(layoutService),
		application.NewService(libraryService),
		application.NewService(exportService),
		application.NewService(projectService),
		application.NewService(updates),
	}
	wailsApp = application.New(application.Options{
		Name:        appinfo.Name,
		Description: appinfo.Description,
		Icon:        appIcon,
		Logger:      log,
		Services:    services,
		ShouldQuit:  requestClose,
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: app.LibraryAssets(library, log),
		},
		// Linux и Windows завершают приложение при закрытии последнего окна по умолчанию.
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
		SingleInstance: singleInstance,
	})

	// Повторный запуск видит незакрытый маркер работающего окна и выходит
	// внутри application.New. Только основной экземпляр сообщает о прошлом сбое.
	if crash != nil {
		log.Warn("прошлый сеанс завершился не штатно", "startedAt", crash.StartedAt)
	}

	// MinWidth и MinHeight обязательны: без них окно GTK 4 может открыться размером 1×1.
	// Сохранённые размер, положение и разворот подставляет RestoreWindow, а
	// TrackWindow запоминает их при закрытии и выходе (D-037). На Linux GTK 4
	// не применяет начальный размер надёжно, и до запуска экраны неизвестны;
	// обход — внутри wailsx (D-040), здесь кода для этого нет.
	windowFile := filepath.Join(dirs.Config, "window.json")
	windowOptions := application.WebviewWindowOptions{
		Title:          appinfo.Name,
		Width:          windowWidth,
		Height:         windowHeight,
		MinWidth:       windowMinWidth,
		MinHeight:      windowMinHeight,
		URL:            "/",
		EnableFileDrop: true,
	}
	wailsx.RestoreWindow(wailsApp, &windowOptions, windowFile)
	window = wailsApp.Window.NewWithOptions(windowOptions)
	wailsx.TrackWindow(window, windowFile)
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		if !requestClose() {
			event.Cancel()
		}
	})
	app.ReceiveLibraryDrops(session, window, libraryService, projectService)

	defer handleSignals(wailsApp, log)()

	if check != nil {
		timer := time.AfterFunc(*smokeTimeout, func() {
			check.finish(smoke.Report{Error: fmt.Sprintf("фронтенд не ответил за %s", *smokeTimeout)})
			wailsApp.Quit()
		})
		defer timer.Stop()
	}

	runErr := wailsApp.Run()
	if runErr != nil {
		log.Error("приложение завершилось с ошибкой", "error", runErr)
	}
	if check != nil {
		// Исход принимается один: если фронтенд или таймер уже ответили, это ничего не меняет.
		check.finish(smoke.Report{Error: "приложение завершилось до ответа фронтенда"})
		log.Info("проверка запуска завершена", "passed", check.result.Passed(), "report", *smokeReport)
		if !check.result.Passed() {
			return 1
		}
	}
	if runErr != nil {
		return 1
	}
	return 0
}

// showWindow показывает окно и выводит его на передний план.
func showWindow(w *application.WebviewWindow) {
	w.Show()
	w.Focus()
}

// detectFormat определяет формат пакета этой сборки (D-047).
func detectFormat() updater.Format {
	exe, err := os.Executable()
	if err == nil {
		if real, err := filepath.EvalSymlinks(exe); err == nil {
			exe = real
		}
	}
	naming := updater.Naming{App: appinfo.Slug}
	return naming.DetectFormat(packageFormat, runtime.GOOS, exe, os.Getenv("APPIMAGE"), os.ReadFile)
}

// versionLine — строка --version: «FrameDuet 1.2.3 (linux/amd64; deb)».
func versionLine(f updater.Format) string {
	format := string(f)
	if f == updater.FormatNone {
		format = "source"
	}
	return fmt.Sprintf("%s %s (%s/%s; %s)", appinfo.Name, version, runtime.GOOS, runtime.GOARCH, format)
}

// smokeCheck — проверка запуска: окно открылось и фронтенд вызвал
// AppService.FrontendReady. Исход пишет kit/smoke в файл отчёта.
type smokeCheck struct {
	result *smoke.Result
	log    *slog.Logger
}

// onReady возвращает обработчик готовности фронтенда: записать успех и выйти
// через quit. Без smoke-режима (nil) — nil, и FrontendReady ничего не делает.
func (c *smokeCheck) onReady(quit func()) func() {
	if c == nil {
		return nil
	}
	return func() {
		c.finish(smoke.Report{FrontendReady: true})
		quit()
	}
}

// finish принимает исход проверки; принят будет только первый.
func (c *smokeCheck) finish(rep smoke.Report) {
	rep.App = appinfo.Name
	rep.Version = version
	if err := c.result.Complete(rep); err != nil {
		c.log.Error("отчёт проверки запуска не записан", "error", err)
	}
}
