package project

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/yarkovaleksei/go-desktop-kit/atomicfile"
)

// ErrDocumentReplaced сообщает, что операция относится к ранее открытому документу.
var ErrDocumentReplaced = errors.New("рабочий документ заменён")

// Snapshot объединяет документ и метаданные рабочих копий.
type Snapshot struct {
	Document   Document
	Originals  []ImportedOriginal
	Generation int
}

// EmptyDocument создаёт полноценный документ версии 1 без записей.
func EmptyDocument() Document {
	return Document{
		FormatVersion: DocumentFormatVersion,
		Originals:     []Original{}, Fragments: []Fragment{},
		Compositions: []Composition{}, Collections: []Collection{},
	}
}

// ReadSnapshot принимает все оригиналы во временную библиотеку и заменяет
// открытую библиотеку только после проверки полного комплекта.
func (l *WorkingLibrary) ReadSnapshot(ctx context.Context, path string) (Snapshot, error) {
	return l.readSnapshot(ctx, path, nil)
}

func (l *WorkingLibrary) readSnapshot(ctx context.Context, path string, beforeReplace func() error) (Snapshot, error) {
	doc, err := ReadDocument(path)
	if err != nil {
		return Snapshot{}, err
	}
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return Snapshot{}, fmt.Errorf("открыть папку проекта: %w", err)
	}
	defer root.Close()

	l.importMu.Lock()
	defer l.importMu.Unlock()
	staged := NewWorkingLibrary(l.cacheDir)
	defer staged.Close()
	items := make([]ImportedOriginal, 0, len(doc.Originals))
	if len(doc.Originals) > 0 {
		if err := staged.prepare(); err != nil {
			return Snapshot{}, err
		}
	}
	for _, original := range doc.Originals {
		item, info, err := staged.readSnapshotOriginal(ctx, root, original)
		if err != nil {
			return Snapshot{}, fmt.Errorf("прочитать оригинал %q: %w", original.Name, err)
		}
		items = append(items, item)
		staged.items[item.ID] = item
		staged.originalFiles = append(staged.originalFiles, info)
	}
	if err := ctx.Err(); err != nil {
		return Snapshot{}, err
	}
	if beforeReplace != nil {
		if err := beforeReplace(); err != nil {
			return Snapshot{}, err
		}
	}
	generation, err := l.replace(staged)
	if err != nil {
		return Snapshot{}, err
	}
	return Snapshot{Document: *doc, Originals: items, Generation: generation}, nil
}

func (l *WorkingLibrary) readSnapshotOriginal(ctx context.Context, root *os.Root, original Original) (ImportedOriginal, os.FileInfo, error) {
	file, info, err := openOriginal(root, filepath.FromSlash(original.Path))
	if err != nil {
		return ImportedOriginal{}, nil, err
	}
	defer file.Close()
	item, err := l.copyImage(ctx, file, original.Name, original.ID)
	if err != nil {
		return ImportedOriginal{}, nil, err
	}
	if item.Width != original.Width || item.Height != original.Height {
		return ImportedOriginal{}, nil, fmt.Errorf("%w: размер оригинала отличается от документа", ErrImageDecode)
	}
	return item, info, nil
}

func openOriginal(root *os.Root, path string) (*os.File, os.FileInfo, error) {
	// Проверка до Open также исключает ожидание на именованном канале.
	info, err := root.Stat(path)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, fmt.Errorf("%w: %q — не обычный файл", ErrInvalidPath, path)
	}
	file, err := root.Open(path)
	if err != nil {
		return nil, nil, err
	}
	return file, info, nil
}

// Reset начинает новый документ и освобождает копии предыдущего.
func (l *WorkingLibrary) Reset() (Snapshot, error) {
	l.importMu.Lock()
	defer l.importMu.Unlock()
	staged := NewWorkingLibrary(l.cacheDir)
	defer staged.Close()
	generation, err := l.replace(staged)
	return Snapshot{Document: EmptyDocument(), Generation: generation}, err
}

// Вызывается с importMu. Активные читатели заканчивают до обмена каталогами.
func (l *WorkingLibrary) replace(staged *WorkingLibrary) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed {
		return l.generation, fmt.Errorf("заменить библиотеку: %w", os.ErrClosed)
	}
	l.dir, staged.dir = staged.dir, l.dir
	l.items, staged.items = staged.items, l.items
	l.originalFiles, staged.originalFiles = staged.originalFiles, l.originalFiles
	l.generation++
	return l.generation, nil
}

type snapshotWriter struct {
	copy    func(io.Writer, io.Reader) (int64, error)
	replace func(string, []byte, os.FileMode) error
}

func newSnapshotWriter() snapshotWriter {
	return snapshotWriter{copy: io.Copy, replace: atomicfile.WriteFile}
}

// WriteSnapshot готовит комплект неизменяемых копий и атомарно заменяет JSON.
// После отказа прежний JSON и все его оригиналы остаются доступны.
func (l *WorkingLibrary) WriteSnapshot(ctx context.Context, path string, doc Document) error {
	return l.writeSnapshot(ctx, path, doc, newSnapshotWriter())
}

