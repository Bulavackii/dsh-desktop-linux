# dsh-session-insights

Поиск и дайджест по **локальным** транскриптам DSH (`~/.dsh/sessions/**/session.v4.jsonl.zstd`).

Инструмент `session_insights`:

- `action=search query="…"` — найти решение/фразу в прошлых чатах (сниппеты редактируются: токены скрываются, домашние пути → `%DSH_HOME%`);
- `action=digest` — сессии, ходы, инструменты, реальные ошибки (`isError`), сигналы allowlist/vision/lossless-JSON, темы запросов и повторяющиеся дизайн-правки;
- `action=list` — последние сессии.

Ничего не уходит в сеть. Требуется Node >= 22.15 (zstd). Плагин host-only: без клиентской части и без изменений UI.
