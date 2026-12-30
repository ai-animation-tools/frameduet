package project_test

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"testing"

	"github.com/ai-animation-tools/frameduet/project"
)

func TestWorkingLibraryKeepsIndependentCopies(t *testing.T) {
	library := project.NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() {
		if err := library.Close(); err != nil {
			t.Fatal(err)
		}
	})
	firstPath := filepath.Join(t.TempDir(), "sample.png")
	secondPath := filepath.Join(t.TempDir(), "sample.png")
	aliasPath := filepath.Join(t.TempDir(), "different.png")
	firstData := encodePNG(t, color.NRGBA{R: 220, A: 180})
	secondData := encodePNG(t, color.NRGBA{B: 150, A: 255})
	writeImage(t, firstPath, firstData)
	writeImage(t, secondPath, secondData)
	writeImage(t, aliasPath, firstData)
	first := importImage(t, library, firstPath)
	second := importImage(t, library, secondPath)
	alias := importImage(t, library, aliasPath)

	if first.Name != second.Name || first.ID == second.ID || first.Path == second.Path {
		t.Fatal("одинаковое имя заменило отдельную запись")
	}
	if first.Fingerprint != alias.Fingerprint || first.Fingerprint == second.Fingerprint {
		t.Fatal("отпечаток должен зависеть от исходных байтов")
	}
	if first.ID == alias.ID || first.Name == alias.Name {
		t.Fatal("копия под другим именем должна быть отдельной записью библиотеки")
	}
	if err := os.Rename(firstPath, filepath.Join(t.TempDir(), "moved.png")); err != nil {
		t.Fatal(err)
	}
	writeImage(t, firstPath, firstData[:len(firstData)/2])
	if _, err := library.Import(t.Context(), firstPath); !errors.Is(err, project.ErrImageDecode) {
		t.Fatalf("ожидалась ошибка декодирования, получено %v", err)
	}
	readCopy(t, library, first.ID, firstData)
	readCopy(t, library, second.ID, secondData)
	readCopy(t, library, alias.ID, firstData)
	if err := library.Close(); err != nil {
		t.Fatal(err)
	}
	if err := library.ReadOriginal(first.ID, nil); !errors.Is(err, project.ErrOriginalNotFound) {
		t.Fatalf("оригинал доступен после закрытия библиотеки: %v", err)
	}
}

func TestWorkingLibraryIdentifiesFormatAndOrientation(t *testing.T) {
	// Один непрозрачный и один прозрачный пиксель. Закодировано в lossless WebP.
	webp, err := base64.StdEncoding.DecodeString("UklGRh4AAABXRUJQVlA4TBIAAAAvAQAAEA8wFyM9OPMf8MiI/gc=")
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		format        string
		width, height float64
		data          []byte
	}{
		{"png", 3, 2, encodePNG(t, color.NRGBA{G: 200, A: 100})},
		{"jpeg", 2, 3, encodeRotatedJPEG(t)},
		{"jpeg", 2, 3, append(encodeRotatedJPEG(t), []byte("trailing data")...)},
		{"webp", 2, 1, webp},
	} {
		t.Run(test.format, func(t *testing.T) {
			temp := t.TempDir()
			library := project.NewWorkingLibrary(temp)
			path := filepath.Join(t.TempDir(), "extension-does-not-determine-format")
			writeImage(t, path, test.data)
			item := importImage(t, library, path)
			if item.Width != test.width || item.Height != test.height || item.MediaType != "image/"+test.format {
				t.Fatalf("размер или формат: %v×%v %s", item.Width, item.Height, item.MediaType)
			}
			readCopy(t, library, item.ID, test.data)
			if err := library.Close(); err != nil {
				t.Fatal(err)
			}
			left, err := os.ReadDir(temp)
			if err != nil || len(left) != 0 {
				t.Fatalf("рабочий каталог остался после закрытия: %v, %v", left, err)
			}
		})
	}
}

func encodePNG(t *testing.T, pixel color.NRGBA) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 3, 2))
	img.SetNRGBA(1, 0, pixel)
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func encodeRotatedJPEG(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 3, 2)), nil); err != nil {
		t.Fatal(err)
	}
	// Вставка APP1 с TIFF little-endian и Orientation=6 после SOI.
	app1 := []byte{0xff, 0xe1, 0, 34, 'E', 'x', 'i', 'f', 0, 0,
		'I', 'I', 42, 0, 8, 0, 0, 0, 1, 0,
		0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0}
	return append(append(bytes.Clone(buf.Bytes()[:2]), app1...), buf.Bytes()[2:]...)
}

func importImage(t *testing.T, library *project.WorkingLibrary, path string) project.ImportedOriginal {
	t.Helper()
	item, err := library.Import(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	return item
}

func writeImage(t *testing.T, path string, contents []byte) {
	t.Helper()
	if err := os.WriteFile(path, contents, 0o600); err != nil {
		t.Fatal(err)
	}
}

func readCopy(t *testing.T, library *project.WorkingLibrary, id string, want []byte) {
	t.Helper()
	err := library.ReadOriginal(id, func(_ project.ImportedOriginal, file *os.File) error {
		got, err := io.ReadAll(file)
		if !bytes.Equal(got, want) {
			t.Errorf("копия отличается от исходных байтов (%d вместо %d)", len(got), len(want))
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}
