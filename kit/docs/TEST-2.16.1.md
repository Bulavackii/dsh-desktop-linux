# DSH Desktop Kit 2.16.1 — тест

Дата: 2026-11-12.

## Fix

- `/api/dsh-integrations/status|install|bridge-start|bridge-stop` 404.
- Причина: API регистрировался только через `ctx.inject(["connection"])`; хост-плагин мог не дойти до колбэка.
- Теперь: прямой `ctx.get("connection")` + fallback `inject`.
- Удалена необязательная `/integrations` команда, которая могла прервать inject.

## Проверки

- `integrations-tests` — marketplace, bridge, fake mount routes — OK.
- `npm test` — exit 0.
- build/check — OK.
