package app

import (
	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/ai-animation-tools/frameduet/internal/settings"
)

// События Go → фронтенд. Типы данных регистрируются в init: генератор
// привязок выводит из них типы событий для TypeScript.
// EventSettingsChanged сообщает о сохранении настроек.
const EventSettingsChanged = "settings:changed"

func init() {
	application.RegisterEvent[settings.Settings](EventSettingsChanged)
}
