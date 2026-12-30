package project

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	"io"
	"os"
	"path/filepath"
	"sync"

	_ "golang.org/x/image/webp"
)

var (
	// ErrImageDecode означает неизвестный формат или повреждённое изображение.
	ErrImageDecode = errors.New("изображение не прочитано")
	// ErrOriginalNotFound означает, что ID не принадлежит открытой библиотеке.
	ErrOriginalNotFound = errors.New("оригинал не найден")
)

// ImportedOriginal описывает принятую копию и данные, относящиеся к рабочей библиотеке.
type ImportedOriginal struct {
	Original
	MediaType   string
	Fingerprint string
}

// WorkingLibrary владеет временными копиями оригиналов одного открытого документа.
type WorkingLibrary struct {
	cacheDir      string
	importMu      sync.Mutex
	mu            sync.RWMutex
	dir           string
	closed        bool
	items         map[string]ImportedOriginal
	originalFiles []os.FileInfo
	generation    int
}

// NewWorkingLibrary создаёт библиотеку. Каталог для копий выделяется при первом импорте.
func NewWorkingLibrary(cacheDir string) *WorkingLibrary {
	return &WorkingLibrary{cacheDir: cacheDir, items: make(map[string]ImportedOriginal)}
}

// Import сохраняет исходные байты, проверяет декодирование и публикует только готовую копию.
func (l *WorkingLibrary) Import(ctx context.Context, path string) (ImportedOriginal, error) {
	return l.ImportInto(ctx, path, l.Generation())
}

// Generation отличает открытый документ от результатов старых диалогов и импорта.
func (l *WorkingLibrary) Generation() int {
	l.mu.RLock()
	defer l.mu.RUnlock()
	return l.generation
}

// ImportInto принимает файл, только пока открыт документ, для которого начат импорт.
func (l *WorkingLibrary) ImportInto(ctx context.Context, path string, generation int) (ImportedOriginal, error) {
	l.importMu.Lock()
	defer l.importMu.Unlock()
	if generation != l.Generation() {
		return ImportedOriginal{}, ErrDocumentReplaced
	}
	if err := ctx.Err(); err != nil {
		return ImportedOriginal{}, err
	}
	if err := l.prepare(); err != nil {
		return ImportedOriginal{}, err
	}
	item, info, err := l.copyOriginal(ctx, path)
	if err != nil {
		return ImportedOriginal{}, fmt.Errorf("принять оригинал %q: %w", path, err)
	}
	l.mu.Lock()
	l.items[item.ID] = item
	l.originalFiles = append(l.originalFiles, info)
	l.mu.Unlock()
	return item, nil
}

func (l *WorkingLibrary) prepare() error {
	// Import и Close держат importMu, а поиск оригинала читает dir под mu.
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed {
		return fmt.Errorf("подготовить рабочую библиотеку: %w", os.ErrClosed)
	}
	if l.dir != "" {
		return nil
	}
	if err := os.MkdirAll(l.cacheDir, 0o700); err != nil {
		return fmt.Errorf("создать каталог кэша: %w", err)
	}
	dir, err := os.MkdirTemp(l.cacheDir, "document-")
	if err != nil {
		return fmt.Errorf("выделить рабочий каталог: %w", err)
	}
	if err := os.Mkdir(filepath.Join(dir, "originals"), 0o700); err != nil {
		return fmt.Errorf("создать папку оригиналов: %w", errors.Join(err, os.Remove(dir)))
	}
	l.dir = dir
	return nil
}

func (l *WorkingLibrary) copyOriginal(ctx context.Context, path string) (ImportedOriginal, os.FileInfo, error) {
	stat, err := os.Stat(path)
	if err != nil {
		return ImportedOriginal{}, nil, fmt.Errorf("проверить файл: %w", err)
	}
	if !stat.Mode().IsRegular() {
		return ImportedOriginal{}, nil, fmt.Errorf("выбран не обычный файл: %w", ErrImageDecode)
	}
	original, err := os.Open(path)
	if err != nil {
		return ImportedOriginal{}, nil, fmt.Errorf("открыть файл: %w", err)
	}
	defer original.Close()

	info, err := original.Stat()
	if err != nil {
		return ImportedOriginal{}, nil, fmt.Errorf("проверить открытый оригинал: %w", err)
	}

	item, err := l.copyImage(ctx, original, filepath.Base(path), rand.Text())
	return item, info, err
}

