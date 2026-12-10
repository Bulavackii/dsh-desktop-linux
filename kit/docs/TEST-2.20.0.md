# DSH Desktop Kit 2.20.0 — тест

Дата: 2026-11-12.

## IDE

- `integrations/vscode/extension.js` — syntax OK.
- `package.json` — valid JSON.
- Команды: health, context.
- URL только 127.0.0.1; токен из настроек.

## Remote marketplace

- loopback HTTP каталог + SHA-256 → `remote.json`.
- mismatch → отказ.
- `loadCatalog` видит remote entries.
- API route `/sync` зарегистрирован.

## Проверки

- `integrations-tests` — OK.
- `npm test` — exit 0.
- build/check — OK.

## Не входит

- OS sandbox enforcement.
- E2E с авторизованным живым DSH.
