// Package appinfo — имена приложения. Единственное место, где они записаны в
// Go-коде: остальные пакеты берут их отсюда.
//
// Те же имена повторены вне Go — в файлах сборки и пакетов; их
// совпадение с этими константами проверяет internal/archtest.
package appinfo

const (
	// Name — название продукта: заголовок окна, меню, строка версии.
	Name = "FrameDuet"
	// Description — описание в одну строку.
	Description = "Редактор композиций изображений для сборки и разделения листов"
	// Slug — имя бинаря, каталогов приложения и пакетов: строчные латинские
	// буквы, цифры, дефис.
	Slug = "frameduet"
	// Repo — репозиторий GitHub «владелец/имя», из выпусков которого приходят
	// обновления.
	Repo = "ai-animation-tools/frameduet"
	// ProductID — обратное доменное имя продукта: идентификатор пакета macOS,
	// установщика Windows и одного экземпляра.
	ProductID = "io.github.aianimationtools.frameduet"
	// EnvPrefix — префикс переменных окружения: FRAMEDUET_HOME,
	// FRAMEDUET_CONFIG_DIR и другие (пакет appdirs kit).
	EnvPrefix = "FRAMEDUET"
)
