package main

import (
	"path/filepath"
	"testing"

	"github.com/yarkovaleksei/go-desktop-kit/appdirs"
)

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
