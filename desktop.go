package main

import (
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/yarkovaleksei/go-desktop-kit/appdirs"
)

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
