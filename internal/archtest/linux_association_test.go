package archtest

import (
	"encoding/xml"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/ai-animation-tools/frameduet/internal/appinfo"
)

// TestLinuxDocumentAssociation сверяет контракт ярлыка с типом документа и
// проверяет, что их вместе со значком получат все три установочных пакета.
func TestLinuxDocumentAssociation(t *testing.T) {
	root := moduleRoot(t)
	readBuild := func(name string) []byte {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(root, "build", "linux", filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		return data
	}

	slug := appinfo.Slug
	mimeType := "application/x-" + slug
	desktopName := slug + ".desktop"
	mimeFile := slug + ".xml"
	iconFile := "application-x-" + slug + ".svg"

	desktop := strings.Split(string(readBuild(desktopName)), "\n")
	keys := make(map[string]string)
	for _, line := range desktop {
		if key, value, ok := strings.Cut(line, "="); ok {
			keys[key] = value
		}
	}
	if keys["Exec"] != slug+" %f" || keys["DBusActivatable"] == "true" {
		t.Errorf("%s должен передавать один локальный путь через Exec=%s %%f", desktopName, slug)
	}
	if keys["MimeType"] != mimeType+";" {
		t.Errorf("MimeType в %s = %q, ожидается %s;", desktopName, keys["MimeType"], mimeType)
	}

	var mimeInfo struct {
		XMLName xml.Name `xml:"http://www.freedesktop.org/standards/shared-mime-info mime-info"`
		Types   []struct {
			Name  string `xml:"type,attr"`
			Globs []struct {
				Pattern string `xml:"pattern,attr"`
			} `xml:"glob"`
		} `xml:"mime-type"`
	}
	if err := xml.Unmarshal(readBuild("mime/"+mimeFile), &mimeInfo); err != nil {
		t.Fatal(err)
	}
	if len(mimeInfo.Types) != 1 || mimeInfo.Types[0].Name != mimeType {
		t.Fatalf("%s должен определять только тип %s", mimeFile, mimeType)
	}
	if globs := mimeInfo.Types[0].Globs; len(globs) != 1 || globs[0].Pattern != "*."+slug {
		t.Errorf("%s должен распознавать только *.%s", mimeFile, slug)
	}

	const iconFolder = "/usr/share/icons/hicolor/scalable/mimetypes/"
	files := map[string]string{
		desktopName:        "/usr/share/applications/" + desktopName,
		"mime/" + mimeFile: "/usr/share/mime/packages/" + mimeFile,
		"mime/" + iconFile: iconFolder + iconFile,
	}
	readBuild("mime/" + iconFile)
	config := string(readBuild("nfpm/nfpm.yaml"))
	for _, entry := range regexp.MustCompile(`(?m)^  - src: `).Split(config, -1)[1:] {
		line, contents, _ := strings.Cut(entry, "\n")
		src, quoted := strings.CutPrefix(line, `"./build/linux/`)
		src = strings.TrimSuffix(src, `"`)
		dst, required := files[src]
		if !quoted || !required {
			continue
		}
		if !strings.HasPrefix(contents, "    dst: \""+dst+"\"\n") || strings.Contains(contents, "\n    packager:") {
			t.Errorf("nfpm.yaml должен класть %s в %s во всех пакетах Linux", src, dst)
		}
		delete(files, src)
	}
	for src := range files {
		t.Errorf("в nfpm.yaml отсутствует %s", src)
	}
}
