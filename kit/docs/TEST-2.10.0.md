# DSH Desktop Kit 2.10.0 — тест

Дата: 2026-11-12.

## MCP sampling

- Per-server `sampling: true` (по умолчанию false).
- `sampling/createMessage` → `ctx.approval.request` → `ctx.llm.stream`.
- Approval fail-closed; rejected/unavailable возвращают JSON-RPC error.
- Tools в sampling запрещены.
- maxTokens clamp 1..1024.
- Модель — текущая сессия, fallback на agentDefaultModel.
- Prompt preview в displayReason (EN/RU).

## UI

- Галочка sampling в форме сервера.
- Предупреждение: каждый запрос — approval, tools запрещены, 1024 токена.

## Тесты

- `tools/mcp-sampling-tests.mjs` — allow, reject, disabled, tools, cap, preview.
- `npm test` — exit 0.
- `build:client` / `check:client` — OK.

## Ограничение

Prompt preview не редактируется в approval-карточке; elicitation не реализован.
