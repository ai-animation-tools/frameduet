package app

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/ai-animation-tools/frameduet/project"
	"github.com/yarkovaleksei/go-desktop-kit/apperr"
)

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
