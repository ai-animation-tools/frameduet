package project

import (
	"bytes"
	"errors"
	"image/color"
	"os"
	"path/filepath"
	"testing"
)

func TestSessionPortableCopy(t *testing.T) {
	root := t.TempDir()
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	session := NewSession(library, filepath.Join(root, "recovery"))
	red := color.NRGBA{R: 220, A: 255}
	blue := color.NRGBA{B: 200, A: 255}
	a := snapshotImage(t, library, "alpha", red)
	b := snapshotImage(t, library, "beta", blue)
	doc := EmptyDocument()
	doc.Originals = []Original{a.Original, b.Original}
	doc.Compositions = []Composition{snapshotSheet("first", a), snapshotSheet("second", b)}
	first := makeProjectFolder(t, root, "first")
	path, draftErr, err := session.Save(t.Context(), 0, 1, doc, first)
	if err != nil || draftErr != nil {
		t.Fatalf("первое сохранение: %v / %v", err, draftErr)
	}
	initial := readSnapshotBytes(t, path)
	if _, _, err := session.Save(t.Context(), 0, 1, doc, first); !errors.Is(err, ErrProjectFolder) {
		t.Fatalf("повторное назначение для копии: %v", err)
	}

	second := makeProjectFolder(t, root, "second")
	copied, draftErr, err := session.Save(t.Context(), 0, 1, doc, second)
	if err != nil || draftErr != nil {
		t.Fatalf("сохранить как: %v / %v", err, draftErr)
	}
	doc.Compositions[0].Name = "Изменённая копия"
	if _, draftErr, err := session.Save(t.Context(), 0, 2, doc, ""); err != nil || draftErr != nil {
		t.Fatalf("обновить сохранённую копию: %v / %v", err, draftErr)
	}
	if !bytes.Equal(initial, readSnapshotBytes(t, path)) {
		t.Fatal("правка копии изменила первый проект")
	}
	assertSnapshot(t, path, []color.NRGBA{red, blue}, 2)
	if err := os.RemoveAll(first); err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(root, "moved")
	if err := os.Rename(second, moved); err != nil {
		t.Fatal(err)
	}
	assertSnapshot(t, filepath.Join(moved, filepath.Base(copied)), []color.NRGBA{red, blue}, 2)
}

func TestSessionSerializesDraftAndManualSave(t *testing.T) {
	root := t.TempDir()
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	session := NewSession(library, filepath.Join(root, "recovery"))
	a := snapshotImage(t, library, "alpha", color.NRGBA{R: 210, A: 255})
	b := snapshotImage(t, library, "beta", color.NRGBA{B: 200, A: 255})
	doc := EmptyDocument()
	doc.Originals = []Original{a.Original}
	doc.Compositions = []Composition{snapshotSheet("first", a), snapshotSheet("second", a)}
	main := makeProjectFolder(t, root, "manual")
	path, draftErr, err := session.Save(t.Context(), 0, 1, doc, main)
	if err != nil || draftErr != nil {
		t.Fatalf("ручное сохранение: %v / %v", err, draftErr)
	}
	previous := readSnapshotBytes(t, path)
	originalPath := filepath.Join(main, filepath.FromSlash(a.Path))
	previousOriginal := readSnapshotBytes(t, originalPath)

	draft := doc
	draft.Originals = []Original{a.Original, b.Original}
	draft.Compositions = []Composition{snapshotSheet("first", a), snapshotSheet("second", b)}
	draft.Compositions[0].Frames[0].Content.Crop = &Rect{Width: 2, Height: 1}
	if err := session.WriteDraft(t.Context(), 0, 2, &draft); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(previous, readSnapshotBytes(t, path)) ||
		!bytes.Equal(previousOriginal, readSnapshotBytes(t, originalPath)) {
		t.Fatal("автоматическая запись тронула основную версию")
	}
	assertSnapshot(t, session.draftPath, []color.NRGBA{{R: 210, A: 255}, {B: 200, A: 255}}, 2)

	entered, release := make(chan struct{}), make(chan struct{})
	write := session.writer.replace
	session.writer.replace = func(path string, data []byte, mode os.FileMode) error {
		if path == session.draftPath {
			close(entered)
			<-release
		}
		return write(path, data, mode)
	}
	draftDone := make(chan error, 1)
	go func() { draftDone <- session.WriteDraft(t.Context(), 0, 3, &draft) }()
	<-entered
	saveStarted, saveDone := make(chan struct{}), make(chan error, 1)
	go func() {
		close(saveStarted)
		_, draftErr, err := session.Save(t.Context(), 0, 4, draft, "")
		saveDone <- errors.Join(draftErr, err)
	}()
	<-saveStarted
	close(release)
	if err := errors.Join(<-draftDone, <-saveDone); err != nil {
		t.Fatal(err)
	}
	if err := session.WriteDraft(t.Context(), 0, 3, &doc); err != nil {
		t.Fatal(err)
	}
	if found, err := session.HasDraft(); found || err != nil {
		t.Fatalf("поздняя редакция появилась после сохранения: %v / %v", found, err)
	}
	assertSnapshot(t, path, []color.NRGBA{{R: 210, A: 255}, {B: 200, A: 255}}, 2)
}

