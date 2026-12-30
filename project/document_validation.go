package project

import (
	"fmt"
	"io/fs"
	"math"
	"regexp"
	"strings"
)

var backgroundColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func (doc Document) validate() error {
	originals, err := indexByID(doc.Originals, "originals", func(item Original) string { return item.ID })
	if err != nil {
		return err
	}
	fragments, err := indexByID(doc.Fragments, "fragments", func(item Fragment) string { return item.ID })
	if err != nil {
		return err
	}
	compositions, err := indexByID(doc.Compositions, "compositions", func(item Composition) string { return item.ID })
	if err != nil {
		return err
	}
	collections, err := indexByID(doc.Collections, "collections", func(item Collection) string { return item.ID })
	if err != nil {
		return err
	}

	for _, original := range doc.Originals {
		if !validSize(original.Width, original.Height) {
			return invalid("размер оригинала " + original.ID)
		}
		if original.Path == "." || !fs.ValidPath(original.Path) || strings.ContainsAny(original.Path, "\\:\x00") {
			return fmt.Errorf("%w: %q", ErrInvalidPath, original.Path)
		}
	}
	for _, fragment := range doc.Fragments {
		if fragment.OriginalID == "" {
			return invalid("оригинал фрагмента " + fragment.ID)
		}
		original, exists := originals[fragment.OriginalID]
		if !exists {
			return missing(fragment.OriginalID, "фрагмент "+fragment.ID)
		}
		if !fragment.Rect.inside(original.bounds()) {
			return invalid("область фрагмента " + fragment.ID)
		}
	}
	for _, composition := range doc.Compositions {
		if err := validateComposition(composition, originals, fragments); err != nil {
			return err
		}
	}
	for _, collection := range doc.Collections {
		if collection.Members == nil {
			return invalid("участники коллекции " + collection.ID)
		}
		seen := make(map[Reference]bool, len(collection.Members))
		for _, member := range collection.Members {
			if member.ID == "" {
				return invalid("участник коллекции " + collection.ID)
			}
			var exists bool
			switch member.Kind {
			case "original":
				_, exists = originals[member.ID]
			case "fragment":
				_, exists = fragments[member.ID]
			case "composition":
				_, exists = compositions[member.ID]
			default:
				return invalid("вид участника коллекции " + collection.ID)
			}
			if !exists {
				return missing(member.ID, "коллекция "+collection.ID)
			}
			if seen[member] {
				return invalid("повтор участника коллекции " + collection.ID)
			}
			seen[member] = true
		}
	}
	return validateCollectionParents(doc.Collections, collections)
}

func validateComposition(composition Composition, originals map[string]Original, fragments map[string]Fragment) error {
	canvas := composition.Canvas
	if !validSize(canvas.Width, canvas.Height) {
		return invalid("размер листа " + composition.ID)
	}
	if canvas.Background != nil && !backgroundColor.MatchString(*canvas.Background) {
		return invalid("фон листа " + composition.ID)
	}
	if _, err := indexByID(composition.Frames, "рамки листа "+composition.ID, func(item Frame) string { return item.ID }); err != nil {
		return err
	}
	if len(composition.AcceptedRepeats) > 0 {
		if _, err := indexByID(composition.AcceptedRepeats, "повторы листа "+composition.ID, func(item string) string { return item }); err != nil {
			return err
		}
	}
	for _, frame := range composition.Frames {
		owner := fmt.Sprintf("рамка %s листа %s", frame.ID, composition.ID)
		if !frame.Rect.valid() {
			return invalid(owner)
		}
		if frame.Content == nil {
			continue
		}
		source := frame.Content.Source
		if source.ID == "" {
			return invalid("источник: " + owner)
		}
		var bounds Rect
		var exists bool
		switch source.Kind {
		case "original":
			var original Original
			original, exists = originals[source.ID]
			bounds = original.bounds()
		case "fragment":
			var fragment Fragment
			fragment, exists = fragments[source.ID]
			bounds = fragment.Rect
		default:
			return invalid("вид источника: " + owner)
		}
		if !exists {
			return missing(source.ID, owner)
		}
		if frame.Content.Fit != "contain" && frame.Content.Fit != "cover" {
			return invalid("режим вписывания: " + owner)
		}
		if crop := frame.Content.Crop; crop != nil && !crop.inside(bounds) {
			return invalid("вырез: " + owner)
		}
	}
	return nil
}

func validateCollectionParents(items []Collection, collections map[string]Collection) error {
	checked := make(map[string]bool, len(items))
	for _, collection := range items {
		branch := make(map[string]bool)
		for current := collection; !checked[current.ID]; {
			if branch[current.ID] {
				return fmt.Errorf("%w: %s", ErrCollectionCycle, current.ID)
			}
			branch[current.ID] = true
			if current.ParentID == nil {
				break
			}
			if *current.ParentID == "" {
				return invalid("родитель коллекции " + current.ID)
			}
			parent, exists := collections[*current.ParentID]
			if !exists {
				return missing(*current.ParentID, "коллекция "+current.ID)
			}
			current = parent
		}
		for id := range branch {
			checked[id] = true
		}
	}
	return nil
}

func indexByID[T any](items []T, field string, idOf func(T) string) (map[string]T, error) {
	if items == nil {
		return nil, invalid(field)
	}
	index := make(map[string]T, len(items))
	for _, item := range items {
		id := idOf(item)
		if _, exists := index[id]; id == "" || exists {
			return nil, invalid(fmt.Sprintf("идентификатор %q в %s", id, field))
		}
		index[id] = item
	}
	return index, nil
}

func (original Original) bounds() Rect {
	return Rect{Width: original.Width, Height: original.Height}
}

func (rect Rect) valid() bool {
	return finite(rect.X) && finite(rect.Y) && finite(rect.Width) && finite(rect.Height) && rect.Width > 0 && rect.Height > 0
}

func (rect Rect) inside(bounds Rect) bool {
	// Сравниваем края, как в редакторе. Разность 100 − 99,9 в float64 меньше 0,1.
	return rect.valid() && rect.X >= bounds.X && rect.Y >= bounds.Y &&
		rect.X+rect.Width <= bounds.X+bounds.Width && rect.Y+rect.Height <= bounds.Y+bounds.Height
}

func validSize(width, height float64) bool {
	return width > 0 && height > 0 && pixelInteger(width) && pixelInteger(height)
}

func pixelInteger(value float64) bool {
	const maxSafeInteger = 1<<53 - 1
	return math.Abs(value) <= maxSafeInteger && math.Trunc(value) == value
}

func finite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

func invalid(field string) error {
	return fmt.Errorf("%w: %s", ErrInvalidDocument, field)
}

func missing(id, owner string) error {
	return fmt.Errorf("%w: %q из %s", ErrMissingReference, id, owner)
}
