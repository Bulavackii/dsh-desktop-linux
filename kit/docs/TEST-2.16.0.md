# DSH Desktop Kit 2.16.0 — тест

Дата: 2026-11-12.

## dsh-integrations

- Marketplace: локальный каталог, SHA-256, backup, установка навыка.
- IDE bridge: localhost HTTP, bearer, `/health`, `/context`.
- Sandbox: `enforcement:false` + объяснение.

## UI

- Экран «Интеграции».
- 390/768/1440: overflow 0, console 0, markup 0.

## Проверки

- `integrations-tests` — OK.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.
- Tarball включает `plugins/dsh-integrations` и скриншоты.