func TestSessionRecoveryHandlesNewProjectCorruptionAndDiscard(t *testing.T) {
	root := t.TempDir()
	recovery := filepath.Join(root, "recovery")
	before := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = before.Close() })
	a := snapshotImage(t, before, "alpha", color.NRGBA{R: 210, A: 255})
	doc := EmptyDocument()
	doc.Originals = []Original{a.Original}
	doc.Compositions = []Composition{snapshotSheet("first", a)}
	first := NewSession(before, recovery)
	if err := first.WriteDraft(t.Context(), 0, 1, &doc); err != nil {
		t.Fatal(err)
	}
	if err := before.Close(); err != nil {
		t.Fatal(err)
	}

	after := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = after.Close() })
	reopened := NewSession(after, recovery)
	snapshot, err := reopened.Recover(t.Context())
	if err != nil || reopened.Path() != "" || len(snapshot.Originals) != 1 {
		t.Fatalf("восстановить документ до первого сохранения: %+v / %v", snapshot, err)
	}
	primaryDir := makeProjectFolder(t, root, "primary")
	primary, cleanupErr, err := reopened.Save(t.Context(), snapshot.Generation, 1, snapshot.Document, primaryDir)
	if err != nil || cleanupErr != nil {
		t.Fatalf("сохранить восстановленную редакцию: %v / %v", err, cleanupErr)
	}
	if err := reopened.WriteDraft(t.Context(), snapshot.Generation, 2, &snapshot.Document); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(reopened.draftPath, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := reopened.Recover(t.Context()); !errors.Is(err, ErrInvalidDocument) {
		t.Fatalf("повреждённый черновик: %v", err)
	}
	if reopened.Path() != primary {
		t.Fatal("ошибка восстановления заменила основной документ")
	}
	if err := reopened.DiscardDraft(snapshot.Generation, 2); err != nil {
		t.Fatal(err)
	}
	if found, err := reopened.HasDraft(); found || err != nil {
		t.Fatalf("отброшенный черновик: %v / %v", found, err)
	}
	entries, err := os.ReadDir(filepath.Join(recovery, "originals"))
	if err != nil || len(entries) != 1 {
		t.Fatalf("после отказа должны остаться оригиналы черновика: %v / %v", entries, err)
	}
	assertSnapshot(t, primary, []color.NRGBA{{R: 210, A: 255}}, 1)
}

