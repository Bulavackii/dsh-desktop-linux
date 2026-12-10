# DSH Desktop Kit 2.15.7 — тест

Дата: 2026-11-12.

## README / npm images

- Новый `board-1440.png`: лид, сообщения, задачи, blocked/ready, worktrees.
- Новый `board-390.png`: мобильная доска без overflow.
- README использует новые снимки вместо старого team-1440.

## Проверки

- `browser_qa audit` 390/768/1440: overflow 0, console 0, markup 0.
- `npm test` — exit 0.
- PNG включены в tarball.