func (l *WorkingLibrary) copyImage(ctx context.Context, original *os.File, name, id string) (ImportedOriginal, error) {
	copyFile, err := os.CreateTemp(l.dir, ".import-*")
	if err != nil {
		return ImportedOriginal{}, fmt.Errorf("подготовить копию: %w", err)
	}
	defer os.Remove(copyFile.Name())
	defer copyFile.Close()

	hash := sha256.New()
	if _, err := io.Copy(io.MultiWriter(copyFile, hash), importReader{ctx, original}); err != nil {
		return ImportedOriginal{}, fmt.Errorf("скопировать файл: %w", err)
	}
	width, height, format, err := inspectImage(copyFile)
	if err != nil {
		return ImportedOriginal{}, err
	}
	if err := ctx.Err(); err != nil {
		return ImportedOriginal{}, err
	}
	if err := copyFile.Close(); err != nil {
		return ImportedOriginal{}, fmt.Errorf("закрыть копию: %w", err)
	}
	relativePath := "originals/" + rand.Text() + "." + format
	if err := os.Rename(copyFile.Name(), filepath.Join(l.dir, filepath.FromSlash(relativePath))); err != nil {
		return ImportedOriginal{}, fmt.Errorf("разместить копию: %w", err)
	}
	return ImportedOriginal{
		Original: Original{
			ID: id, Name: name, Path: relativePath,
			Width: float64(width), Height: float64(height),
		},
		MediaType: "image/" + format, Fingerprint: fmt.Sprintf("%x", hash.Sum(nil)),
	}, nil
}

func inspectImage(file *os.File) (width, height int, format string, err error) {
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return 0, 0, "", fmt.Errorf("перейти к заголовку копии: %w", err)
	}
	config, format, err := image.DecodeConfig(file)
	if err != nil {
		return 0, 0, "", fmt.Errorf("%w: %w", ErrImageDecode, err)
	}
	switch format {
	case "png", "jpeg", "webp":
	default:
		return 0, 0, "", fmt.Errorf("%w: %s", ErrImageDecode, format)
	}
	if config.Width < 1 || config.Height < 1 {
		return 0, 0, "", fmt.Errorf("%w: пустое изображение", ErrImageDecode)
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return 0, 0, "", fmt.Errorf("перейти к началу копии: %w", err)
	}
	pixels, _, err := image.Decode(file)
	if err != nil {
		return 0, 0, "", fmt.Errorf("%w: %w", ErrImageDecode, err)
	}
	width, height = pixels.Bounds().Dx(), pixels.Bounds().Dy()
	if format == "jpeg" {
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			return 0, 0, "", fmt.Errorf("перейти к метаданным JPEG: %w", err)
		}
		if orientation := jpegOrientation(file); orientation >= 5 && orientation <= 8 {
			width, height = height, width
		}
	}
	return width, height, format, nil
}

type importReader struct {
	ctx context.Context
	io.Reader
}

func (r importReader) Read(buffer []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.Reader.Read(buffer)
}

// ReadOriginal открывает копию по ID и держит её доступной до возврата read.
func (l *WorkingLibrary) ReadOriginal(id string, read func(ImportedOriginal, *os.File) error) error {
	l.mu.RLock()
	defer l.mu.RUnlock()
	item, ok := l.items[id]
	if !ok {
		return ErrOriginalNotFound
	}
	file, err := os.Open(filepath.Join(l.dir, filepath.FromSlash(item.Path)))
	if err != nil {
		return fmt.Errorf("открыть копию оригинала %q: %w", id, err)
	}
	defer file.Close()
	return read(item, file)
}

// Close освобождает копии после завершения активных чтений и импорта.
func (l *WorkingLibrary) Close() error {
	l.importMu.Lock()
	defer l.importMu.Unlock()
	l.mu.Lock()
	defer l.mu.Unlock()
	l.closed = true
	clear(l.items)
	l.originalFiles = nil
	if l.dir != "" {
		if err := os.RemoveAll(l.dir); err != nil {
			return fmt.Errorf("удалить рабочую библиотеку: %w", err)
		}
		l.dir = ""
	}
	return nil
}
