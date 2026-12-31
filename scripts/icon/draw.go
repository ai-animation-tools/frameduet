package main

import (
	"fmt"
	"hash/fnv"
	"image"
	"image/color"
	"math"
	"regexp"
	"strconv"
)

// Насыщенность и светлота для пользовательских слагов.
const (
	plateSaturation = 0.60
	plateLightness  = 0.42
)

// samplesPerAxis — выборок на пиксель по каждой оси (сглаживание краёв).
const samplesPerAxis = 4

var (
	white       = color.RGBA{R: 0xff, G: 0xff, B: 0xff, A: 0xff}
	mint, blue  = color.RGBA{0x34, 0xe6, 0xd0, 255}, color.RGBA{0x00, 0x83, 0xde, 255}
	gold, coral = color.RGBA{0xff, 0xbe, 0x48, 255}, color.RGBA{0xff, 0x4d, 0x59, 255}
)

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// parseColor разбирает цвет в виде #RRGGBB.
func parseColor(s string) (color.RGBA, error) {
	if !hexColor.MatchString(s) {
		return color.RGBA{}, fmt.Errorf("цвет %q не в виде #RRGGBB", s)
	}
	v, err := strconv.ParseUint(s[1:], 16, 32)
	if err != nil {
		return color.RGBA{}, err
	}
	return color.RGBA{R: uint8(v >> 16), G: uint8(v >> 8), B: uint8(v), A: 0xff}, nil
}

// slugColor вычисляет цвет плашки из слага: оттенок — из хэша FNV-1a,
// насыщенность и светлота фиксированы.
func slugColor(slug string) color.RGBA {
	h := fnv.New32a()
	h.Write([]byte(slug))
	hue := float64(h.Sum32() % 360)
	return hslToRGB(hue, plateSaturation, plateLightness)
}

func hslToRGB(hue, s, l float64) color.RGBA {
	c := (1 - math.Abs(2*l-1)) * s
	hp := hue / 60
	x := c * (1 - math.Abs(math.Mod(hp, 2)-1))
	var r, g, b float64
	switch {
	case hp < 1:
		r, g = c, x
	case hp < 2:
		r, g = x, c
	case hp < 3:
		g, b = c, x
	case hp < 4:
		g, b = x, c
	case hp < 5:
		r, b = x, c
	default:
		r, b = c, x
	}
	m := l - c/2
	to8 := func(v float64) uint8 { return uint8(math.Round((v + m) * 255)) }
	return color.RGBA{R: to8(r), G: to8(g), B: to8(b), A: 0xff}
}

// roundRect — прямоугольник со скруглёнными углами в долях холста.
type roundRect struct {
	x0, y0, x1, y1, r float64
}

// sdf — расстояние со знаком до границы: меньше нуля внутри.
func (q roundRect) sdf(x, y float64) float64 {
	cx, cy := (q.x0+q.x1)/2, (q.y0+q.y1)/2
	dx := math.Abs(x-cx) - ((q.x1-q.x0)/2 - q.r)
	dy := math.Abs(y-cy) - ((q.y1-q.y0)/2 - q.r)
	outside := math.Hypot(math.Max(dx, 0), math.Max(dy, 0))
	inside := math.Min(math.Max(dx, dy), 0)
	return outside + inside - q.r
}

// shader возвращает цвет точки холста в долях [0, 1]; нулевая альфа — пусто.
type shader func(x, y float64) color.RGBA

// render рисует холст width×height, усредняя выборки внутри пикселя.
func render(width, height int, shade shader) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	const n = samplesPerAxis * samplesPerAxis
	for py := range height {
		for px := range width {
			var r, g, b, a int
			for sy := range samplesPerAxis {
				for sx := range samplesPerAxis {
					x := (float64(px) + (float64(sx)+0.5)/samplesPerAxis) / float64(width)
					y := (float64(py) + (float64(sy)+0.5)/samplesPerAxis) / float64(height)
					c := shade(x, y)
					// Накапливаем цвет, умноженный на альфу: так хранит image.RGBA.
					r += int(c.R) * int(c.A)
					g += int(c.G) * int(c.A)
					b += int(c.B) * int(c.A)
					a += int(c.A)
				}
			}
			img.SetRGBA(px, py, color.RGBA{
				R: uint8((r + 255*n/2) / (255 * n)),
				G: uint8((g + 255*n/2) / (255 * n)),
				B: uint8((b + 255*n/2) / (255 * n)),
				A: uint8((a + n/2) / n),
			})
		}
	}
	return img
}

// mix смешивает два непрозрачных цвета. За концами градиента цвет постоянный.
func mix(a, b color.RGBA, t float64) color.RGBA {
	t = min(1, max(0, t))
	channel := func(from, to uint8) uint8 {
		return uint8(float64(from)*(1-t) + float64(to)*t + 0.5)
	}
	return color.RGBA{channel(a.R, b.R), channel(a.G, b.G), channel(a.B, b.B), 255}
}

func renderApp(size int, plate color.RGBA) *image.RGBA {
	tile := roundRect{0.09, 0.09, 0.91, 0.91, 0.185}
	// Зазор между кадрами остаётся виден даже при уменьшении до 16 пикселей.
	left := roundRect{0.19, 0.29, 0.477, 0.79, 0.06}
	right := roundRect{0.523, 0.21, 0.81, 0.71, 0.06}
	highlight := mix(plate, color.RGBA{0x76, 0x92, 0xda, 255}, 0.33)

	return render(size, size, func(x, y float64) color.RGBA {
		edge := tile.sdf(x, y)
		if edge >= 0 {
			return color.RGBA{}
		}
		var sky color.RGBA
		switch {
		case left.sdf(x, y) < 0:
			sky = mix(mint, blue, (y-left.y0)*2+(x-0.31)*0.8)
		case right.sdf(x, y) < 0:
			if math.Hypot(x-0.666, y-0.352) < 0.072 {
				return white
			}
			sky = mix(gold, coral, (y-right.y0)*2+(x-0.66)*0.8)
		default:
			background := mix(highlight, plate, 0.9*y+0.35*x-0.12)
			return mix(background, white, (0.23-0.18*y)*max(0, 1+edge/0.008))
		}

		// Линия гор общая для двух кадров. Второй аргумент Hypot скругляет вершины.
		ridge := min(0.435+math.Hypot(x-0.365, 0.028)*0.965, 0.485+math.Hypot(x-0.718, 0.024)*0.99)
		if y >= ridge {
			return mix(white, sky, 1.3*(y-0.52))
		}
		return sky
	})
}
