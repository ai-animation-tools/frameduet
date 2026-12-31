package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/ai-animation-tools/frameduet/internal/appinfo"
)

// templatePlate — цвет плашки для слага шаблона. Меняется только вместе с решением о цвете иконки.
var templatePlate = color.RGBA{R: 0xAB, G: 0x2B, B: 0x90, A: 0xff}

func decode(t *testing.T, data []byte) image.Image {
	t.Helper()
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	return img
}

func TestAppIconSizeAndEdges(t *testing.T) {
	dir := t.TempDir()
	if err := run(appinfo.Slug, "", dir); err != nil {
		t.Fatal(err)
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 2 || files[0].Name() != appIconFile || files[1].Name() != "darwin" {
		t.Fatalf("ожидались %s и каталог darwin, найдены %v", appIconFile, files)
	}
	data, err := os.ReadFile(filepath.Join(dir, "darwin", dmgBackgroundFile))
	if err != nil {
		t.Fatal(err)
	}
	checkDMGBackground(t, decode(t, data))
	data, err = os.ReadFile(filepath.Join(dir, appIconFile))
	if err != nil {
		t.Fatal(err)
	}
	img := decode(t, data)
	if b := img.Bounds(); b.Dx() != appIconSize || b.Dy() != appIconSize {
		t.Fatalf("размер %v, ожидалось %d×%d", b.Size(), appIconSize, appIconSize)
	}
	// Углы и края прозрачны: знак не касается края холста.
	for i := range appIconSize {
		for _, p := range []image.Point{{i, 0}, {i, appIconSize - 1}, {0, i}, {appIconSize - 1, i}} {
			if _, _, _, a := img.At(p.X, p.Y).RGBA(); a != 0 {
				t.Fatalf("непрозрачный пиксель на краю %v", p)
			}
		}
	}
}

func checkDMGBackground(t *testing.T, img image.Image) {
	t.Helper()
	if got := img.Bounds().Size(); got != image.Pt(540, 380) {
		t.Fatalf("фон окна Finder %v, ожидалось 540×380", got)
	}
	for _, tt := range []struct {
		name string
		x, y int
		want color.RGBA
	}{
		{"стрелка между значками", 270, 164, color.RGBA{0x18, 0x22, 0x50, 255}},
		{"наконечник справа", 291, 154, color.RGBA{0x18, 0x22, 0x50, 255}},
		{"солнце", 429, 286, white},
	} {
		if got := color.RGBAModel.Convert(img.At(tt.x, tt.y)); got != tt.want {
			t.Errorf("%s: цвет %v, ожидалось %v", tt.name, got, tt.want)
		}
	}
}

func TestAppIconColors(t *testing.T) {
	plate, err := plateColor(appinfo.Slug, "")
	if err != nil {
		t.Fatal(err)
	}
	img := renderApp(appIconSize, plate)
	tests := []struct {
		name string
		x, y float64
		want color.RGBA
	}{
		{"зазор между кадрами", 0.50, 0.55, color.RGBA{0x20, 0x27, 0x49, 255}},
		{"левый кадр", 0.25, 0.30, color.RGBA{0x34, 0xe6, 0xd0, 255}},
		{"правый кадр", 0.59, 0.24, color.RGBA{0xff, 0xbe, 0x48, 255}},
		{"солнце", 0.666, 0.352, white},
		{"левая вершина", 0.365, 0.48, white},
		{"правая вершина", 0.718, 0.515, white},
		{"прозрачный угол", 0.11, 0.11, color.RGBA{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := img.RGBAAt(int(tt.x*appIconSize), int(tt.y*appIconSize))
			if got != tt.want {
				t.Errorf("цвет %v, ожидалось %v", got, tt.want)
			}
		})
	}
}

func TestSlugColor(t *testing.T) {
	if got := slugColor("desktop-app"); got != templatePlate {
		t.Errorf("цвет слага desktop-app %v, закреплён %v", got, templatePlate)
	}
	seen := map[color.RGBA]string{}
	for _, slug := range []string{"desktop-app", "photo-viewer", "notes", "my-app", "budget"} {
		c := slugColor(slug)
		if c.A != 0xff {
			t.Errorf("%s: плашка не непрозрачна: %v", slug, c)
		}
		if other, ok := seen[c]; ok {
			t.Errorf("слаги %s и %s дали один цвет %v", slug, other, c)
		}
		seen[c] = slug
	}
}

func TestParseColor(t *testing.T) {
	tests := []struct {
		in      string
		want    color.RGBA
		wantErr bool
	}{
		{in: "#AB2B90", want: color.RGBA{0xab, 0x2b, 0x90, 0xff}},
		{in: "#00ff7f", want: color.RGBA{0x00, 0xff, 0x7f, 0xff}},
		{in: "AB2B90", wantErr: true},
		{in: "#AB2B9", wantErr: true},
		{in: "#AB2B900", wantErr: true},
		{in: "#GG0000", wantErr: true},
		{in: "red", wantErr: true},
		{in: "", wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.in, func(t *testing.T) {
			got, err := parseColor(tt.in)
			if (err != nil) != tt.wantErr {
				t.Fatalf("ошибка %v, ожидалась: %v", err, tt.wantErr)
			}
			if !tt.wantErr && got != tt.want {
				t.Errorf("цвет %v, ожидалось %v", got, tt.want)
			}
		})
	}
}

func TestPlateColor(t *testing.T) {
	tests := []struct {
		name, slug, color string
		want              color.RGBA
		wantErr           bool
	}{
		{name: "фон приложения", slug: appinfo.Slug, want: color.RGBA{0x11, 0x15, 0x30, 255}},
		{name: "из слага", slug: "desktop-app", want: templatePlate},
		{name: "флаг важнее слага", slug: appinfo.Slug, color: "#102030", want: color.RGBA{0x10, 0x20, 0x30, 0xff}},
		{name: "недопустимый флаг", slug: "desktop-app", color: "#1020", wantErr: true},
		{name: "пустой слаг", wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := plateColor(tt.slug, tt.color)
			if (err != nil) != tt.wantErr {
				t.Fatalf("ошибка %v, ожидалась: %v", err, tt.wantErr)
			}
			if !tt.wantErr && got != tt.want {
				t.Errorf("цвет %v, ожидалось %v", got, tt.want)
			}
		})
	}
}

// TestRunDeterministic проверяет, что повторный запуск даёт те же байты,
// а недопустимый цвет не создаёт файлов.
func TestRunDeterministic(t *testing.T) {
	dirs := []string{t.TempDir(), t.TempDir()}
	for _, d := range dirs {
		if err := run(appinfo.Slug, "", d); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{appIconFile, filepath.Join("darwin", dmgBackgroundFile)} {
		a, err := os.ReadFile(filepath.Join(dirs[0], name))
		if err != nil {
			t.Fatal(err)
		}
		b, err := os.ReadFile(filepath.Join(dirs[1], name))
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(a, b) {
			t.Errorf("%s: повторный запуск дал другие байты", name)
		}
	}

	bad := filepath.Join(t.TempDir(), "out")
	if err := run("desktop-app", "#xyz", bad); err == nil {
		t.Fatal("недопустимый -color принят")
	}
	if _, err := os.Stat(bad); !os.IsNotExist(err) {
		t.Errorf("при ошибке создан каталог вывода: %v", err)
	}
}
