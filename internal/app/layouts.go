package app

import (
	"log/slog"

	"github.com/yarkovaleksei/go-desktop-kit/wire"

	"github.com/ai-animation-tools/frameduet/internal/layouts"
)

// LayoutService связывает пользовательскую библиотеку шаблонов с редактором.
type LayoutService struct {
	store *layouts.Store
	log   *slog.Logger
}

// NewLayoutService подключает хранилище, расположение которого задаёт оболочка.
func NewLayoutService(store *layouts.Store, log *slog.Logger) *LayoutService {
	return &LayoutService{store: store, log: log}
}

// List возвращает пользовательские шаблоны.
func (s *LayoutService) List() ([]layouts.Template, error) {
	items, err := s.store.List()
	return wire.Fill(items), s.report(err, CodeLayoutsRead)
}

// Add сохраняет геометрию под введённым именем.
func (s *LayoutService) Add(name string, geometry layouts.Geometry) (layouts.Template, error) {
	item, err := s.store.Add(name, geometry)
	return wire.Fill(item), s.report(err, CodeLayoutsWrite)
}

// Rename меняет имя, сохраняя геометрию и идентификатор записи.
func (s *LayoutService) Rename(id, name string) (layouts.Template, error) {
	item, err := s.store.Rename(id, name)
	return wire.Fill(item), s.report(err, CodeLayoutsWrite)
}

// Delete удаляет запись из библиотеки.
func (s *LayoutService) Delete(id string) error {
	return s.report(s.store.Delete(id), CodeLayoutsWrite)
}

func (s *LayoutService) report(err error, code string) error {
	if err != nil {
		s.log.Warn("операция с библиотекой шаблонов", "error", err)
	}
	return toError(err, code)
}
