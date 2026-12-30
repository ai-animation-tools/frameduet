package project

import (
	"bytes"
	"errors"
	"fmt"
	"image/png"
	"os"
	"path/filepath"

	"github.com/yarkovaleksei/go-desktop-kit/atomicfile"
)

// ErrExportOriginal означает, что назначение совпало с импортированным файлом или его копией.
var ErrExportOriginal = errors.New("назначение совпадает с оригиналом")

// WritePNG записывает готовый PNG. Импорт и запись сериализованы, чтобы
// только что принятый оригинал уже был учтён при проверке назначения.
func (l *WorkingLibrary) WritePNG(path string, data []byte) error {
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
