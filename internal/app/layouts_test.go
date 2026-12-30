package app

import (
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/yarkovaleksei/go-desktop-kit/apperr"

	"github.com/ai-animation-tools/frameduet/internal/layouts"
	"github.com/ai-animation-tools/frameduet/project"
)

func TestLayoutServiceLibrarySurvivesReopening(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data", "layouts.json")
	service := NewLayoutService(layouts.New(path), slog.Default())
	empty, err := service.List()
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("пустая библиотека = %+v, %v", empty, err)
	}
	geometry := layouts.Geometry{
		Canvas:     layouts.Size{Width: 1920, Height: 1080},
		Rectangles: []project.Rect{{X: 24.5, Y: 13, Width: 485, Height: 512}},
	}
	added, err := service.Add(" Пример ", geometry)
	if err != nil || added.Name != "Пример" || added.ID == "" {
		t.Fatalf("добавление = %+v, %v", added, err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var disk any
	if err := json.Unmarshal(data, &disk); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{"version": 1., "data": map[string]any{"templates": []any{
		map[string]any{"id": added.ID, "name": "Пример", "geometry": map[string]any{
			"canvas":     map[string]any{"width": 1920., "height": 1080.},
			"rectangles": []any{map[string]any{"x": 24.5, "y": 13., "width": 485., "height": 512.}},
		}},
	}}}
	if !reflect.DeepEqual(disk, want) {
		t.Fatalf("состав файла = %s", data)
	}

	reopened := NewLayoutService(layouts.New(path), slog.Default())
	items, err := reopened.List()
	if err != nil || !reflect.DeepEqual(items, []layouts.Template{added}) {
		t.Fatalf("библиотека после открытия = %+v, %v", items, err)
	}
	renamed, err := reopened.Rename(added.ID, "Новый пример")
	if err != nil || renamed.Name != "Новый пример" || renamed.ID != added.ID || !reflect.DeepEqual(renamed.Geometry, geometry) {
		t.Fatalf("переименование = %+v, %v", renamed, err)
	}
	if err := reopened.Delete(added.ID); err != nil {
		t.Fatal(err)
	}
	items, err = service.List()
	if err != nil || len(items) != 0 {
		t.Fatalf("удаление = %+v, %v", items, err)
	}
}

func TestLayoutServicePreservesUnreadableLibrary(t *testing.T) {
	path := filepath.Join(t.TempDir(), "layouts.json")
	broken := []byte(`{"version":2,"data":{"templates":[]}}`)
	if err := os.WriteFile(path, broken, 0600); err != nil {
		t.Fatal(err)
	}
	service := NewLayoutService(layouts.New(path), slog.Default())
	_, err := service.List()
	var coded *apperr.Error
	if !errors.As(err, &coded) || coded.Code != CodeLayoutsRead {
		t.Fatalf("чтение = %v", err)
	}
	_, err = service.Add("Новый", layouts.Geometry{
		Canvas:     layouts.Size{Width: 10, Height: 10},
		Rectangles: []project.Rect{{Width: 10, Height: 10}},
	})
	if !errors.As(err, &coded) || coded.Code != CodeLayoutsWrite {
		t.Fatalf("запись = %v", err)
	}
	stored, err := os.ReadFile(path)
	if err != nil || string(stored) != string(broken) {
		t.Fatalf("сохранность файла: %s, %v", stored, err)
	}
}
