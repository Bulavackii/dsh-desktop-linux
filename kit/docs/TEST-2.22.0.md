# DSH Desktop Kit 2.22.0 — тест

Дата: 2026-11-12.

## MCP trust-flow

- Пресеты GitHub/Filesystem: `trusted:false`.
- ServerCard: кнопка «Проверить и доверять» + confirm с командой/URL.
- После подтверждения: trusted+enabled.
- Deprecated presets удалены из host и client.

## Remote marketplace

- `installFromCatalog` поддерживает `{ url, sha256 }`.
- HTTPS, max 5 MB, SHA-256, tar path traversal check.
- Тест: loopback `.tgz` → установлен `SKILL.md`.
- `loadCatalog` принимает entry без `source`, если есть `url`.

## Проверки

- `marketplace-remote-tests` — OK.
- `integrations-tests` — OK.
- `npm test` — OK.
- build/check — OK.
