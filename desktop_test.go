package main

import (
	"errors"
	"path/filepath"
	"testing"

	"github.com/yarkovaleksei/go-desktop-kit/appdirs"
)

func TestLaunchProjectPath(t *testing.T) {
	dir := t.TempDir()
	name := "Проект с пробелами.FRAMEDUET"
	path := filepath.Join(dir, name)
	for _, tt := range []struct {
		name string
		args []string
		want string
	}{
		{"обычный запуск", nil, ""},
		{"полный путь", []string{path}, path},
		{"относительный путь", []string{name}, path},
		{"граница аргументов", []string{"--", name}, path},
		{"лишний путь", []string{name, path}, ""},
		{"другое расширение", []string{"Проект с пробелами.json"}, ""},
		{"проверка запуска", []string{"--smoke-report", path}, ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := launchProjectPath(tt.args, dir); got != tt.want {
				t.Errorf("путь %q, ожидается %q", got, tt.want)
			}
		})
	}
	if got := launchProjectPath([]string{name}, ""); got != "" {
		t.Errorf("путь %q при неизвестном каталоге отправителя", got)
	}
}

func TestProjectFolderStart(t *testing.T) {
	home := t.TempDir()
	parent := filepath.Join(home, "Мои проекты")
	path := filepath.Join(parent, "Первая версия", "project.frameduet")
	for _, tt := range []struct{ system, path, want string }{
		{"linux", "", home},
		{"linux", path, parent},
		{"windows", path, ""},
		{"darwin", "", ""},
	} {
		if got := projectFolderStart(appdirs.Env{GOOS: tt.system, Home: home}, tt.path); got != tt.want {
			t.Errorf("%s, проект %q: начальная папка %q, ожидается %q", tt.system, tt.path, got, tt.want)
		}
	}
}

func TestDialogResult(t *testing.T) {
	cancel := errors.New("cancelled by user")
	if path, err := dialogResult("", cancel); path != "" || err != nil {
		t.Fatalf("отмена выбора папки: %q, %v", path, err)
	}
	if paths, err := dialogResult([]string(nil), cancel); len(paths) != 0 || err != nil {
		t.Fatalf("отмена импорта: %q, %v", paths, err)
	}
	if path, err := dialogResult("лист.png", nil); path != "лист.png" || err != nil {
		t.Fatalf("выбор файла: %q, %v", path, err)
	}
	failure := errors.New("cannot open dialog")
	if _, err := dialogResult("", failure); err != failure {
		t.Fatalf("потеряна ошибка диалога: %v", err)
	}
}
