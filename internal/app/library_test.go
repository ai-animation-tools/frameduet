package app

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/yarkovaleksei/go-desktop-kit/apperr"

	"github.com/ai-animation-tools/frameduet/project"
)

func TestLibraryPickAndRead(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "markers.png")
	broken := filepath.Join(dir, "broken.png")
	picture := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	picture.SetNRGBA(1, 0, color.NRGBA{B: 221, A: 128})
	var pngData bytes.Buffer
	if err := png.Encode(&pngData, picture); err != nil {
		t.Fatal(err)
	}
	for name, contents := range map[string][]byte{path: pngData.Bytes(), broken: []byte("broken")} {
		if err := os.WriteFile(name, contents, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	library := project.NewWorkingLibrary(dir)
	t.Cleanup(func() {
		if err := library.Close(); err != nil {
			t.Fatal(err)
		}
	})
	var paths []string
	var pickErr error
	service := NewLibraryService(LibraryOptions{Library: library, Log: log, Pick: func(_, _ string) ([]string, error) {
		return paths, pickErr
	}})

	result, err := service.PickImages(t.Context(), "", "")
	if err != nil || result.Accepted == nil || result.Rejected == nil ||
		len(result.Accepted) != 0 || len(result.Rejected) != 0 {
		t.Fatalf("отмена диалога: %+v, %v", result, err)
	}

	pickErr = errors.New("диалог не открылся")
	_, err = service.PickImages(t.Context(), "", "")
	var appErr *apperr.Error
	if !errors.As(err, &appErr) || appErr.Code != CodeLibraryPick {
		t.Fatalf("ошибка диалога: %v", err)
	}
	pickErr = nil

	paths = []string{broken, path}
	result, err = service.PickImages(t.Context(), "", "")
	if err != nil || len(result.Accepted) != 1 || len(result.Rejected) != 1 {
		t.Fatalf("частичный импорт: %+v, %v", result.Rejected, err)
	}
	item := result.Accepted[0]
	failure := result.Rejected[0]
	if failure.Code != CodeLibraryImage || failure.Name != "broken.png" || item.Original.Width != 2 {
		t.Fatalf("результат импорта: %+v, размеры %v×%v", failure, item.Original.Width, item.Original.Height)
	}

	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	handler := LibraryAssets(library, log)(http.NotFoundHandler())
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, item.URL, nil))
	if response.Code != http.StatusOK || response.Header().Get("Content-Type") != "image/png" ||
		!bytes.Equal(response.Body.Bytes(), pngData.Bytes()) {
		t.Fatalf("чтение оригинала: HTTP %d, %d байт", response.Code, response.Body.Len())
	}

	response = httptest.NewRecorder()
	part := httptest.NewRequest(http.MethodGet, item.URL, nil)
	part.Header.Set("Range", "bytes=0-7")
	handler.ServeHTTP(response, part)
	if response.Code != http.StatusPartialContent || !bytes.Equal(response.Body.Bytes(), pngData.Bytes()[:8]) {
		t.Fatalf("чтение диапазона: HTTP %d, %d байт", response.Code, response.Body.Len())
	}

	for _, test := range []struct {
		method, url string
		code        int
	}{
		{http.MethodGet, originalURLPrefix + "unknown", http.StatusNotFound},
		{http.MethodGet, originalURLPrefix + "../markers.png", http.StatusNotFound},
		{http.MethodPost, item.URL, http.StatusMethodNotAllowed},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(test.method, test.url, nil))
		if response.Code != test.code {
			t.Fatalf("%s %s: HTTP %d, ожидался %d", test.method, test.url, response.Code, test.code)
		}
	}
}

func TestOpenProjectOriginalURL(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "image.png")
	var data bytes.Buffer
	if err := png.Encode(&data, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	// В формате проекта ID задаёт автор файла. Символы URL могут быть частью ID.
	doc := project.EmptyDocument()
	doc.Originals = []project.Original{{ID: "page?1#blue", Name: "Blue", Path: "image.png", Width: 1, Height: 1}}
	encoded, err := project.EncodeDocument(doc)
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, "import.frameduet")
	if err := os.WriteFile(file, encoded, 0o600); err != nil {
		t.Fatal(err)
	}
	library := project.NewWorkingLibrary(t.TempDir())
	t.Cleanup(func() { _ = library.Close() })
	service := NewProjectService(ProjectOptions{
		Session:     project.NewSession(library, t.TempDir()),
		PickProject: func(_, _ string) (string, error) { return file, nil },
	})
	view, err := service.Open(t.Context(), "", "")
	if err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	LibraryAssets(library, slog.Default())(http.NotFoundHandler()).ServeHTTP(response,
		httptest.NewRequest(http.MethodGet, view.Originals[0].URL, nil))
	if response.Code != http.StatusOK || !bytes.Equal(response.Body.Bytes(), data.Bytes()) {
		t.Fatalf("оригинал после открытия: HTTP %d", response.Code)
	}
}
