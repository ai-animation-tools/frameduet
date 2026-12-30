package app

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strings"

	"github.com/yarkovaleksei/go-desktop-kit/apperr"
	"github.com/yarkovaleksei/go-desktop-kit/wire"

	"github.com/ai-animation-tools/frameduet/project"
)

// ProjectView содержит полный снимок открытого редактором проекта.
type ProjectView struct {
	Document   project.Document `json:"document"`
	Originals  []LibraryItem    `json:"originals"`
	Generation int              `json:"generation"`
	Path       string           `json:"path"`
}

// ProjectSave сообщает о завершённой записи. Пустой путь означает отмену диалога.
type ProjectSave struct {
	Path           string `json:"path"`
	RecoveryFailed bool   `json:"recoveryFailed"`
}

// ProjectOptions связывает хранилище проектов с диалогами и штатным закрытием окна.
type ProjectOptions struct {
	Session       *project.Session
	Log           *slog.Logger
	PickProject   func(title, filter string) (string, error)
	PickDirectory func(title string) (string, error)
	FinishClose   func()
}

// ProjectService передаёт операции документа в хранилище.
type ProjectService struct {
	o ProjectOptions
}

// NewProjectService готовит сервис открытия, записи и восстановления проектов.
func NewProjectService(o ProjectOptions) *ProjectService {
	if o.Log == nil {
		o.Log = slog.Default()
	}
	return &ProjectService{o: o}
}

// Open выбирает файл проекта. При отмене возвращает nil и сохраняет текущий документ.
func (s *ProjectService) Open(ctx context.Context, title, filter string) (*ProjectView, error) {
	path, err := s.o.PickProject(title, filter)
	if err != nil {
		return nil, s.fail(err, CodeProjectPick)
	}
	if path == "" {
		return nil, nil
	}
	if !strings.EqualFold(filepath.Ext(path), ".frameduet") {
		return nil, apperr.New(CodeProjectOpen)
	}
	snapshot, err := s.o.Session.Open(ctx, path)
	if err != nil {
		return nil, s.fail(err, CodeProjectOpen)
	}
	return projectView(snapshot, s.o.Session.Path()), nil
}

// NewDocument начинает пустой проект.
func (s *ProjectService) NewDocument() (*ProjectView, error) {
	snapshot, err := s.o.Session.NewDocument()
	if err != nil {
		return nil, s.fail(err, CodeProjectDraft)
	}
	return projectView(snapshot, ""), nil
}

// Save выбирает папку для новой версии или записывает документ по прежнему пути.
func (s *ProjectService) Save(ctx context.Context, generation, revision int, document string, saveAs bool, title string) (ProjectSave, error) {
	var directory string
	if saveAs || s.o.Session.Path() == "" {
		var err error
		directory, err = s.o.PickDirectory(title)
		if err != nil {
			return ProjectSave{}, s.fail(err, CodeProjectPick)
		}
		if directory == "" {
			return ProjectSave{}, nil
		}
	}
	doc, err := project.DecodeDocument([]byte(document))
	if err != nil {
		return ProjectSave{}, s.fail(err, CodeProjectSave)
	}
	path, recoveryErr, err := s.o.Session.Save(ctx, generation, revision, *doc, directory)
	if errors.Is(err, project.ErrProjectFolder) {
		return ProjectSave{}, s.fail(err, CodeProjectFolder)
	}
	if err != nil {
		return ProjectSave{}, s.fail(err, CodeProjectSave)
	}
	if recoveryErr != nil {
		s.o.Log.Warn("проект записан, черновик не снят", "error", recoveryErr)
	}
	return ProjectSave{Path: path, RecoveryFailed: recoveryErr != nil}, nil
}

// HasDraft сообщает о наличии снимка после предыдущего сеанса.
func (s *ProjectService) HasDraft() (bool, error) {
	found, err := s.o.Session.HasDraft()
	return found, s.fail(err, CodeProjectRecover)
}

// WriteDraft записывает завершённую редакцию или снимает черновик при возврате к сохранённой.
func (s *ProjectService) WriteDraft(ctx context.Context, generation, revision int, document string) error {
	var doc *project.Document
	if document != "" {
		var err error
		doc, err = project.DecodeDocument([]byte(document))
		if err != nil {
			return s.fail(err, CodeProjectDraft)
		}
	}
	return s.fail(s.o.Session.WriteDraft(ctx, generation, revision, doc), CodeProjectDraft)
}

// Recover загружает отдельный снимок без изменения основной версии.
func (s *ProjectService) Recover(ctx context.Context) (*ProjectView, error) {
	snapshot, err := s.o.Session.Recover(ctx)
	if err != nil {
		return nil, s.fail(err, CodeProjectRecover)
	}
	return projectView(snapshot, ""), nil
}

// DiscardDraft снимает предложение восстановить снимок.
func (s *ProjectService) DiscardDraft(generation, revision int) error {
	return s.fail(s.o.Session.DiscardDraft(generation, revision), CodeProjectDraft)
}

// Close подтверждает закрытие окна после решения пользователя.
func (s *ProjectService) Close(generation, revision int, keepDraft bool) error {
	if !keepDraft {
		if err := s.DiscardDraft(generation, revision); err != nil {
			return err
		}
	}
	s.o.FinishClose()
	return nil
}

func (s *ProjectService) fail(err error, code string) error {
	if err != nil {
		s.o.Log.Warn("операция проекта не завершена", "code", code, "error", err)
	}
	return toError(err, code)
}

func projectView(snapshot project.Snapshot, path string) *ProjectView {
	view := ProjectView{Document: snapshot.Document, Generation: snapshot.Generation, Path: path}
	for _, item := range snapshot.Originals {
		view.Originals = append(view.Originals, libraryItem(item))
	}
	filled := wire.Fill(view)
	return &filled
}
