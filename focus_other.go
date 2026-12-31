//go:build !windows

package main

// Передача разрешения на активацию окна нужна только в Windows.
func allowInstanceFocus(string) {}
