package project

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"reflect"
	"strings"
)

// DocumentFormatVersion — версия схемы проекта, независимая от версии приложения.
const DocumentFormatVersion = 1

var (
	// ErrInvalidDocument означает неверную структуру или недопустимое значение в документе.
	ErrInvalidDocument = errors.New("некорректный документ")
	// ErrUnsupportedVersion означает, что версия формата неизвестна читателю.
	ErrUnsupportedVersion = errors.New("неподдерживаемая версия документа")
	// ErrInvalidPath означает, что путь оригинала не является допустимым относительным путём.
	ErrInvalidPath = errors.New("недопустимый путь оригинала")
	// ErrMissingReference означает, что цель ссылки отсутствует среди записей нужного вида.
	ErrMissingReference = errors.New("потерянная ссылка")
	// ErrCollectionCycle означает, что коллекция прямо или косвенно ссылается на себя как на родителя.
	ErrCollectionCycle = errors.New("цикл коллекций")
)

// Document — содержимое переносимого проекта в формате версии 1.
type Document struct {
	FormatVersion float64       `json:"formatVersion"`
	Originals     []Original    `json:"originals"`
	Fragments     []Fragment    `json:"fragments"`
	Compositions  []Composition `json:"compositions"`
	Collections   []Collection  `json:"collections"`
}

// Original описывает проектную копию и размеры оригинала с учётом ориентации.
type Original struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Path   string  `json:"path"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// Rect задаёт положение и размер в пикселях своей системы координат.
type Rect struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// Fragment именует прямоугольную область ориентированного оригинала.
type Fragment struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	OriginalID string `json:"originalId"`
	Rect       Rect   `json:"rect"`
}

// Canvas задаёт размеры листа и цвет фона. Nil обозначает прозрачность.
type Canvas struct {
	Width      float64 `json:"width"`
	Height     float64 `json:"height"`
	Background *string `json:"background"`
}

// Composition описывает один лист. В Frames первым идёт нижний слой.
type Composition struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Canvas          Canvas   `json:"canvas"`
	Frames          []Frame  `json:"frames"`
	AcceptedRepeats []string `json:"acceptedRepeats,omitempty"`
}

// Frame задаёт место на полотне. Рамка без содержимого сохраняет геометрию.
type Frame struct {
	ID      string        `json:"id"`
	Rect    Rect          `json:"rect"`
	Content *FrameContent `json:"content"`
}

// FrameContent описывает источник рамки и независимое кадрирование в ориентированном оригинале.
type FrameContent struct {
	Source Reference `json:"source"`
	Fit    string    `json:"fit"`
	Crop   *Rect     `json:"crop"`
}

// Reference связывает запись с объектом указанного вида по устойчивому ID.
type Reference struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
}

// Collection ссылается на родителя и упорядоченных участников без перемещения файлов.
type Collection struct {
	ID       string      `json:"id"`
	Name     string      `json:"name"`
	ParentID *string     `json:"parentId"`
	Members  []Reference `json:"members"`
}

// ReadDocument читает JSON проекта, проверяет документ и не открывает его оригиналы.
func ReadDocument(path string) (*Document, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("прочитать документ %q: %w", path, err)
	}
	doc, err := DecodeDocument(data)
	if err != nil {
		return nil, fmt.Errorf("открыть документ %q: %w", path, err)
	}
	return doc, nil
}

// DecodeDocument проверяет структуру, относительные пути и ссылки документа из памяти.
func DecodeDocument(data []byte) (*Document, error) {
	var root map[string]any
	if err := json.Unmarshal(data, &root); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidDocument, err)
	}
	version, ok := root["formatVersion"].(float64)
	if !ok || !pixelInteger(version) {
		return nil, invalid("formatVersion")
	}
	if version != DocumentFormatVersion {
		return nil, fmt.Errorf("%w: %v", ErrUnsupportedVersion, version)
	}
	var doc Document
	if err := decodeJSONValue(root, reflect.ValueOf(&doc).Elem(), "document"); err != nil {
		return nil, err
	}
	if err := doc.validate(); err != nil {
		return nil, err
	}
	return &doc, nil
}

// EncodeDocument проверяет документ и возвращает JSON без обращения к файловой системе.
func EncodeDocument(doc Document) ([]byte, error) {
	if doc.FormatVersion != DocumentFormatVersion {
		if !pixelInteger(doc.FormatVersion) {
			return nil, invalid("formatVersion")
		}
		return nil, fmt.Errorf("%w: %v", ErrUnsupportedVersion, doc.FormatVersion)
	}
	if err := doc.validate(); err != nil {
		return nil, err
	}
	return json.Marshal(doc)
}

// Поля структуры задают точную форму версии 1. encoding/json самостоятельно
// допускает пропуск полей, null для числа и регистронезависимые имена полей.
func decodeJSONValue(value any, target reflect.Value, field string) error {
	switch target.Kind() {
	case reflect.Pointer:
		if value == nil {
			return nil
		}
		target.Set(reflect.New(target.Type().Elem()))
		return decodeJSONValue(value, target.Elem(), field)
	case reflect.Struct:
		fields, ok := value.(map[string]any)
		if !ok {
			return invalid(field)
		}
		read := 0
		for i := range target.NumField() {
			name, options, _ := strings.Cut(target.Type().Field(i).Tag.Get("json"), ",")
			item, present := fields[name]
			if !present {
				if options == "omitempty" {
					continue
				}
				return invalid(field + "." + name)
			}
			if err := decodeJSONValue(item, target.Field(i), field+"."+name); err != nil {
				return err
			}
			read++
		}
		if read != len(fields) {
			return invalid(field)
		}
		return nil
	case reflect.Slice:
		items, ok := value.([]any)
		if !ok {
			return invalid(field)
		}
		target.Set(reflect.MakeSlice(target.Type(), len(items), len(items)))
		for i, item := range items {
			if err := decodeJSONValue(item, target.Index(i), fmt.Sprintf("%s[%d]", field, i)); err != nil {
				return err
			}
		}
		return nil
	case reflect.Float64:
		if number, ok := value.(float64); ok {
			target.SetFloat(number)
			return nil
		}
	case reflect.String:
		if text, ok := value.(string); ok {
			target.SetString(text)
			return nil
		}
	}
	return invalid(field)
}
