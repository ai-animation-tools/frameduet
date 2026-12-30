package project_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/ai-animation-tools/frameduet/project"
)

func TestDocumentRoundTrip(t *testing.T) {
	fixture := documentFixture(t)
	doc, err := project.DecodeDocument(fixture)
	if err != nil {
		t.Fatal(err)
	}
	output, err := project.EncodeDocument(*doc)
	if err != nil {
		t.Fatal(err)
	}
	assertSameJSON(t, fixture, output)

	reread, err := project.DecodeDocument(output)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(doc, reread) {
		t.Fatal("повторное чтение изменило документ")
	}

	doc.Fragments[0].Name = "Переименованный фрагмент"
	doc.Collections[0].Name = "Переименованная подборка"
	output, err = project.EncodeDocument(*doc)
	if err != nil {
		t.Fatal(err)
	}
	expected := bytes.ReplaceAll(fixture, []byte("Upper middle"), []byte("Переименованный фрагмент"))
	expected = bytes.ReplaceAll(expected, []byte("Color studies"), []byte("Переименованная подборка"))
	assertSameJSON(t, expected, output)
}

func TestDocumentKeepsFractionalCoordinates(t *testing.T) {
	fixture := bytes.Replace(documentFixture(t), []byte(`"x": 110`), []byte(`"x": 110.125`), 1)
	doc, err := project.DecodeDocument(fixture)
	if err != nil {
		t.Fatal(err)
	}
	output, err := project.EncodeDocument(*doc)
	if err != nil {
		t.Fatal(err)
	}
	assertSameJSON(t, fixture, output)
}

func TestDocumentKeepsOptionalRepeatChoices(t *testing.T) {
	fixture := documentFixture(t)
	doc, err := project.DecodeDocument(fixture)
	if err != nil {
		t.Fatal(err)
	}
	sheet := &doc.Compositions[0]
	sheet.AcceptedRepeats = []string{"test-group"}
	data, err := project.EncodeDocument(*doc)
	if err != nil {
		t.Fatal(err)
	}
	loaded, err := project.DecodeDocument(data)
	if err != nil || !reflect.DeepEqual(doc, loaded) {
		t.Fatalf("отметка повтора не восстановилась: %v", err)
	}
	for _, replacement := range []string{`"acceptedRepeats":null`, `"acceptedRepeats":[""]`, `"acceptedRepeats":["test-group","test-group"]`, `"unknown":["test-group"]`} {
		invalid := bytes.Replace(data, []byte(`"acceptedRepeats":["test-group"]`), []byte(replacement), 1)
		if _, err := project.DecodeDocument(invalid); !errors.Is(err, project.ErrInvalidDocument) {
			t.Errorf("поле %s принято, ошибка %v", replacement, err)
		}
	}
	sheet.AcceptedRepeats = nil
	data, err = project.EncodeDocument(*doc)
	if err != nil {
		t.Fatal(err)
	}
	assertSameJSON(t, fixture, data)
}

func TestDocumentFractionalCropAtEdge(t *testing.T) {
	doc, err := project.DecodeDocument(documentFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	crop := doc.Compositions[0].Frames[0].Content.Crop
	crop.Y, crop.Height = 0.1, 99.9
	data, err := project.EncodeDocument(*doc)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := project.DecodeDocument(data); err != nil {
		t.Fatal(err)
	}
	crop.Height = 99.91
	if _, err := project.EncodeDocument(*doc); !errors.Is(err, project.ErrInvalidDocument) {
		t.Fatalf("вырез вышел за край фрагмента, получено %v", err)
	}
}

func TestReadDocumentErrorsPreserveFile(t *testing.T) {
	fixture := documentFixture(t)
	for _, test := range []struct {
		name string
		old  string
		new  string
		want error
	}{
		{"ссылка", `"originalId": "original-1"`, `"originalId": "missing"`, project.ErrMissingReference},
		{"версия", `"formatVersion": 1`, `"formatVersion": 2`, project.ErrUnsupportedVersion},
		{"цикл", `"parentId": null`, `"parentId": "collection-2"`, project.ErrCollectionCycle},
		{"выход из папки", `originals/source-1.png`, `../source-1.png`, project.ErrInvalidPath},
		{"путь с диском", `originals/source-1.png`, `C:/originals/source-1.png`, project.ErrInvalidPath},
		{"обязательный null", `"content": null`, `"Content": null`, project.ErrInvalidDocument},
		{"null вместо координаты", `"x": 100`, `"x": null`, project.ErrInvalidDocument},
		{"вырез вне фрагмента", `"x": 110`, `"x": 90`, project.ErrInvalidDocument},
		{"синтаксис JSON", `"originals": [`, `"originals": {`, project.ErrInvalidDocument},
	} {
		t.Run(test.name, func(t *testing.T) {
			data := bytes.Replace(fixture, []byte(test.old), []byte(test.new), 1)
			if bytes.Equal(data, fixture) {
				t.Fatal("проверочный документ не изменён")
			}
			path := filepath.Join(t.TempDir(), "project.frameduet")
			if err := os.WriteFile(path, data, 0o600); err != nil {
				t.Fatal(err)
			}
			doc, err := project.ReadDocument(path)
			if doc != nil || !errors.Is(err, test.want) {
				t.Fatalf("ожидалась ошибка %v, возвращено %v, документ %v", test.want, err, doc != nil)
			}
			after, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Equal(data, after) {
				t.Fatal("ошибка открытия изменила файл")
			}
		})
	}
}

func documentFixture(t *testing.T) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "docs", "examples", "synthetic-project.json"))
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func assertSameJSON(t *testing.T, want, got []byte) {
	t.Helper()
	var first, second any
	if err := json.Unmarshal(want, &first); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(got, &second); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(first, second) {
		t.Fatalf("содержимое JSON изменилось: %s", got)
	}
}
