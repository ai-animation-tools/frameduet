// Package project читает и сохраняет переносимые проекты, восстанавливает черновики и записывает PNG без участия оконной оболочки.
package project

import (
	"fmt"
	"image"
	"image/png"
	"os"
)

// ReadPNG открывает локальный оригинал и декодирует его пиксели без изменения размера.
func ReadPNG(path string) (image.Image, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("открыть оригинал %q: %w", path, err)
	}
	defer file.Close()

	original, err := png.Decode(file)
	if err != nil {
		return nil, fmt.Errorf("декодировать PNG %q: %w", path, err)
	}
	return original, nil
}
