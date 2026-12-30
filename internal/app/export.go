package app

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strings"

	"github.com/ai-animation-tools/frameduet/project"
	"github.com/yarkovaleksei/go-desktop-kit/apperr"
)

// ExportOptions связывает диалог назначения с рабочей библиотекой.
type ExportOptions struct {
	Library *project.WorkingLibrary
	Log     *slog.Logger
	Pick    func(title, filename string) (string, error)
}

// ExportService записывает изображение, подготовленное редактором.
type ExportService struct {
	o ExportOptions
}

// NewExportService готовит сервис экспорта.
func NewExportService(o ExportOptions) *ExportService {
	if o.Log == nil {
		o.Log = slog.Default()
	}
	return &ExportService{o: o}
}

// SavePNG предлагает назначение и записывает PNG. Отмена не пишет на диск.
func (s *ExportService) SavePNG(ctx context.Context, data []byte, title, filename string) error {
	path, err := s.o.Pick(title, filename)
	if err != nil {
		s.o.Log.Warn("диалог экспорта не открыт", "error", err)
		return apperr.Wrap(err, CodeExportPick)
	}
	if path == "" {
		return nil
	}
	if err := ctx.Err(); err != nil {
		return apperr.Wrap(err, CodeExportWrite)
	}
	if !strings.EqualFold(filepath.Ext(path), ".png") {
		return apperr.New(CodeExportExtension)
	}
	if err := s.o.Library.WritePNG(path, data); err != nil {
		if errors.Is(err, project.ErrExportOriginal) {
			return apperr.New(CodeExportOriginal)
		}
		s.o.Log.Warn("PNG не записан", "error", err)
		return apperr.Wrap(err, CodeExportWrite)
	}
	return nil
}
