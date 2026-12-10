# TEST 2.34.0 — locks, runner, release polling, checkpoints, UI coverage

Дата: 2026-12-02 · Windows 11 · Node v24.20.0 · DSH 0.2.x.

## Что проверялось

- **Locks:** атомарный захват, чужой owner, stale takeover, heartbeat/release.
- **Test runner:** шаги из `test:steps` без PowerShell/`&&`-обёртки; failing step.
- **Release:** polling packument и сообщение об асинхронной/staged публикации.
- **Checkpoints:** atomic temp→rename, secret scan, retention, restore.
- **UI coverage:** `.dsh/quality/ui.json`, отдельный interact на сценарий.
- **Runtime:** persistence в `runtime.json`, отсутствие текста команд.
- **Roles:** parsing/prompt `max_turns`/`skills`/`isolation`.
- **Instructions:** catalog + user skills, stale/valid.
- **Release consistency:** `skills/manifest.json`.

## Команды и результаты

| Команда | Результат |
|---|---|
| `node tools/run-tests.mjs` | 43/43 шага |
| `node plugins/dsh-guardrails/tools/guardrails-tests.mjs` | 44 tests OK |
| `node tools/agent-extensions-tests.mjs` | OK |
| `node tools/instructions-tests.mjs` | OK |
| `node tools/ui-gate-tests.mjs` | OK |
| `node tools/memory-tests.mjs` | OK |
| `node tools/quality-pipeline-tests.mjs` | 27 groups OK |
| `node tools/check-release-consistency.mjs` | OK для 2.34.0 |

## Ограничения

- `max_turns` остаётся **advisory**: DSH subagent API не принимает лимит шагов; роль получает бюджет в prompt и должна остановиться сама. Жёсткое принуждение потребует API DSH.
- Locks advisory для не-`project_agent` инструментов; heartbeat 30 с, TTL 15 мин.
- File checkpoint сканирует только файлы ≤512 КБ; крупные бинарники копируются без content-скана.
- Store snapshot/retention не дедуплицирует содержимое: 20 полных копий проекта могут занимать место.
- Release polling ограничен 10 минутами; staged-публикация всё ещё требует 2FA-подтверждения владельца.
