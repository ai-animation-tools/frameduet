package project

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"strings"

	"github.com/yarkovaleksei/go-desktop-kit/atomicfile"
)

// ErrExportOriginal означает, что назначение совпало с импортированным файлом или его копией.
var ErrExportOriginal = errors.New("назначение совпадает с оригиналом")

// PNGFile содержит подготовленный растр и простое имя файла в выбранном каталоге.
type PNGFile struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
}

// PNGFailure сообщает об отказе записи одного файла.
type PNGFailure struct {
	Name string
	Err  error
}

// PNGExportResult перечисляет записанные файлы и отказы в порядке входных данных.
type PNGExportResult struct {
	Canceled bool
	Written  []string
	Failed   []PNGFailure
}

// WritePNGs заранее запрашивает подтверждение замены существующих файлов.
// Отказ отменяет всю запись. Каждый результат публикуется независимо.
func (l *WorkingLibrary) WritePNGs(
	ctx context.Context,
	directory string,
	files []PNGFile,
	confirm func(conflicts []string) bool,
) (result PNGExportResult, err error) {
	conflicts := make([]string, 0)
	replace := make(map[string]bool)
	seen := make(map[string]bool)
	for _, file := range files {
		name := file.Name
		key := strings.ToLower(name)
		if !strings.HasSuffix(key, ".png") || strings.ContainsAny(name, `<>:"/\|?*`+"\x00") || filepath.Base(name) != name || seen[key] {
			return result, fmt.Errorf("недопустимое или повторяющееся имя PNG %q", name)
		}
		seen[key] = true
		if entry, statErr := os.Lstat(filepath.Join(directory, name)); statErr == nil && !entry.IsDir() {
			conflicts = append(conflicts, name)
			replace[name] = true
		}
	}
	if ctx.Err() != nil || len(conflicts) > 0 && !confirm(conflicts) {
		result.Canceled = true
		return result, nil
	}
	for _, file := range files {
		err := ctx.Err()
		if err == nil {
			err = l.writePNG(filepath.Join(directory, file.Name), file.Data, replace[file.Name])
		}
		if err == nil {
			result.Written = append(result.Written, file.Name)
		} else {
			result.Failed = append(result.Failed, PNGFailure{Name: file.Name, Err: err})
		}
	}
	return result, nil
}

// WritePNG записывает готовый PNG. Импорт и запись сериализованы, чтобы
// только что принятый оригинал уже был учтён при проверке назначения.
func (l *WorkingLibrary) WritePNG(path string, data []byte) error {
	return l.writePNG(path, data, true)
}

func (l *WorkingLibrary) writePNG(path string, data []byte, replace bool) error {
	if _, err := png.DecodeConfig(bytes.NewReader(data)); err != nil {
		return fmt.Errorf("прочитать заголовок экспортируемого PNG: %w", err)
	}

	l.importMu.Lock()
	defer l.importMu.Unlock()
	l.mu.RLock()
	defer l.mu.RUnlock()

	if l.closed {
		return fmt.Errorf("записать PNG: %w", os.ErrClosed)
	}
	if !replace {
		if _, err := os.Lstat(path); !errors.Is(err, os.ErrNotExist) {
			if err == nil {
				err = os.ErrExist
			}
			return fmt.Errorf("проверить новое назначение PNG: %w", err)
		}
	}
	destination, err := os.Stat(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("проверить назначение PNG: %w", err)
	}
	if destination != nil {
		for _, original := range l.originalFiles {
			if os.SameFile(destination, original) {
				return ErrExportOriginal
			}
		}
		for _, item := range l.items {
			copyInfo, err := os.Stat(filepath.Join(l.dir, filepath.FromSlash(item.Path)))
			if err != nil {
				return fmt.Errorf("проверить рабочую копию %q: %w", item.ID, err)
			}
			if os.SameFile(destination, copyInfo) {
				return ErrExportOriginal
			}
		}
	}
	return atomicfile.WriteFile(path, data, 0o644)
}
