package app

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/ai-animation-tools/frameduet/project"
	"github.com/yarkovaleksei/go-desktop-kit/apperr"
)

func TestSavePNGs(t *testing.T) {
	dir := t.TempDir()
	library := project.NewWorkingLibrary(dir)
	t.Cleanup(func() {
		if err := library.Close(); err != nil {
			t.Error(err)
		}
	})
	output := markerPNG(t, 6)
	original := markerPNG(t, 2)
	put := func(name string, data []byte) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	check := func(name string, expected []byte) {
		t.Helper()
		got, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil || !bytes.Equal(got, expected) {
			t.Fatalf("файл %q: содержимое не совпадает, ошибка %v", name, err)
		}
	}

	put("original.png", original)
	if _, err := library.Import(t.Context(), filepath.Join(dir, "original.png")); err != nil {
		t.Fatal(err)
	}
	put("overwritten.png", original)
	if err := os.Mkdir(filepath.Join(dir, "blocked.png"), 0o700); err != nil {
		t.Fatal(err)
	}
	files := []project.PNGFile{
		{Name: "new.png", Data: output},
		{Name: "overwritten.png", Data: output},
		{Name: "blocked.png", Data: output},
		{Name: "original.png", Data: output},
		{Name: "last.png", Data: output},
	}
	labels := PNGExportLabels{Title: "Папка экспорта"}
	chosen := ""
	proceed := false
	confirmations := 0
	service := NewExportService(ExportOptions{
		Library: library,
		PickDirectory: func(title string) (string, error) {
			if title != labels.Title {
				t.Fatalf("заголовок: %q", title)
			}
			return chosen, nil
		},
		ConfirmReplace: func(_ context.Context, given PNGExportLabels, conflicts []string) bool {
			confirmations++
			if given != labels || !slices.Equal(conflicts, []string{"overwritten.png", "original.png"}) {
				t.Fatalf("подтверждение: %+v, %v", given, conflicts)
			}
			check("overwritten.png", original)
			if _, err := os.Stat(filepath.Join(dir, "new.png")); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("запись началась до подтверждения: %v", err)
			}
			return proceed
		},
	})
	result, err := service.SavePNGs(t.Context(), files, labels)
	if err != nil || !result.Canceled || confirmations != 0 {
		t.Fatalf("отмена выбора папки: %+v, %v", result, err)
	}
	chosen = dir
	result, err = service.SavePNGs(t.Context(), files, labels)
	if err != nil || !result.Canceled || confirmations != 1 || len(result.Written) != 0 || len(result.Failed) != 0 {
		t.Fatalf("отказ от замены: %+v, %v", result, err)
	}
	check("overwritten.png", original)
	proceed = true
	result, err = service.SavePNGs(t.Context(), files, labels)
	if err != nil || result.Canceled || confirmations != 2 || !slices.Equal(result.Written, []string{"new.png", "overwritten.png", "last.png"}) ||
		!slices.Equal(result.Failed, []PNGExportFailure{{Name: "blocked.png", Code: CodeExportWrite}, {Name: "original.png", Code: CodeExportOriginal}}) {
		t.Fatalf("частичная запись: %+v, %v", result, err)
	}
	for _, name := range result.Written {
		check(name, output)
	}
	check("original.png", original)
}

func markerPNG(t *testing.T, width int) []byte {
	t.Helper()
	picture := image.NewNRGBA(image.Rect(0, 0, width, 2))
	picture.SetNRGBA(1, 0, color.NRGBA{B: 224, A: 255})
	var output bytes.Buffer
	if err := png.Encode(&output, picture); err != nil {
		t.Fatal(err)
	}
	return output.Bytes()
}

func TestSavePNG(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "source.png")
	source := markerPNG(t, 2)
	if err := os.WriteFile(path, source, 0o600); err != nil {
		t.Fatal(err)
	}
	library := project.NewWorkingLibrary(dir)
	t.Cleanup(func() {
		if err := library.Close(); err != nil {
			t.Error(err)
		}
	})
	item, err := library.Import(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(dir, "moved.png")
	if err := os.Rename(path, moved); err != nil {
		t.Fatal(err)
	}
	var copyPath string
	if err := library.ReadOriginal(item.ID, func(_ project.ImportedOriginal, f *os.File) error {
		copyPath = f.Name()
		return nil
	}); err != nil {
		t.Fatal(err)
	}

	output := markerPNG(t, 8)
	destination := filepath.Join(dir, "sheet.png")
	if err := os.WriteFile(destination, source, 0o600); err != nil {
		t.Fatal(err)
	}
	var chosen string
	var pickerErr error
	service := NewExportService(ExportOptions{
		Library: library,
		Pick: func(title, filename string) (string, error) {
			if title != "Экспорт PNG" || filename != "Лист.png" {
				t.Fatalf("параметры диалога: %q, %q", title, filename)
			}
			return chosen, pickerErr
		},
	})
	save := func(data []byte) error {
		return service.SavePNG(t.Context(), data, "Экспорт PNG", "Лист.png")
	}
	assertCode := func(err error, code string) {
		t.Helper()
		var appErr *apperr.Error
		if !errors.As(err, &appErr) || appErr.Code != code {
			t.Fatalf("ошибка %v, ожидался код %q", err, code)
		}
	}
	assertSource := func(testPath string) {
		t.Helper()
		current, err := os.ReadFile(testPath)
		if err != nil || !bytes.Equal(current, source) {
			t.Fatalf("прежний файл %q изменился: %v", testPath, err)
		}
	}

	if err := save(output); err != nil {
		t.Fatal(err)
	}
	assertSource(destination)
	pickerErr = errors.New("диалог недоступен")
	assertCode(save(output), CodeExportPick)
	pickerErr = nil

	for _, chosen = range []string{moved, copyPath} {
		assertCode(save(output), CodeExportOriginal)
		assertSource(chosen)
	}
	alias := filepath.Join(dir, "source-alias.png")
	if err := os.Link(moved, alias); err == nil {
		chosen = alias
		assertCode(save(output), CodeExportOriginal)
		assertSource(alias)
	}
	chosen = filepath.Join(dir, "missing", "sheet.png")
	assertCode(save(output), CodeExportWrite)
	chosen = filepath.Join(dir, "invalid.txt")
	assertCode(save(output), CodeExportExtension)
	chosen = destination
	assertCode(save([]byte("invalid")), CodeExportWrite)
	assertSource(destination)

	if err := save(output); err != nil {
		t.Fatal(err)
	}
	pixels, err := project.ReadPNG(destination)
	if err != nil {
		t.Fatal(err)
	}
	if pixels.Bounds() != image.Rect(0, 0, 8, 2) ||
		color.NRGBAModel.Convert(pixels.At(0, 0)) != (color.NRGBA{}) ||
		color.NRGBAModel.Convert(pixels.At(1, 0)) != (color.NRGBA{B: 224, A: 255}) {
		t.Fatal("размер или цветовые метки PNG не совпали")
	}
}
