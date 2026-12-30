package app

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strings"

	"github.com/ai-animation-tools/frameduet/project"
	"github.com/yarkovaleksei/go-desktop-kit/apperr"
	"github.com/yarkovaleksei/go-desktop-kit/wire"
)

// ExportOptions связывает диалог назначения с рабочей библиотекой.
type ExportOptions struct {
	Library        *project.WorkingLibrary
	Log            *slog.Logger
	Pick           func(title, filename string) (string, error)
	PickDirectory  func(title string) (string, error)
	ConfirmReplace func(ctx context.Context, labels PNGExportLabels, conflicts []string) bool
}

// PNGExportLabels передаёт локализованные строки системных диалогов.
type PNGExportLabels struct {
	Title    string `json:"title"`
	Conflict string `json:"conflict"`
	Replace  string `json:"replace"`
	Cancel   string `json:"cancel"`
}

// PNGExportResult сообщает итог записи каждого PNG по имени файла.
type PNGExportResult struct {
	Canceled bool               `json:"canceled"`
	Written  []string           `json:"written"`
	Failed   []PNGExportFailure `json:"failed"`
}

// PNGExportFailure содержит имя и локализуемую причину отказа.
type PNGExportFailure struct {
	Name string `json:"name"`
	Code string `json:"code"`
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
		return s.writeError(err)
	}
	return nil
}

// SavePNGs предлагает выбрать папку, подтвердить замену и получить итог по файлам.
func (s *ExportService) SavePNGs(ctx context.Context, files []project.PNGFile, labels PNGExportLabels) (PNGExportResult, error) {
	path, err := s.o.PickDirectory(labels.Title)
	if err != nil {
		s.o.Log.Warn("диалог экспорта не открыт", "error", err)
		return PNGExportResult{}, apperr.Wrap(err, CodeExportPick)
	}
	if path == "" {
		return wire.Fill(PNGExportResult{Canceled: true}), nil
	}
	batch, err := s.o.Library.WritePNGs(ctx, path, files, func(conflicts []string) bool {
		return s.o.ConfirmReplace(ctx, labels, conflicts)
	})
	if err != nil {
		return PNGExportResult{}, s.writeError(err)
	}
	result := PNGExportResult{Canceled: batch.Canceled, Written: batch.Written}
	for _, failure := range batch.Failed {
		result.Failed = append(result.Failed, PNGExportFailure{Name: failure.Name, Code: s.writeError(failure.Err).Code})
	}
	return wire.Fill(result), nil
}

func (s *ExportService) writeError(err error) *apperr.Error {
	if errors.Is(err, project.ErrExportOriginal) {
		return apperr.New(CodeExportOriginal)
	}
	s.o.Log.Warn("PNG не записан", "error", err)
	return apperr.Wrap(err, CodeExportWrite)
}
