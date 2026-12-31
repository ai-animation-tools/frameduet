package app

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/yarkovaleksei/go-desktop-kit/apperr"
	"github.com/yarkovaleksei/go-desktop-kit/wailsx"
	"github.com/yarkovaleksei/go-desktop-kit/wire"

	"github.com/ai-animation-tools/frameduet/project"
)

// Префикс сегмента сохраняет даже ID «.» и «..» при нормализации URL браузером.
const originalURLPrefix = "/library/originals/id-"

// ImportResult перечисляет принятые оригиналы и файлы, которые не удалось принять.
type ImportResult struct {
	Generation int             `json:"generation"`
	Accepted   []LibraryItem   `json:"accepted"`
	Rejected   []ImportFailure `json:"rejected"`
}

// LibraryItem связывает оригинал документа с доступом к его рабочей копии.
type LibraryItem struct {
	Original    project.Original `json:"original"`
	URL         string           `json:"url"`
	MediaType   string           `json:"mediaType"`
	Fingerprint string           `json:"fingerprint"`
}

// ImportFailure задаёт код локализации и исходное имя файла.
type ImportFailure struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

// LibraryOptions задаёт операции оболочки для импорта в открытый документ.
type LibraryOptions struct {
	Library *project.WorkingLibrary
	Log     *slog.Logger
	Pick    func(title, filter string) ([]string, error)
}

// LibraryService переводит выбор файлов в импорт оригиналов.
type LibraryService struct {
	o LibraryOptions
}

// NewLibraryService готовит сервис рабочей библиотеки.
func NewLibraryService(o LibraryOptions) *LibraryService {
	if o.Log == nil {
		o.Log = slog.Default()
	}
	return &LibraryService{o: o}
}

// PickImages импортирует выбранные файлы. Отмена возвращает пустой результат.
func (s *LibraryService) PickImages(ctx context.Context, title, filter string) (ImportResult, error) {
	generation := s.o.Library.Generation()
	paths, err := s.o.Pick(title, filter)
	if err != nil {
		s.o.Log.Warn("диалог импорта не открыт", "error", err)
		return ImportResult{}, apperr.Wrap(err, CodeLibraryPick)
	}
	return s.importPaths(ctx, paths, generation), nil
}

func (s *LibraryService) importPaths(ctx context.Context, paths []string, generation int) ImportResult {
	result := ImportResult{Generation: generation}
	for _, path := range paths {
		item, err := s.o.Library.ImportInto(ctx, path, generation)
		if errors.Is(err, project.ErrDocumentReplaced) {
			break
		}
		if err != nil {
			code := CodeLibraryImport
			if errors.Is(err, project.ErrImageDecode) {
				code = CodeLibraryImage
			}
			s.o.Log.Warn("оригинал не принят", "error", err)
			result.Rejected = append(result.Rejected, ImportFailure{Code: code, Name: filepath.Base(path)})
			continue
		}
		result.Accepted = append(result.Accepted, libraryItem(item))
	}
	return wire.Fill(result)
}

func libraryItem(item project.ImportedOriginal) LibraryItem {
	return LibraryItem{
		Original: item.Original, URL: originalURLPrefix + url.PathEscape(item.ID),
		MediaType: item.MediaType, Fingerprint: item.Fingerprint,
	}
}

// ReceiveLibraryDrops принимает только файлы, сброшенные в отмеченную область библиотеки.
func ReceiveLibraryDrops(ctx context.Context, window *application.WebviewWindow, service *LibraryService, projects *ProjectService) {
	window.OnWindowEvent(events.Common.WindowFilesDropped, func(event *application.WindowEvent) {
		drop := event.Context().DropTargetDetails()
		if drop == nil || drop.ElementID != "library-file-drop" {
			return
		}
		projects.beginLibraryDrop()
		result := service.importPaths(ctx, event.Context().DroppedFiles(), service.o.Library.Generation())
		wailsx.Emit(EventLibraryImported, result)
	})
}

// LibraryAssets отдаёт оригиналы текущего документа по ID, без доступа к другим файлам.
func LibraryAssets(library *project.WorkingLibrary, log *slog.Logger) application.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id, matched := strings.CutPrefix(r.URL.Path, originalURLPrefix)
			if !matched {
				next.ServeHTTP(w, r)
				return
			}
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				w.Header().Set("Allow", "GET, HEAD")
				w.WriteHeader(http.StatusMethodNotAllowed)
				return
			}
			err := library.ReadOriginal(id, func(item project.ImportedOriginal, file *os.File) error {
				stat, err := file.Stat()
				if err != nil {
					return err
				}
				w.Header().Set("Content-Type", item.MediaType)
				w.Header().Set("Cache-Control", "no-store")
				http.ServeContent(w, r, "", stat.ModTime(), file)
				return nil
			})
			if err != nil {
				if !errors.Is(err, project.ErrOriginalNotFound) {
					log.Warn("копия оригинала недоступна", "error", err)
				}
				http.NotFound(w, r)
			}
		})
	}
}
