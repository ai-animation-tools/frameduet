package main

import (
	"image"
	"image/color"
	"math"
)

const dmgBackgroundFile = "dmg-background.png"

// renderDMG оставляет свободное место под значки Finder и подписи.
// В Wails 3.0.0 для окна 540×380 центры значков находятся в (151, 164) и (388, 164).
func renderDMG() *image.RGBA {
	const width, height = 540, 380
	navy := color.RGBA{0x18, 0x22, 0x50, 255}
	return render(width, height, func(x, y float64) color.RGBA {
		px, py := x*width, y*height
		// Отражение относительно оси стрелки даёт две симметричные стороны наконечника.
		dy := math.Abs(py - 164)
		t := min(16, max(0, (301-px+dy)/2))
		if math.Hypot(px-min(300, max(239, px)), dy) < 3 || math.Hypot(px-301+t, dy-t) < 3 {
			return navy
		}

		warm := x * x * (3 - 2*x)
		sky := mix(mix(mint, blue, 0.12), mix(gold, coral, 0.45), warm)
		haze := mix(white, sky, 0.22)
		peak := func(cx, cy, slope float64) float64 {
			return cy + slope*math.Hypot(px-cx, 10)
		}
		switch {
		case py >= min(peak(70, 254, 0.68), peak(502, 264, 0.65)):
			return mix(white, sky, (py-282)/112)
		case py >= min(peak(173, 282, 0.63), peak(349, 273, 0.57)):
			return mix(mix(blue, coral, warm), navy, (py-289)/95)
		case py >= peak(258, 297, 0.46):
			return mix(sky, white, 0.30)
		case math.Hypot(px-429, py-286) < 34:
			return white
		}
		if py < 210 {
			dusk := mix(blue, color.RGBA{0x85, 0x68, 0xe5, 255}, warm)
			return mix(mix(navy, dusk, 0.62), haze, 1-math.Pow(1-py/210, 2))
		}
		return mix(haze, sky, (py-210)/83)
	})
}
