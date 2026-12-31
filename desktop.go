package main

import (
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/yarkovaleksei/go-desktop-kit/appdirs"
)

// launchProjectPath принимает один позиционный путь. Относительный путь
// повторного запуска считается от каталога отправителя.
func launchProjectPath(args []string, workingDir string) string {
	if len(args) > 0 && args[0] == "--" {
		args = args[1:]
	}
	if len(args) != 1 || !strings.EqualFold(filepath.Ext(args[0]), ".frameduet") {
		return ""
	}
	path := args[0]
	if !filepath.IsAbs(path) {
		if !filepath.IsAbs(workingDir) || filepath.VolumeName(path) != "" {
			return ""
		}
		path = filepath.Join(workingDir, path)
	}
	return filepath.Clean(path)
}

// handleSignals даёт Wails штатно завершить сеанс и сохранить состояние окна.
func handleSignals(a *application.App, log *slog.Logger) func() {
	signals := make(chan os.Signal, 1)
	done := make(chan struct{})
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	go func() {
		select {
		case sig := <-signals:
			log.Info("сигнал завершения", "signal", sig.String())
			a.Quit()
		case <-done:
		}
	}()
	return func() {
		signal.Stop(signals)
		close(done)
	}
}

// При старте в «Недавних» GNOME может скрывать создание папок и после
// перехода домой. В других системах сохраняем штатный выбор начального каталога.
func projectFolderStart(env appdirs.Env, path string) string {
	if env.GOOS != "linux" {
		return ""
	}
	if path == "" {
		return env.Home
	}
	// У каждой версии своя папка. Предлагаем создать новую рядом с ней.
	return filepath.Dir(filepath.Dir(path))
}

// dialogResult приводит отмену к пустому выбору, как ожидают сервисы.
// В Wails 3.0.0 Windows возвращает cfd.ErrorCancelled из internal-пакета.
// Снаружи доступен только точный текст этой ошибки. При обновлении Wails
// нужно перепроверить отмену в системных диалогах выбора и сохранения.
func dialogResult[T string | []string](value T, err error) (T, error) {
	if err != nil && err.Error() == "cancelled by user" {
		var empty T
		return empty, nil
	}
	return value, err
}
