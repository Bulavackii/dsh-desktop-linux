# Agent Harness — новые возможности kit 2.6.0

## Repo Map (`repo_map`)

Локальная структурная карта проекта. Модель сначала смотрит «оглавление»,
потом читает только нужные файлы.

```
repo_map action=map      # топ файлов, символы, импорты
repo_map action=find query="login session auth"
repo_map action=stats
repo_map action=refresh
```

- без сети и LLM, кэш 60 секунд;
- пропускает `node_modules`, `.git`, `dist`, `build`, `vendor`, `pgruntime`, `tmp`, `.dsh`;
- лимит 2500 файлов, карта от 10 до 60 записей.

## Checkpoints (`checkpoint`)

Снимок workspace на git-объектах, без движения HEAD.

```
checkpoint action=create label="before refactor"
checkpoint action=list
checkpoint action=restore id=cp-...
checkpoint action=delete id=cp-...
```

- восстановление **не удаляет** файлы, созданные после снимка;
- перед откатом автоматически создаётся страховочный снимок;
- метаданные: `~/.dsh/checkpoints/<repo-hash>/<id>.json` (0700/0600);
- в снимок попадают все файлы, включая `.env` — это локальный приватный объект.

## Project Rules (`.dsh/rules/*.md`)

Файлы правил проекта автоматически подмешиваются в промпт:

```md
---
always: true
---
Используй pnpm, не npm. Отступы 4/8. Тесты перед коммитом — обязательны.
```

- правила без `paths` или с `always: true` грузятся всегда;
- path-scoped правила (`paths:` без `always`) пока не грузятся автоматически —
  это следующий шаг file-aware загрузчика;
- лимит 2.5 КБ, чтобы не съедать контекст.

## Когда использовать

- новый проект/большой репозиторий → `repo_map`;
- рефакторинг, миграция, массовые правки → `checkpoint` до начала;
- конвенции команды → `.dsh/rules`, а не повторять в каждом промпте.

## Guardrails (`guardrails`)

Реальные hooks DSH, не имитация:

- `tools/pre-execute` — deny/ask для `rm -rf /`, `git push --force`, `git reset --hard`, `DROP DATABASE`, `TRUNCATE`, disk wipe, shell-записи в `.env`/credentials;
- `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent` — отказ на `.git`, `.ssh`, `.env`, `~/.dsh/.credentials.yaml`, `id_rsa*`, `*.pem`, `*.key`;
- `guardrails check` — ограниченный скан секретов (ключи, токены, `.env`), больших файлов, `git diff --check`;
- kill switch: `DSH_GUARDRAILS=off`; политика `~/.dsh/guardrails.json`.

## Plan mode (`plan`)

`.dsh/PLAN.md` со статусами `draft → approved`:

```
plan action=create content="# План..."
plan action=approve confirm=true   # только после явного согласия пользователя
```

Пока план `draft`, плагин вставляет в промпт запрет на правки кода. `confirm: true`
требуется обязательно; это prompt-гейт, жёсткая блокировка — у guardrails.

## Agent loop contract

`dsh-skill-autopilot` вставляет `<quality-contract>` в каждый промпт:
сначала `web_search`/`web_fetch` и 2+ независимых источника, затем 2–3
конкретных референса/варианта; для UI — `browser_qa audit` на 390/768/1440
и исправление overflow/console/markup до слова «готово». Это поведенческий
контур, а не отдельная кнопка.

## Browser QA (`browser_qa`)

Chrome/Edge через CDP, без npm-зависимостей:
```
browser_qa action=audit url="http://localhost:3000" widths=[390,768,1440]
browser_qa action=shot url="..." width=390 height=844
```

`audit` возвращает `horizontalOverflow`, до 25 overflow-элементов (вложенные
`overflow-x:hidden` не считаются), console errors, скриншоты по ширинам и
`markup`-проверку: alt, label у полей, доступные имена ссылок/кнопок, дубли
`id`, порядок заголовков, `lang`/`title`/viewport, положительный `tabindex`.
`shot` сохраняет PNG в `.dsh/browser-qa`. Chrome не остаётся висеть после вызова.

## UI gate

После правок UI-файлов (`html/css/scss/jsx/tsx/vue/svelte/astro/mdx`)
`browser_qa` не даёт закрыть ход без чистого аудита:

- правка запоминает сессию и путь;
- `browser_qa audit` снимает флаг только при `overflow=0`, `console=0`,
  `markup=0`;
- иначе на `agent/turn-stopping` агент получает `steer` с требованием
  исправить и перепроверить;
- после четырёх напоминаний срабатывает предохранитель, чтобы не зациклиться.

Это реальный hook, а не только строка в промпте.

## GitHub review (`github_review`)

Read-only PR/CI через `gh`:

```
github_review action=status
github_review action=pr
github_review action=checks
github_review action=comments
github_review action=diff
```

`comment` — только с `confirm: true`; merge/close/force-push отсутствуют.
Токены не логируются; вывод ограничен по байтам.

## Eval (`tools/eval-run.mjs`)

```
node tools/eval-run.mjs --full
```

10 проверок: skills, repo map, checkpoints, plan, guardrails, smoke, transfer,
browser QA, GitHub review, bridge. Отчёт `eval/latest.json`; baseline
`eval/baseline.json` показывает дельту.

## Research Ledger (`research_ledger`)

Внешние claim(s) хранятся в `.dsh/research/ledger.json`: URL, дата, цитата, проверка ссылки, stale/single-source/contested. Перед финальным ответом вызывай `research_ledger action=summary`; `verify` проверяет доступность ссылок.

## Verifier и findings

Агенты с `output: findings` возвращают JSON-контракт: verdict PASS/FAIL/UNKNOWN, findings с severity/location/evidence/impact/fix, tests и unknowns. В scaffold добавлены `verifier` и `synthesizer`, team `audit` — read-only.

## Следующие шаги

- file-aware rules: `paths:` + реальный список изменяемых файлов;
- inline diff accept/reject UI;
- model/effort routing;
- MCP-рецепты и маркетплейс.

