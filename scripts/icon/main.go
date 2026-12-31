// Icon рисует иконку приложения и фон окна установки macOS.
//
// Программа пишет в каталог -out файлы appicon.png и darwin/dmg-background.png.
//
//	go run ./scripts/icon -out build
package main

import (
	"bytes"
	"flag"
	"fmt"
	"image"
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
	colorFlag := flag.String("color", "", "цвет плашки #RRGGBB")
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
	if err := writePNG(filepath.Join(out, appIconFile), renderApp(appIconSize, plate)); err != nil {
		return err
	}
	return writePNG(filepath.Join(out, "darwin", dmgBackgroundFile), renderDMG())
}

func writePNG(path string, img image.Image) error {
	var data bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestCompression}
	if err := encoder.Encode(&data, img); err != nil {
		return fmt.Errorf("кодирование %s: %w", path, err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("каталог для %s: %w", path, err)
	}
	if err := os.WriteFile(path, data.Bytes(), 0o644); err != nil {
		return fmt.Errorf("запись %s: %w", path, err)
	}
	fmt.Println(path)
	return nil
}

// plateColor сохраняет выбор цвета по слагу для производных сборок.
func plateColor(slug, colorFlag string) (color.RGBA, error) {
	if colorFlag != "" {
		return parseColor(colorFlag)
	}
	if slug == appinfo.Slug {
		return color.RGBA{0x11, 0x15, 0x30, 255}, nil
	}
	if slug == "" {
		return color.RGBA{}, fmt.Errorf("пустой слаг: задайте -slug или -color")
	}
	return slugColor(slug), nil
}
