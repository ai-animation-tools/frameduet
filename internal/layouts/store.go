// Package layouts хранит пользовательские шаблоны раскладок отдельно от проекта.
package layouts

import (
	"crypto/rand"
	"fmt"
	"math"
	"slices"
	"strings"
	"sync"

	"github.com/yarkovaleksei/go-desktop-kit/apperr"
	kitsettings "github.com/yarkovaleksei/go-desktop-kit/settings"

	"github.com/ai-animation-tools/frameduet/project"
)

const (
	// CodeInvalid — пустое имя или непригодная геометрия шаблона.
	CodeInvalid = "layouts.invalid"
	// CodeMissing — шаблона уже нет в библиотеке.
	CodeMissing = "layouts.missing"
)

// Size — исходный размер полотна в целых пикселях.
type Size struct {
	Width  int64 `json:"width"`
	Height int64 `json:"height"`
}

// Geometry — размеры полотна и прямоугольники в его координатах.
type Geometry struct {
	Canvas     Size           `json:"canvas"`
	Rectangles []project.Rect `json:"rectangles"`
}

// Template — запись локальной библиотеки со своим идентификатором.
type Template struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Geometry Geometry `json:"geometry"`
}

type library struct {
	Templates []Template `json:"templates"`
}

// Store читает и атомарно обновляет библиотеку шаблонов.
type Store struct {
	file *kitsettings.Store[library]
	// Один цикл чтения и записи на изменение списка.
	mu sync.Mutex
}

// New открывает библиотеку по пути path при первом обращении.
func New(path string) *Store {
	return &Store{file: kitsettings.New[library](path, 1, nil)}
}

// List возвращает отдельный снимок библиотеки в порядке добавления.
func (s *Store) List() ([]Template, error) {
	value, err := s.file.Load()
	if err != nil {
		return nil, fmt.Errorf("чтение библиотеки шаблонов: %w", err)
	}
	return value.Templates, nil
}

// Add сохраняет новую раскладку без данных проекта.
func (s *Store) Add(name string, geometry Geometry) (Template, error) {
	name = strings.TrimSpace(name)
	if name == "" || !geometry.valid() {
		return Template{}, apperr.New(CodeInvalid)
	}
	item := Template{ID: rand.Text(), Name: name, Geometry: geometry}
	err := s.change(func(items []Template) ([]Template, error) {
		return append(items, item), nil
	})
	return item, err
}

// Rename меняет только имя существующего шаблона.
func (s *Store) Rename(id, name string) (Template, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return Template{}, apperr.New(CodeInvalid)
	}
	var item Template
	err := s.change(func(items []Template) ([]Template, error) {
		index := find(items, id)
		if index < 0 {
			return nil, apperr.New(CodeMissing)
		}
		items[index].Name = name
		item = items[index]
		return items, nil
	})
	return item, err
}

// Delete удаляет только выбранную запись библиотеки.
func (s *Store) Delete(id string) error {
	return s.change(func(items []Template) ([]Template, error) {
		index := find(items, id)
		if index < 0 {
			return nil, apperr.New(CodeMissing)
		}
		return slices.Delete(items, index, index+1), nil
	})
}

func find(items []Template, id string) int {
	return slices.IndexFunc(items, func(item Template) bool { return item.ID == id })
}

func (s *Store) change(update func([]Template) ([]Template, error)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	items, err := s.List()
	if err != nil {
		return err
	}
	items, err = update(items)
	if err != nil {
		return err
	}
	if err := s.file.Save(library{Templates: items}); err != nil {
		return fmt.Errorf("запись библиотеки шаблонов: %w", err)
	}
	return nil
}

func (g Geometry) valid() bool {
	const maxSafeInteger = 1<<53 - 1
	width, height := g.Canvas.Width, g.Canvas.Height
	if width < 1 || height < 1 || width > maxSafeInteger || height > maxSafeInteger || len(g.Rectangles) == 0 {
		return false
	}
	// При масштабировании листа край в float64 может отклониться на один шаг.
	right := math.Nextafter(float64(width), math.Inf(1))
	bottom := math.Nextafter(float64(height), math.Inf(1))
	for _, rect := range g.Rectangles {
		if !(rect.X >= 0 && rect.Y >= 0 && rect.Width > 0 && rect.Height > 0 &&
			rect.X+rect.Width <= right && rect.Y+rect.Height <= bottom) {
			return false
		}
	}
	return true
}
