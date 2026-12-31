package app

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/yarkovaleksei/go-desktop-kit/apperr"

	"github.com/ai-animation-tools/frameduet/project"
)

func TestRequestedOpenUsesQueueAndPreservesCurrentProject(t *testing.T) {
	dir := t.TempDir()
	library := project.NewWorkingLibrary(dir)
	t.Cleanup(func() {
		if err := library.Close(); err != nil {
			t.Error(err)
		}
	})
	session := project.NewSession(library, t.TempDir())
	service := NewProjectService(ProjectOptions{Session: session})
	first := filepath.Join(dir, "Проект А.frameduet")
	second := filepath.Join(dir, "Проект Б.frameduet")
	broken := filepath.Join(dir, "Повреждён.frameduet")
	doc := project.EmptyDocument()
	encoded, err := project.EncodeDocument(doc)
	if err != nil {
		t.Fatal(err)
	}
	for path, data := range map[string][]byte{first: encoded, second: encoded, broken: []byte("неверный JSON")} {
		if err := os.WriteFile(path, data, 0o600); err != nil {
			t.Fatal(err)
		}
	}

	for _, path := range []string{first, first, broken, second} {
		QueueProjectOpen(service, path)
	}
	if !service.HasRequestedOpen() {
		t.Fatal("первый запрос потерян до готовности интерфейса")
	}
	service.beginLibraryDrop()
	service.beginLibraryDrop()
	if service.HasRequestedOpen() || service.LibraryDropApplied() {
		t.Fatal("запрос доступен во время незавершённого импорта")
	}
	deferred, err := service.ResolveRequestedOpen(t.Context(), true)
	if err != nil || deferred != nil || !service.LibraryDropApplied() || !service.HasRequestedOpen() {
		t.Fatalf("запрос не дождался результата последнего импорта: %+v, %v", deferred, err)
	}
	view, err := service.ResolveRequestedOpen(t.Context(), true)
	if err != nil || view == nil || view.Path != first {
		t.Fatalf("первый проект: %+v, %v", view, err)
	}
	doc.Collections = []project.Collection{{ID: "test", Name: "Правки", Members: []project.Reference{}}}
	if err := session.WriteDraft(t.Context(), view.Generation, 1, &doc); err != nil {
		t.Fatal(err)
	}

	if !service.HasRequestedOpen() {
		t.Fatal("следующий запрос потерян при отсеве повтора")
	}
	invalid, err := service.ResolveRequestedOpen(t.Context(), true)
	var appErr *apperr.Error
	if invalid != nil || !errors.As(err, &appErr) || appErr.Code != CodeProjectOpen {
		t.Fatalf("повреждённый проект: %+v, %v", invalid, err)
	}
	if found, err := session.HasDraft(); !found || err != nil || session.Path() != first ||
		library.Generation() != view.Generation {
		t.Fatalf("ошибка открытия сменила документ или черновик: %q, %t, %v", session.Path(), found, err)
	}
	if !service.HasRequestedOpen() {
		t.Fatal("последний запрос потерян после ошибки")
	}
	canceled, err := service.ResolveRequestedOpen(t.Context(), false)
	if err != nil || canceled != nil || session.Path() != first || service.HasRequestedOpen() {
		t.Fatalf("отмена: %+v, %v, путь %q", canceled, err, session.Path())
	}
}
