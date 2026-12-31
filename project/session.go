package project

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

const documentName = "project.frameduet"

// ErrProjectFolder означает, что назначение занято проектом или служебными данными.
var ErrProjectFolder = errors.New("назначение уже используется FrameDuet")

// Session сериализует запись и замену открытого документа в одной оболочке.
type Session struct {
	mu        sync.Mutex
	library   *WorkingLibrary
	draftPath string
	path      string
	latest    int
	settled   int
	writer    snapshotWriter
}

// NewSession владеет путями одной открытой версии и отдельного черновика.
func NewSession(library *WorkingLibrary, recoveryDir string) *Session {
	return &Session{
		library: library, draftPath: filepath.Join(recoveryDir, documentName),
		writer: newSnapshotWriter(),
	}
}

// Path возвращает путь последней основной версии открытого документа.
func (s *Session) Path() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.path
}

// IsOpen проверяет, совпадает ли путь с открытой ручной версией, включая ссылки.
func (s *Session) IsOpen(path string) bool {
	current := s.Path()
	return path != "" && current != "" && samePath(path, current)
}

// Open читает выбранный проект целиком, затем заменяет документ и его черновик.
func (s *Session) Open(ctx context.Context, path string) (Snapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.usesRecoveryPath(path) {
		return Snapshot{}, ErrProjectFolder
	}
	snapshot, err := s.library.readSnapshot(ctx, path, s.clearDraft)
	if err != nil {
		return Snapshot{}, err
	}
	s.setDocumentPath(path)
	return snapshot, nil
}

// NewDocument начинает пустой проект и гасит черновик прежнего документа.
func (s *Session) NewDocument() (Snapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.clearDraft(); err != nil {
		return Snapshot{}, err
	}
	snapshot, err := s.library.Reset()
	if err != nil {
		return Snapshot{}, err
	}
	s.setDocumentPath("")
	return snapshot, nil
}

func (s *Session) setDocumentPath(path string) {
	s.path = path
	s.latest = 0
	s.settled = 0
}

// Save записывает документ. Непустой directory задаёт папку для новой независимой версии.
// После успешной записи ошибка уборки черновика возвращается отдельно.
func (s *Session) Save(ctx context.Context, generation, revision int, doc Document, directory string) (path string, recoveryErr error, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if generation != s.library.Generation() || revision < s.latest {
		return "", nil, ErrDocumentReplaced
	}
	path = s.path
	if directory != "" {
		path, err = freshProjectPath(directory)
		if err != nil {
			return "", nil, err
		}
	}
	if path == "" {
		return "", nil, fmt.Errorf("записать проект: %w", ErrInvalidPath)
	}
	if s.usesRecoveryPath(path) {
		return "", nil, ErrProjectFolder
	}
	if err := s.library.writeSnapshot(ctx, path, doc, s.writer); err != nil {
		return "", nil, err
	}
	s.path = path
	s.latest = revision
	s.settled = revision
	return path, s.clearDraft(), nil
}

// Основной проект должен пережить снятие черновика, даже если его папку
// или файл выбрали через ссылку под другим именем.
func (s *Session) usesRecoveryPath(path string) bool {
	return samePath(filepath.Dir(path), filepath.Dir(s.draftPath)) || samePath(path, s.draftPath)
}

func samePath(left, right string) bool {
	if filepath.Clean(left) == filepath.Clean(right) {
		return true
	}
	leftInfo, err := os.Stat(left)
	if err != nil {
		return false
	}
	rightInfo, err := os.Stat(right)
	return err == nil && os.SameFile(leftInfo, rightInfo)
}

func freshProjectPath(directory string) (string, error) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return "", fmt.Errorf("прочитать выбранную папку: %w", err)
	}
	for _, entry := range entries {
		if strings.EqualFold(filepath.Ext(entry.Name()), ".frameduet") {
			return "", ErrProjectFolder
		}
	}
	return filepath.Join(directory, documentName), nil
}

// HasDraft сообщает о наличии черновика. Комплект проверяется при восстановлении.
func (s *Session) HasDraft() (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := os.Lstat(s.draftPath)
	switch {
	case err == nil:
		return true, nil
	case errors.Is(err, os.ErrNotExist):
		return false, nil
	default:
		return false, fmt.Errorf("проверить черновик: %w", err)
	}
}

// WriteDraft записывает завершённую редакцию. Nil означает возврат к сохранённому снимку.
func (s *Session) WriteDraft(ctx context.Context, generation, revision int, doc *Document) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if generation != s.library.Generation() || revision <= s.settled || revision < s.latest {
		return nil
	}
	s.latest = revision
	if doc == nil {
		return s.clearDraft()
	}
	if err := os.MkdirAll(filepath.Dir(s.draftPath), 0o700); err != nil {
		return fmt.Errorf("создать папку черновика: %w", err)
	}
	return s.library.writeSnapshot(ctx, s.draftPath, *doc, s.writer)
}

// Recover открывает отдельный снимок как несохранённый проект.
func (s *Session) Recover(ctx context.Context) (Snapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	snapshot, err := s.library.ReadSnapshot(ctx, s.draftPath)
	if err != nil {
		return Snapshot{}, err
	}
	s.setDocumentPath("")
	return snapshot, nil
}

// DiscardDraft убирает черновик и запрещает поздней записи той же редакции вернуть его.
func (s *Session) DiscardDraft(generation, revision int) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if generation != s.library.Generation() || revision < s.latest {
		return ErrDocumentReplaced
	}
	if err := s.clearDraft(); err != nil {
		return err
	}
	s.latest = revision
	s.settled = revision
	return nil
}

func (s *Session) clearDraft() error {
	// Удаляется только входная точка восстановления. Копии оригиналов могут
	// оказаться единственными оставшимися файлами после удаления исходников.
	if err := os.Remove(s.draftPath); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("снять черновик восстановления: %w", err)
	}
	return nil
}
