# CLAUDE.md

Общие правила для Claude Code и Codex хранятся в одном файле.

@AGENTS.md

## Только для Claude Code

- Сюда — только то, чего у Codex нет. Общее правило, найденное в работе, записывается в `AGENTS.md` или в документ-владелец из `docs/README.md`, а не в автопамять Claude Code: Codex её не видит.
- Скиллы `.agents/skills/` видны Claude Code через симлинки `.claude/skills/<имя>`; новый скилл получает и каталог, и симлинк.
- Для просмотра интерфейса на моках используй конфигурацию ui из .claude/launch.json.
