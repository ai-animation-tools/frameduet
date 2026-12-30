//go:build !unix

package project

import "os"

// Файл уже сброшен через Sync. Синхронизация каталогов недоступна на Windows.
func syncOriginalDirectory(_ *os.Root, _ string) error { return nil }
