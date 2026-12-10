# DSH Desktop Kit 2.16.2 — тест

Дата: 2026-11-12.

## Board lock

- `board.lock` через `open(..., "wx")`.
- Stale lock старше 30 с удаляется.
- Таймаут ожидания 5 с.
- `postMessage`, `addTask`, `updateTask` — под lock.
- 4 параллельных процесса × 10 сообщений = 40, без потерь.

## Release

- GitHub Actions `publish.yml`, provenance, `NPM_TOKEN`.

## Проверки

- `team-board-tests` — OK, включая concurrency.
- `npm test` — exit 0.
- build/check — OK.
