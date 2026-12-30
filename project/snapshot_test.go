package project

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"syscall"
	"testing"
)

func snapshotImage(t *testing.T, library *WorkingLibrary, name string, tint color.NRGBA) ImportedOriginal {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 3, 2))
	for y := range 2 {
		for x := range 3 {
			img.SetNRGBA(x, y, tint)
		}
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, img); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), name+".png")
	if err := os.WriteFile(path, encoded.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	item, err := library.Import(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	return item
}

func snapshotSheet(id string, item ImportedOriginal) Composition {
	return Composition{
		ID: id, Name: id, Canvas: Canvas{Width: 3, Height: 2},
		Frames: []Frame{{
			ID: "frame", Rect: Rect{Width: 3, Height: 2},
			Content: &FrameContent{Source: Reference{Kind: "original", ID: item.ID}, Fit: "contain"},
		}},
	}
}

func readSnapshotBytes(t *testing.T, path string) []byte {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestWriteSnapshotKeepsPreviousDocumentAndOriginalsOnFailure(t *testing.T) {
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	red := color.NRGBA{R: 220, A: 255}
	green := color.NRGBA{G: 200, A: 255}
	a := snapshotImage(t, library, "alpha", red)
	second := snapshotImage(t, library, "second", green)
	doc := EmptyDocument()
	doc.Originals = []Original{a.Original, second.Original}
	doc.Compositions = []Composition{snapshotSheet("first", a), snapshotSheet("second", second)}
	path := filepath.Join(t.TempDir(), "project.frameduet")
	if err := library.WriteSnapshot(t.Context(), path, doc); err != nil {
		t.Fatal(err)
	}
	previous := readSnapshotBytes(t, path)
	originals := make(map[string][]byte)
	for _, original := range doc.Originals {
		source := filepath.Join(filepath.Dir(path), filepath.FromSlash(original.Path))
		originals[source] = readSnapshotBytes(t, source)
	}
	blue := color.NRGBA{B: 200, A: 255}
	b := snapshotImage(t, library, "beta", blue)
	// В B другой оригинал претендует на путь, от которого зависит A.
	bOriginal := b.Original
	bOriginal.Path = a.Path
	next := doc
	next.Originals = append(append([]Original{}, doc.Originals...), bOriginal)
	next.Compositions = []Composition{snapshotSheet("first", b), doc.Compositions[1]}

	for _, fail := range []struct {
		name      string
		configure func(*snapshotWriter)
	}{
		{"нехватка места при копировании", func(w *snapshotWriter) {
			w.copy = func(destination io.Writer, source io.Reader) (int64, error) {
				n, err := io.CopyN(destination, source, 12)
				if err != nil {
					return n, err
				}
				return n, syscall.ENOSPC
			}
		}},
		{"отказ замены JSON", func(w *snapshotWriter) {
			w.replace = func(string, []byte, os.FileMode) error { return syscall.EACCES }
		}},
	} {
		t.Run(fail.name, func(t *testing.T) {
			w := newSnapshotWriter()
			fail.configure(&w)
			if err := library.writeSnapshot(t.Context(), path, next, w); err == nil {
				t.Fatal("запись завершилась без ожидаемого отказа")
			}
			if !bytes.Equal(previous, readSnapshotBytes(t, path)) {
				t.Fatal("JSON предыдущего сохранения изменился")
			}
			for source, prior := range originals {
				if !bytes.Equal(prior, readSnapshotBytes(t, source)) {
					t.Fatalf("оригинал изменился: %s", source)
				}
			}
			assertSnapshot(t, path, []color.NRGBA{red, green}, len(doc.Originals))
		})
	}
	if err := library.WriteSnapshot(t.Context(), path, next); err != nil {
		t.Fatal(err)
	}
	assertSnapshot(t, path, []color.NRGBA{blue, green}, len(next.Originals))
	if _, err := library.ImportInto(context.Background(), "absent", library.Generation()+1); !errors.Is(err, ErrDocumentReplaced) {
		t.Fatalf("посторонний импорт: %v", err)
	}
}

func assertSnapshot(t *testing.T, path string, tints []color.NRGBA, originals int) {
	t.Helper()
	reopened := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = reopened.Close() })
	snapshot, err := reopened.ReadSnapshot(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Originals) != originals || len(snapshot.Document.Compositions) != len(tints) {
		t.Fatalf("неполный комплект: %+v", snapshot.Document)
	}
	for i, sheet := range snapshot.Document.Compositions {
		id := sheet.Frames[0].Content.Source.ID
		err := reopened.ReadOriginal(id, func(_ ImportedOriginal, file *os.File) error {
			img, err := png.Decode(file)
			if err == nil && color.NRGBAModel.Convert(img.At(1, 1)) != tints[i] {
				t.Fatalf("лист %q получил неверный исходный PNG", sheet.ID)
			}
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}

func TestReadSnapshotFailureLeavesWorkingLibrary(t *testing.T) {
	library := NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	item := snapshotImage(t, library, "alpha", color.NRGBA{R: 255, A: 255})
	doc := EmptyDocument()
	doc.Originals = []Original{item.Original}
	path := filepath.Join(t.TempDir(), "example.frameduet")
	data, err := EncodeDocument(doc)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := library.ReadSnapshot(t.Context(), path); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("отсутствующий оригинал: %v", err)
	}
	if library.Generation() != 0 {
		t.Fatal("прежняя библиотека заменена")
	}
	if err := library.ReadOriginal(item.ID, func(actual ImportedOriginal, _ *os.File) error {
		if !reflect.DeepEqual(actual, item) {
			t.Fatal("прежний оригинал изменился")
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}
