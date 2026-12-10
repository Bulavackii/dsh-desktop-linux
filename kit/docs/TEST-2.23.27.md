# TEST 2.23.27 — DSH 0.2.2-rc.3 compatibility (project agents / swarm)

Дата: 2026-11-13. Платформа: Windows 11, Electron-приложение DeepSeek Harness, Node.js 24.x.
Проверял: Lead-агент по поручению владельца пакета.

## Симптом

После обновления приложения DSH `0.2.2-rc.1` → `0.2.2-rc.3` (13.11.2026, ~20:22 MSK)
kit 2.23.26, установленный из npm, перестал запускать агентов:

```text
project_agent researcher: no subagent provider is registered
```

То же для `run` (фон/передний план), `team` и `auto`. Рой, доска и `team_message`
работали только за счёт того, что `team_board` пишет в `.dsh/agents/board.json`;
живые сообщения в rc.3 ещё не проверялись. Куратор памяти проекта падал молча
(ошибка ловится и пишется только в `_access.log`).

## Причина (API 0.2.2-rc.3)

Исходники rc.3 извлечены из `resources\app.asar` (Node-читатель asar, пути ниже —
внутри `app.asar\dsh\node_modules\@deepseek-ai\`):

1. **`ctx.subagents.list()` удалён.** В `dsh-subagent\lib\index.js` у сервиса
   остались `registerProvider`, `getProvider`, `startActivation`, `sendMessage`,
   `interrupt`, `namesOf`, `resolveName`, `rootOf`, … — перечисления провайдеров нет.
   Kit 2.23.26 делал `const providers = subagents.list()` → пустой список →
   собственный throw «no subagent provider is registered».
2. **`startActivation()` стал плоским.** `startLocal(spec)` читает
   `spec.parent`, `spec.prompt`, `spec.signal`, `spec.resolveDirectory(spec)` (`spec.cwd`),
   `spec.agentOptions`, `spec.childId`, `spec.delivery`; вложенный `request`
   (`{ prompt, parent, signal, cwd, agentOptions }`, форма rc.1) больше не читается.
   Провайдер `spawn` регистрируется базовым бандлом с `providerName: spawn`
   (`dsh-subagent-spawn-in-process`), `fork` — с `providerName: fork`.
3. `interrupt(targetSessionId, { kind: "user" })` — authority без `parentSessionId`;
   лишнее поле игнорируется. `sendMessage(sender, targetId, content, options)` не изменился.

## Исправление (2.23.27)

- `plugins/dsh-agent-extensions/lib/agents.js` — `project_agent`:
  - провайдер: `getProvider("spawn" | "fork" | "subagent-spawn-in-process")`,
    если `list()` недоступен; старая ветка `list()` сохранена;
  - `startActivation`: форма выбирается по наличию `subagents.list` —
    плоская для rc.3, вложенный `request` для rc.1/rc.2.
- `plugins/dsh-project-memory/index.js` — куратор памяти использует ту же развилку.

## Проверено

- `node --check` обоих файлов — OK.
- `tools/rc3-compat-tests.mjs` — OK: mock-сервис rc.3 (без `list()`, плоский spec,
  `agentOptions.model` = `deepseek-flash`, `delivery: "caller"`, `childId`),
  legacy-форма с `list()` и вложенным `request`, и явная ошибка при отсутствии провайдера.
- `tools/team-messages-tests.mjs` — OK, включая регистрацию `team_message` через
  `apply(ctx)` и копию сообщения на доску.
- `tools/agent-extensions-tests.mjs`, `swarm-tests.mjs`, `team-board-tests.mjs`,
  `team-agents-tests.mjs`, `team-presets-tests.mjs`, `background-agents-tests.mjs`,
  `transcripts-tests.mjs` — OK (см. прогон в CI/локально).

## Живая проверка после перезапуска DSH (2026-11-13, 20:44–20:50 MSK)

Приложение перезапущено полностью (новый процесс, GUI-порт 62109). Загрузилась
kit **2.23.26** из npm + локальный hotfix; признак — `~/.dsh/skills/.dsh-kit-skills.json`
переписан хостом с `kitVersion: "2.23.26"` (до рестарта оставался 2.23.17, потому
что модули хост-плагинов кэшируются в процессе).

| Проверка | Результат |
|---|---|
| MCP auto-start (фикс 2.23.24) | **PASS**: подняты 4 сервера (`sequential-thinking`, `memory`, `filesystem`, `github`), инструменты `mcp__sequential-thinking__*`, `mcp__memory__*`, `mcp__filesystem__*`, `mcp__github__*` в каталоге |
| `integration_status` / `sandbox_run` (фикс 2.23.24) | **PASS**: оба инструмента зарегистрированы; sandbox вернул stdout, `exitCode: 0`, лимиты применены |
| `project_agent run` (передний план) | **PASS**: `kit=2.23.26; status=OK` на `deepseek-flash/high` |
| `project_agent run background` | **PASS**: run id, `completed`, результат — 18 плагинов, корректные имена |
| `team_message` живой канал | **PASS**: сообщение доставлено ребёнку, он добавил `lead-message=received`; копия на доске |
| `project_agent cancel` | **PASS**: `live`, статус `canceled — canceled by user` |
| `project_agent auto` | **PASS**: выбрал preset `review`, 2 участника + lead; координатор вернул PASS-синтез с evidence |
| `team_board` | **PASS**: 6+ сообщений от участников/лида, задачи и evidence на месте |
| Транскрипты | **частично**: отменённый run сохранил `.dsh/agents/transcripts/<run>.json` (13 записей); завершённый фоновой run — **нет** (rc.3 dispose до settlement). Исправлено в этом же коммите: живая сессия захватывается до settlement |
| `project_worktree list` вне git | **PASS**: понятное сообщение `not a git repository`, без стектрейса |
| `guardrails status`, `repo_map stats`, `plan status` | **PASS** |
| Auto-рой на коротком вопросе | **найдено**: «Проверь статус … и …» получал +1 за «несколько областей» из-за одиночного русского «и» и запускал команду на 3 агента. Исправлено: одиночное «и» больше не считается, покрыто `tools/swarm-tests.mjs` |
| MCP: два менеджера на rc.3 | **ограничение**: в rc.3 появился нативный `@deepseek-ai/dsh-mcp-manager` (entry `include:mcp-manager`), kit 2.23.26 тоже поднимает MCP-серверы. Серверы стартуют (4 дочерних npx-процесса, `mcp__*` инструменты в каталоге), но `mcp__filesystem__*` ограничен `C:\Users\adm\.dsh\profiles\desktop`, а не рабочей папкой из `~/.dsh/mcp.json`. Нужно решение: на rc.3 kit-менеджер не должен дублировать DSH (UI-only) либо обязан согласовывать scope/имена |
| Навыки | 29 из 30 локальных навыков отличаются от кита по содержимому (не только EOL) — это пользовательские или дев-варианты; kit корректно сохраняет их как conflicts, 1 совпадает. Массовый `/kit force` не запускался: он заменил бы реальные правки (есть бэкап, но нужно решение владельца) |
| UI-аудит 390/768/1440 | **ограничение**: headless-Chrome получает `dsh web authentication required` — токен рабочего окна недоступен внешнему браузеру; 0 overflow на пустой auth-странице ничего не доказывает. Клиентский бандл проверен офлайн: `check-client` на установленном `client.js` → OK, `window.__DSH_DESKTOP_KIT__.version = "2.23.26"`; визуальная проверка — в окне приложения (Настройки → Плагины/Агенты) |
| Повторный рестарт (20:52) | **PASS**: hotfix-код загружен (`childSession` в `agents.js:141`, новый `swarm.js:23`), состояние навыков = 2.23.26 |
| Auto-рой на коротком вопросе (после фикса) | **PASS**: `project_agent auto: swarm not needed (score 2 < 3)` |
| Транскрипт завершённого фонового run (после фикса) | **PASS**: `.dsh/agents/transcripts/52d60fc8-0909-466d-b3ad-040e13a684ac.json`, 11 записей, `savedAt` 20:53:48 MSK |

Оба найденных после первого рестарта дефекта исправлены и подтверждены живыми вызовами.
Тестовые `board.json`, `runs.json` и транскрипты заархивированы в
`.dsh/verify-reports/artifacts-20261113-2054/` и удалены из живого проекта.

## Не проверено / ограничения

- **Живой прогон после перезапуска DSH** — выполнен для ядра агентов/роя (см. таблицу выше);
  остаются UI-аудит 390/768/1440 и smoke остальных 14 плагинов на rc.3.
  Host-плагины кэшируются в процессе: `set_plugin`/`set_bundle` перезапускают fiber,
  но не перечитывают JS-модули, поэтому каждый фикс требует полного рестарта приложения.
  Проверено: `project_agent list/run/background/team/auto/cancel`, `team_message`
  (живая доставка + копия на доске), `.dsh/agents/runs.json`, `team_board`, MCP-серверы.
- **Клиентская половина** (RU-UI, Skills Studio, Token Lab, страницы агентов/MCP)
  на rc.3 не проверялась: клиентские API rc.3 могли измениться отдельно.
- **Другие плагины** (MCP-менеджер, integrations, память, guardrails) на rc.3
  проверены точечно (`integration_status`, `sandbox_run`, MCP-серверы, guardrails);
  полный smoke — после рестарта.

## Замечание по репозиторию

Версии `2.23.24–2.23.26` были опубликованы в npm с другой машины и в git не попали.
В этом коммите их исходники перенесены в репозиторий (включая `docs/TEST-2.23.24..26.md`),
после чего сверху наложен фикс rc.3 и поднята версия до `2.23.27`. Публикация в npm —
с ноутбука в понедельник (проверить: `npm run verify:release -- 2.23.27`, `npm test`, `npm pack`).