func makeProjectFolder(t *testing.T, root, leaf string) string {
	t.Helper()
	dir := filepath.Join(root, leaf)
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestSessionKeepsRecoverySeparateFromPrimary(t *testing.T) {
	root := t.TempDir()
	recovery := makeProjectFolder(t, root, "recovery")
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	session := NewSession(library, recovery)
	doc := EmptyDocument()

	recoveryDirs := []string{recovery}
	alias := filepath.Join(root, "alias")
	if err := os.Symlink(recovery, alias); err == nil {
		recoveryDirs = append(recoveryDirs, alias)
	} else if !errors.Is(err, os.ErrPermission) {
		t.Logf("система не создала ссылку на папку: %v", err)
	}

	for _, dir := range recoveryDirs {
		path, cleanupErr, err := session.Save(t.Context(), 0, 1, doc, dir)
		if !errors.Is(err, ErrProjectFolder) || cleanupErr != nil || path != "" {
			t.Fatalf("основная запись в папку черновика %q: путь %q, ошибки %v / %v", dir, path, err, cleanupErr)
		}
	}
	primary := makeProjectFolder(t, root, "primary")
	path, cleanupErr, err := session.Save(t.Context(), 0, 1, doc, primary)
	if err != nil || cleanupErr != nil {
		t.Fatalf("записать основной проект: %v / %v", err, cleanupErr)
	}
	if err := session.WriteDraft(t.Context(), 0, 2, &doc); err != nil {
		t.Fatal(err)
	}
	draftPaths := make([]string, 0, len(recoveryDirs)+1)
	for _, dir := range recoveryDirs {
		draftPaths = append(draftPaths, filepath.Join(dir, documentName))
	}
	fileAlias := filepath.Join(root, "aliased.frameduet")
	if err := os.Symlink(session.draftPath, fileAlias); err == nil {
		draftPaths = append(draftPaths, fileAlias)
	}
	for _, draftPath := range draftPaths {
		if _, err := session.Open(t.Context(), draftPath); !errors.Is(err, ErrProjectFolder) {
			t.Fatalf("черновик %q открыт как основной проект: %v", draftPath, err)
		}
		if found, err := session.HasDraft(); !found || err != nil {
			t.Fatalf("черновик исчез: %v / %v", found, err)
		}
		if session.Path() != path {
			t.Fatal("основной проект подменён черновиком")
		}
	}
	if err := session.DiscardDraft(0, 2); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadDocument(path); err != nil {
		t.Fatalf("после снятия черновика основной проект недоступен: %v", err)
	}
}

func TestSessionKeepsProjectsOutOfTemporaryLibrary(t *testing.T) {
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	session := NewSession(library, t.TempDir())
	item := snapshotImage(t, library, "alpha", color.NRGBA{B: 200, A: 255})
	doc := EmptyDocument()
	doc.Originals = []Original{item.Original}
	for _, dir := range []string{library.dir, filepath.Join(library.dir, "originals")} {
		path, _, err := session.Save(t.Context(), 0, 1, doc, dir)
		if !errors.Is(err, ErrProjectFolder) || path != "" {
			t.Errorf("запись в удаляемый каталог: %q, %v", path, err)
		}
	}
}

func TestSessionProtectsDraftOriginalFromPNGExport(t *testing.T) {
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	recovery := t.TempDir()
	session := NewSession(library, recovery)
	item := snapshotImage(t, library, "alpha", color.NRGBA{B: 200, A: 255})
	doc := EmptyDocument()
	doc.Originals = []Original{item.Original}
	if err := session.WriteDraft(t.Context(), 0, 1, &doc); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(recovery, filepath.FromSlash(item.Path))
	other := snapshotImage(t, library, "beta", color.NRGBA{R: 200, A: 255})
	png := readSnapshotBytes(t, filepath.Join(library.dir, filepath.FromSlash(other.Path)))
	if err := library.WritePNG(path, png); !errors.Is(err, ErrExportOriginal) {
		t.Fatalf("экспорт поверх оригинала восстановления: %v", err)
	}
}
