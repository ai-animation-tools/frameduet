package archtest

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/ai-animation-tools/frameduet/internal/appinfo"
)

// TestWindowsProjectAssociation проверяет контракт установщика и на Linux.
// Установку и выбор программы в Проводнике этот тест не запускает.
func TestWindowsProjectAssociation(t *testing.T) {
	root := filepath.Join(moduleRoot(t), "build", "windows")
	readScript := func(name string) string {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(root, "nsis", name))
		if err != nil {
			t.Fatal(err)
		}
		return strings.ReplaceAll(string(data), "\r\n", "\n")
	}
	installer := readScript("project.nsi")
	if !strings.Contains(installer, `!include "project-association.nsh"`) {
		t.Fatal("сценарий установщика не подключает регистрацию проектов")
	}
	install, uninstall, found := strings.Cut(installer, `Section "uninstall"`)
	if !found {
		t.Fatal("в сценарии установщика отсутствует секция удаления")
	}
	for _, section := range []struct{ script, macro string }{
		{install, "frameduet.associateProject"},
		{uninstall, "frameduet.unassociateProject"},
	} {
		call := `!if "${WAILS_INSTALL_SCOPE}" == "user"` + "\n        !insertmacro " + section.macro + "\n    !endif"
		if !strings.Contains(section.script, call) {
			t.Errorf("вызов %s должен выполняться при установке для текущего пользователя", section.macro)
		}
	}

	association := readScript("project-association.nsh")
	for _, line := range []string{
		`!define FRAMEDUET_PROJECT_PROGID "` + appinfo.Name + `.Project"`,
		`!define FRAMEDUET_PROJECT_CLASS "Software\Classes\${FRAMEDUET_PROJECT_PROGID}"`,
		`!define FRAMEDUET_PROJECT_OPEN_WITH "Software\Classes\.frameduet\OpenWithProgids"`,
		`!define FRAMEDUET_PROJECT_COMMAND "$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\" $\"%1$\""`,
		`File "..\project.ico"`,
	} {
		if !strings.Contains(association, line) {
			t.Errorf("в регистрации проекта отсутствует %q", line)
		}
	}
	if _, err := os.Stat(filepath.Join(root, "project.ico")); err != nil {
		t.Error(err)
	}

	// Общий раздел расширения изменяется только в своей записи «Открыть с помощью».
	var changes []string
	for line := range strings.SplitSeq(association, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "WriteReg") || strings.HasPrefix(line, "DeleteReg") {
			changes = append(changes, line)
		}
	}
	want := []string{
		`WriteRegStr HKCU "${FRAMEDUET_PROJECT_CLASS}" "" "` + appinfo.Name + ` Project"`,
		`WriteRegStr HKCU "${FRAMEDUET_PROJECT_CLASS}\DefaultIcon" "" "$\"$INSTDIR\project.ico$\",0"`,
		`WriteRegStr HKCU "${FRAMEDUET_PROJECT_CLASS}\shell\open\command" "" "${FRAMEDUET_PROJECT_COMMAND}"`,
		`WriteRegStr HKCU "${FRAMEDUET_PROJECT_OPEN_WITH}" "${FRAMEDUET_PROJECT_PROGID}" ""`,
		`DeleteRegValue HKCU "${FRAMEDUET_PROJECT_OPEN_WITH}" "${FRAMEDUET_PROJECT_PROGID}"`,
		`DeleteRegKey HKCU "${FRAMEDUET_PROJECT_CLASS}"`,
	}
	if !slices.Equal(changes, want) {
		t.Errorf("команды изменения реестра = %q, ожидаются %q", changes, want)
	}
	if !strings.Contains(association, `ReadRegStr $0 HKCU "${FRAMEDUET_PROJECT_CLASS}\shell\open\command" ""`+"\n"+
		`    ${If} $0 == "${FRAMEDUET_PROJECT_COMMAND}"`) {
		t.Error("перед удалением регистрации нужно сверить команду с каталогом деинсталлятора")
	}
}