func (l *WorkingLibrary) writeSnapshot(ctx context.Context, path string, doc Document, writer snapshotWriter) error {
	if _, err := EncodeDocument(doc); err != nil {
		return err
	}
	l.importMu.Lock()
	defer l.importMu.Unlock()
	l.mu.RLock()
	defer l.mu.RUnlock()
	if l.closed {
		return fmt.Errorf("записать проект: %w", os.ErrClosed)
	}
	directory := filepath.Dir(path)
	// При закрытии библиотека удалит временную папку вместе со всем содержимым.
	if l.dir != "" {
		if rel, err := filepath.Rel(l.dir, directory); err == nil && filepath.IsLocal(rel) {
			return ErrProjectFolder
		}
	}
	root, err := os.OpenRoot(directory)
	if err != nil {
		return fmt.Errorf("открыть папку назначения: %w", err)
	}
	defer root.Close()

	// Даже ошибочный выбор имени документа не должен заменять оригинал.
	target, err := root.Lstat(filepath.Base(path))
	if err == nil && !target.Mode().IsRegular() {
		return fmt.Errorf("%w: назначение документа должно быть обычным файлом", ErrInvalidPath)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("проверить назначение документа: %w", err)
	}
	for _, original := range l.originalFiles {
		if target != nil && os.SameFile(target, original) {
			return ErrExportOriginal
		}
	}

	doc.Originals = append(make([]Original, 0, len(doc.Originals)), doc.Originals...)
	var files []os.FileInfo
	for i, original := range doc.Originals {
		if err := ctx.Err(); err != nil {
			return err
		}
		item, ok := l.items[original.ID]
		if !ok {
			return fmt.Errorf("%w: %q", ErrOriginalNotFound, original.ID)
		}
		if item.Width != original.Width || item.Height != original.Height {
			return invalid("размер оригинала " + original.ID)
		}
		placed, info, err := writer.placeOriginal(ctx, root, l.dir, original, item, target)
		if err != nil {
			return fmt.Errorf("подготовить оригинал %q: %w", original.Name, err)
		}
		doc.Originals[i].Path = placed
		files = append(files, info)
	}
	data, err := EncodeDocument(doc)
	if err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := writer.replace(path, data, atomicfile.JSONPerm); err != nil {
		return fmt.Errorf("заменить документ %q: %w", path, err)
	}
	for _, file := range files {
		l.rememberOriginal(file)
	}
	return nil
}

func (l *WorkingLibrary) rememberOriginal(file os.FileInfo) {
	for _, known := range l.originalFiles {
		if os.SameFile(known, file) {
			return
		}
	}
	l.originalFiles = append(l.originalFiles, file)
}

func (w snapshotWriter) placeOriginal(ctx context.Context, root *os.Root, workingDir string, original Original, item ImportedOriginal, target os.FileInfo) (string, os.FileInfo, error) {
	for _, path := range []string{original.Path, item.Path} {
		if info := matchingOriginal(ctx, root, filepath.FromSlash(path), item, target); info != nil {
			return path, info, nil
		}
	}

	if err := root.MkdirAll("originals", 0o700); err != nil {
		return "", nil, err
	}
	relative := item.Path
	for {
		if err := ctx.Err(); err != nil {
			return "", nil, err
		}
		info, err := w.copyOriginal(ctx, root, workingDir, relative, item)
		if !errors.Is(err, os.ErrExist) {
			return relative, info, err
		}
		relative = "originals/" + rand.Text() + filepath.Ext(item.Path)
	}
}

func matchingOriginal(ctx context.Context, root *os.Root, path string, item ImportedOriginal, target os.FileInfo) os.FileInfo {
	file, info, err := openOriginal(root, path)
	if err != nil {
		return nil
	}
	defer file.Close()
	if target != nil && os.SameFile(info, target) {
		return nil
	}
	hash := sha256.New()
	if _, err := io.Copy(hash, importReader{ctx, file}); err != nil || fmt.Sprintf("%x", hash.Sum(nil)) != item.Fingerprint {
		return nil
	}
	return info
}

func (w snapshotWriter) copyOriginal(ctx context.Context, root *os.Root, workingDir, relative string, item ImportedOriginal) (os.FileInfo, error) {
	source, err := os.Open(filepath.Join(workingDir, filepath.FromSlash(item.Path)))
	if err != nil {
		return nil, err
	}
	defer source.Close()

	path := filepath.FromSlash(relative)
	file, err := root.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, err
	}
	// Незавершённая копия ещё не может быть указана ни в одной версии JSON.
	complete := false
	defer func() {
		if !complete {
			_ = root.Remove(path)
		}
	}()
	hash := sha256.New()
	_, copyErr := w.copy(io.MultiWriter(file, hash), importReader{ctx, source})
	if copyErr == nil && fmt.Sprintf("%x", hash.Sum(nil)) != item.Fingerprint {
		copyErr = ErrImageDecode
	}
	if copyErr == nil {
		copyErr = file.Sync()
	}
	if closeErr := file.Close(); copyErr == nil {
		copyErr = closeErr
	}
	if copyErr != nil {
		return nil, copyErr
	}
	if err := syncOriginalDirectory(root, filepath.Dir(path)); err != nil {
		return nil, err
	}
	info, err := root.Stat(path)
	complete = err == nil
	return info, err
}
