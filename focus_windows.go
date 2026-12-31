package main

import (
	"github.com/wailsapp/wails/v3/pkg/w32"
	"golang.org/x/sys/windows"
)

// allowInstanceFocus передаёт право вывести окно вперёд от процесса,
// запущенного Проводником, только получателю повторного запуска.
// Имена служебного окна должны совпадать с windowsLock.acquire в Wails 3.0.0.
func allowInstanceFocus(uniqueID string) {
	id := "wails-app-" + uniqueID
	hwnd := w32.FindWindowW(w32.MustStringToUTF16Ptr(id+"-sic"), w32.MustStringToUTF16Ptr(id+"-siw"))
	if hwnd == 0 {
		return
	}
	_, pid := w32.GetWindowThreadProcessId(hwnd)
	if pid > 0 {
		// Отказ Windows в активации не должен прерывать передачу файла.
		windows.NewLazySystemDLL("user32.dll").NewProc("AllowSetForegroundWindow").Call(uintptr(pid))
	}
}
