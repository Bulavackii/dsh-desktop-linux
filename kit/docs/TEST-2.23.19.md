# DSH Desktop Kit 2.23.19 — pro/flash

Дата: 2026-11-13.

## Проблема

В аккаунте доступна только `deepseek-flash`, а routing ставил
`deepseek-v4-pro` большинству ролей. `startActivation` отклонял модель,
поэтому агенты и рой не стартовали.

## Решение

- По умолчанию **`deepseek-flash` + high effort** для quality-ролей.
- Pro **не подставляется автоматически**.
- Pro включается вручную: `model: deepseek-v4-pro` в роли или `project_agent ... model=deepseek-v4-pro`.
- Если провайдер отклоняет явно выбранный pro, запуск повторяется на flash.

## Проверки

- `agent-extensions-tests` — OK, включая classifier.
- `swarm-tests` — OK.
- `npm test` — exit 0.
- build/check — OK.
- e2e-http — OK.
