// Icon рисует шаблонную иконку приложения: белое окно на цветной плашке.
//
// Цвет плашки вычисляется из слага проекта или задаётся флагом -color.
// Программа пишет в каталог -out файл appicon.png (1024×1024).
//
//	go run ./scripts/icon -slug frameduet -out build
package main

import (
	"bytes"
	"flag"
	"fmt"
	"image/color"
	"image/png"
	"os"
	"path/filepath"

	"github.com/ai-animation-tools/frameduet/internal/appinfo"
)

// Размер иконки.
const appIconSize = 1024

// Имя файла в каталоге вывода.
const appIconFile = "appicon.png"

func main() {
	slug := flag.String("slug", appinfo.Slug, "слаг проекта: из него вычисляется цвет плашки")
	colorFlag := flag.String("color", "", "цвет плашки #RRGGBB вместо вычисленного из слага")
	out := flag.String("out", "build", "каталог для файлов иконки")
	flag.Parse()

	if err := run(*slug, *colorFlag, *out); err != nil {
		fmt.Fprintln(os.Stderr, "icon:", err)
		os.Exit(1)
	}
}

func run(slug, colorFlag, out string) error {
	plate, err := plateColor(slug, colorFlag)
	if err != nil {
		return err
	}
	var data bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestCompression}
	if err := encoder.Encode(&data, renderApp(appIconSize, plate)); err != nil {
		return fmt.Errorf("кодирование %s: %w", appIconFile, err)
	}
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	path := filepath.Join(out, appIconFile)
	if err := os.WriteFile(path, data.Bytes(), 0o644); err != nil {
		return err
	}
	fmt.Println(path)
	return nil
}

// plateColor выбирает цвет плашки: из флага, если он задан, иначе из слага.
func plateColor(slug, colorFlag string) (color.RGBA, error) {
	if colorFlag != "" {
		return parseColor(colorFlag)
	}
	if slug == "" {
		return color.RGBA{}, fmt.Errorf("пустой слаг: задайте -slug или -color")
	}
	return slugColor(slug), nil
}
