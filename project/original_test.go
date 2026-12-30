package project_test

import (
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ai-animation-tools/frameduet/project"
)

func TestReadPNG(t *testing.T) {
	path := filepath.Join(t.TempDir(), "original.png")
	original := image.NewNRGBA(image.Rect(0, 0, 300, 200))
	mark := color.NRGBA{R: 13, G: 109, B: 231, A: 255}
	original.SetNRGBA(127, 65, mark)

	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	encodeErr := png.Encode(file, original)
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	if encodeErr != nil {
		t.Fatal(encodeErr)
	}

	decoded, err := project.ReadPNG(path)
	if err != nil {
		t.Fatal(err)
	}
	if got := decoded.Bounds(); got != image.Rect(0, 0, 300, 200) {
		t.Fatalf("границы PNG %v", got)
	}
	if got := color.NRGBAModel.Convert(decoded.At(127, 65)); got != mark {
		t.Fatalf("метка PNG %v, ожидалась %v", got, mark)
	}
	t.Logf("PNG %dx%d, метка в (127,65) %v", decoded.Bounds().Dx(), decoded.Bounds().Dy(), mark)
}

func TestReadPNGMissingOriginal(t *testing.T) {
	path := filepath.Join(t.TempDir(), "missing.png")
	decoded, err := project.ReadPNG(path)
	if decoded != nil || !errors.Is(err, os.ErrNotExist) || !strings.Contains(err.Error(), "открыть оригинал") {
		t.Fatalf("ожидалась ошибка открытия отсутствующего оригинала, получено %v, %v", decoded, err)
	}
	t.Log(err)
}

func TestReadPNGInvalidOriginal(t *testing.T) {
	path := filepath.Join(t.TempDir(), "invalid.png")
	if err := os.WriteFile(path, []byte("not a PNG"), 0o600); err != nil {
		t.Fatal(err)
	}
	decoded, err := project.ReadPNG(path)
	if decoded != nil || err == nil || !strings.Contains(err.Error(), "декодировать PNG") {
		t.Fatalf("ожидалась ошибка декодирования оригинала, получено %v, %v", decoded, err)
	}
}
