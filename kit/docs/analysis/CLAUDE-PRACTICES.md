# Что перенять у Claude/Anthropic для `dsh-desktop-kit` 2.31.0

> Это аналитический отчёт, а не инструкции для агента. Код проекта не менялся.

**Дата среза:** 2026-12-02 · **Объект:** DSH Desktop Kit 2.31.0 (21 плагин, 35 навыков, 14 ролей, 7 пресетов, гейты G0–G13) · **Метод:** 18 официальных источников открыты через `web_fetch` 2026-12-02 (документация Claude Code, Help Center, стандарт Agent Skills, инженерные публикации Anthropic, репозиторий `anthropics/skills`); локально прочитаны `README.md`, `docs/ARCHITECTURE.md`, `docs/AGENT-HARNESS.md`, `plugins/dsh-agent-extensions/lib/scaffold.js`, `plugins/dsh-quality-pipeline/lib/schema.js`, код `dsh-guardrails`.
**Границы:** это аналитика, код проекта не менялся. Документация Claude Code на дату среза описывает релизы 2.1.2xx–2.1.3xx; у части страниц дата обновления не указана — это отмечено в таблицах. Утверждения, которые нельзя сверить с официальным источником, в отчёт не включены; даты, отсутствующие на странице, помечены «дата не указана».

---

## 1. Краткий вывод

1. **Kit уже реализует те же механики, что Anthropic, но с более мягкими контрактами.** Навыки с progressive disclosure, 14 ролей с `tools`/`permission`, guardrails-hooks, plan mode, checkpoints, project memory — это архитектурно то же семейство решений. Разрыв не в наличии функций, а в строгости: у Claude у каждого механизма есть лимит, формат и «детерминированный» слой, у kit часть остаётся промптом.
2. **Главная ценность для переноса — три дисциплины:** (а) описание = контракт активации (навыка, роли), (б) бюджет на всё, что попадает в контекст (описания, ядро навыка, вывод хука, MCP-tools), (в) разделение «модель решает» и «harness гарантирует». Anthropic формулирует это прямо: `CLAUDE.md` и skills — контекст, а не enforcement; правила без исключений живут в hooks, deny-правилах и managed settings ([best practices](https://code.claude.com/docs/en/best-practices.md)).
3. **Навыки:** стандарт Agent Skills ограничивает `description` 1024 символами и советует держать `SKILL.md` < 500 строк/< 5 000 токенов; Claude Code обрезает листинг описаний на 1 536 символах. Kit уже режет ядро до 6 000 токенов (`tools/skill-cost.mjs`), но не линтит description и не требует условия «когда читать reference».
4. **Субагенты — главный технический разрыв.** У Claude frontmatter включает `tools`, `disallowedTools`, `model`, `permissionMode`, `skills`, `mcpServers`, `hooks`, `maxTurns`, `memory`, `effort`, `background`, `isolation: worktree`; плюс лимиты (15 000 токенов на описания, ~20 параллельных, 3 уровня вложенности) и сканирование отчёта на instruction-shaped паттерны. Kit поддерживает только `name`/`description`/`tools`/`model`/`permission`/`output`.
5. **Безопасность:** у Claude `deny → ask → allow` (первое совпадение, deny не перекрывается allow), защищённые пути (`.git`, `.claude`, `.env`, конфиги), critical-path `rm`, workspace trust и 6 режимов. Kit имеет deny/ask и trust для hooks/MCP, но порядок правил и protected paths не оформлены как контракт; режимы проще — и это нормально, копировать auto-classifier не нужно.
6. **Anthropic сама называет anti-pattern:** раздутые skills/CLAUDE.md, «доверь модели» вместо hook/deny, слишком много MCP-tools, `bypassPermissions` вне контейнера, сложность без eval ([building effective agents](https://www.anthropic.com/research/building-effective-agents), [writing tools](https://www.anthropic.com/research/writing-tools-for-agents)). Kit рискует первыми тремя.
7. **Приоритеты:** P0 — контракты и лимиты (описания навыков, `paths:`-правила, порядок deny, бюджет MCP, расширение frontmatter ролей); P1 — eval навыков, Stop-подобный гейт «готово», post-edit hooks, dontAsk-профиль; P2 — rewind разговора и per-agent memory.

---

## 2. Механизм → как работает → источник/дата → польза для kit

| Механизм | Как работает у Anthropic | Источник / дата | Чем полезен kit |
|---|---|---|---|
| Skill = папка + `SKILL.md` | `SKILL.md` (YAML `name`, `description`), опционально `scripts/`, `references/`, `assets/`; три уровня progressive disclosure: метаданные → тело → ресурсы | [spec](https://agentskills.io/specification), стандарт опубликован 2025-12-18; [engineering post](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills), обновлён 2025-12-18 | Kit уже так устроен; стандарт даёт чек-лист полей и структуры |
| Лимиты навыка | `name` ≤ 64 символов, `description` ≤ 1024; тело < 500 строк/< 5 000 токенов; листинг описаний в Claude Code обрезается на 1 536 символах | [spec](https://agentskills.io/specification); [skill best practices](https://agentskills.io/skill-creation/best-practices); [skills.md](https://code.claude.com/docs/en/skills.md) | Линт description и бюджета ядра/refs |
| Инвокация навыка | `disable-model-invocation`, `user-invocable`, `allowed-tools` (грант на ход), `context: fork` + `agent`, `skillOverrides` | [skills.md](https://code.claude.com/docs/en/skills.md), дата не указана | Защита опасных навыков (release/deploy) от автозапуска |
| Жизнь навыка в контексте | Тело грузится одним сообщением и не перечитывается; после компакции возвращаются первые 5 000 токенов каждого навыка, общий бюджет 25 000 | [skills.md](https://code.claude.com/docs/en/skills.md) | Планировать размер ядра и число одновременно активных навыков |
| Субагент | `.claude/agents/*.md`; свой контекст, системный промпт, tools и permissions; описание — триггер делегирования; историю диалога не видит | [sub-agents.md](https://code.claude.com/docs/en/sub-agents.md), дата не указана | Роли kit уже изолированы; усилить описания и ограничения |
| Frontmatter субагента | `tools`, `disallowedTools`, `model`, `permissionMode`, `skills`, `mcpServers`, `hooks`, `maxTurns`, `memory`, `effort`, `background`, `isolation: worktree`, `omitClaudeMd` | [sub-agents.md](https://code.claude.com/docs/en/sub-agents.md) | Расширить схему `.dsh/agents/*.md` |
| Лимиты роя | Предупреждение при > 15 000 токенов на описания; ≥ 20 параллельных по умолчанию; вложенность 3 уровня; скан отчёта на имитацию системных тегов | [sub-agents.md](https://code.claude.com/docs/en/sub-agents.md) | Бюджет описаний и антиинъекционная проверка findings |
| Hooks | 3 уровня конфигурации (event → matcher → handler); exit code 2, JSON-decision (`permissionDecision`), `additionalContext` ≤ 10 000 символов, `onFailure: block`, async/HTTP/MCP-хуки | [hooks.md](https://code.claude.com/docs/en/hooks.md), дата не указана | Паттерн post-edit и Stop-проверок, кэпы вывода |
| Permissions | `deny → ask → allow`, первое совпадение; deny не перекрывается allow; bare tool name убирает инструмент из контекста; защищённые пути; critical-path `rm` | [permissions.md](https://code.claude.com/docs/en/permissions.md) | Порядок и protected paths в `dsh-guardrails` |
| Permission modes | `default`, `acceptEdits`, `plan`, `auto` (classifier), `dontAsk`, `bypassPermissions`; fallback после серии блоков | [permission-modes.md](https://code.claude.com/docs/en/permission-modes.md); [best practices](https://code.claude.com/docs/en/best-practices.md) | Профиль «не спрашивать» для CI и фоновых прогонов |
| Workspace trust | allow-правила и additionalDirectories проекта применяются после trust; hooks/MCP из репозитория — тоже; `.mcp.json` требует approval | [permissions.md](https://code.claude.com/docs/en/permissions.md) | У kit есть `hooks.trusted`/`mcp.trusted` — оформить как контракт и тесты |
| Память | Иерархия managed → user → project → local; `@path`-импорты ≤ 4 переходов; цель < 200 строк; auto memory: `MEMORY.md` 200 строк/25 КБ + тематические файлы по требованию | [memory.md](https://code.claude.com/docs/en/memory.md) | Индекс + темы для досье `project_memory` |
| Path-scoped rules | `.claude/rules/*.md` с `paths:` грузятся при чтении/правке совпавшего файла | [memory.md](https://code.claude.com/docs/en/memory.md) | Реализовать `paths:` в `.dsh/rules` (сейчас не грузится) |
| Plan mode | Режим `plan` блокирует правки до утверждения; исследование делегируется Plan-субагенту | [permission-modes.md](https://code.claude.com/docs/en/permission-modes.md); [sub-agents.md](https://code.claude.com/docs/en/sub-agents.md) | У kit plan mode — промпт-гейт; усилить детерминизмом guardrails |
| Checkpoints | `/rewind`: код, разговор или оба; «summarize from here»; 100 последних чекпоинтов; bash-правки и правки субагентов не откатываются | [checkpointing.md](https://code.claude.com/docs/en/checkpointing.md) | Расширить `dsh-checkpoints` до разговора (P2) |
| MCP | Серверы добавляют имена и инструкции tools в контекст даже без использования; trust, OAuth 2.0, disable без удаления | [mcp.md](https://code.claude.com/docs/en/mcp.md); [best practices](https://code.claude.com/docs/en/best-practices.md) | Бюджет tools и «выключить неиспользуемое» в `dsh-mcp-manager` |
| Agent SDK | Тот же agent loop, hooks, subagents, permissions, sessions, skills, memory, plugins — программно | [SDK overview](https://code.claude.com/docs/en/agent-sdk/overview.md), дата не указана | Архитектурный ориентир для headless-профиля kit |
| Projects | Knowledge base + project instructions; RAG до 10× на платных планах; новая beta — один проект = один разговор с параллельными threads | [support: what are projects](https://support.claude.com/en/articles/9517075-what-are-projects), «Updated yesterday» на 2026-12-02 | Аналог: досье `project_memory` + `PROJECT.md` + rules |

---

## 3. Что внедрить: 15 заимствований по приоритету

### P0 — контракты и лимиты (до следующего минора)

**1. Линт «контракт активации» навыка.** Внедрить: `description` ≤ 1024 символов, первые ~200 символов = «что делает + когда применять», запрет общих формулировок; `whenToUse` не дублирует `description`. Где: `tools/validate-skills.mjs` (уже проверяет совпадение имени и минимумы), `skills/*/SKILL.md`, `skills-router`. Эффект: меньше промахов автоактивации и дешевле листинг. Сложность **S**. Риск: низкий (переписать 35 описаний механически).

**2. Условие загрузки references.** Внедрить: у каждой ссылки на reference — «читай X, если Y»; в `SKILL.md` — таблица «reference → когда грузить → цена»; `/kit tune` показывает цену refs рядом с ядром. Где: `skills/*/references/`, `tools/skill-cost.mjs` (уже считает `referenceTokens`), docs. Эффект: progressive disclosure становится исполняемым, а не лозунгом. Сложность **M**. Риск: низкий.

**3. Path-scoped rules вместо `always`.** Внедрить: `.dsh/rules/*.md` с `paths:` подмешивать при чтении/правке совпавших файлов; сейчас в `docs/AGENT-HARNESS.md` прямо сказано, что path-scoped правила не грузятся. Где: `plugins/dsh-agent-extensions/lib/instructions.js`, `.dsh/rules/`, docs. Эффект: правила по зонам (frontend/API/migrations) не жгут контекст и не противоречат друг другу. Сложность **S**. Риск: низкий-средний (ошибка матчинга = правило молча не применилось — нужен лог в `/kit doctor`).

**4. Порядок `deny → ask → allow` и защищённые пути.** Внедрить: зафиксировать порядок (первое совпадение; deny не перекрывается allow), список protected paths (`.git`, `.dsh`, `.env`, `hooks.json`/`verify.json`/`mcp.json`, credentials) и критические удаления (`rm -rf /`, home, рабочая папка). Где: `plugins/dsh-guardrails/lib/policy.js`, `lib/modes.js`, `docs/`. Эффект: предсказуемость; сейчас deny/ask есть, но приоритет не описан как контракт. Сложность **S**. Риск: низкий (миграция существующих политик с тестами).

**5. Бюджет MCP-tools.** Внедрить: в настройках MCP показывать число tools и их вклад в контекст, кнопку «disable без удаления», предупреждение при > N tools на сервер. Где: `plugins/dsh-mcp-manager` (UI + `lib`), docs. Эффект: Anthropic прямо предупреждает, что подключённые серверы добавляют имена tools в контекст, даже когда не используются; «more tools ≠ better». Сложность **S/M**. Риск: низкий.

**6. Расширить frontmatter субагента.** Внедрить: `disallowed_tools`, `max_turns`, `skills` (preload), `isolation: worktree`, `memory`, `background` — по аналогии с Claude. Где: `plugins/dsh-agent-extensions/lib/{agents,scaffold}.js`, `.dsh/agents/*.md`, `docs/AGENT-HARNESS.md`. Эффект: read-only роли станут «не могут», а не «не должны»; `max_turns` против циклов; тюнинг цены ролей. Сложность **M**. Риск: средний (парсер, раннер и обратная совместимость шаблонов).

### P1 — доказательность и автоматизация

**7. Eval навыков on/off.** Внедрить: `eval/skills/<name>.json` + прогон N реальных промптов с навыком и без; метрики — сработал ли, время, качество по чек-листу. Anthropic рекомендует именно baseline-сравнение и «execute-then-revise». Где: `tools/eval-run.mjs` (уже 10 проверок), `eval/`, `skills-baseline.json`. Эффект: доказательство пользы навыка и чистка мёртвых. Сложность **M**. Риск: средний (стоимость прогонов — нужен бюджет и ручной запуск).

**8. Детерминированный гейт «готово».** Внедрить: `.dsh/verify.json` как набор проверок, запускаемых на попытке завершить ход (аналог `Stop` hook): тесты/линт/аудит; блок с жёстким капом (у Claude после 8 подряд блокировок ход завершается принудительно); ошибка проверки = блок (`onFailure: block`), а не «проскочили». Где: `plugins/dsh-quality-pipeline/lib/autostart.js` (уже steer на `agent/turn-stopping`), `.dsh/verify.json`, `hooks.json`. Эффект: «done» требует evidence, а не формулировки. Сложность **M**. Риск: средний (зацикливание — обязателен кап и kill switch).

**9. Post-edit hooks: формат/линт/типы после правки.** Внедрить: после `fs/write`/`fs/edit` запускать форматтер/линтер по матчеру файлов, вывод показывать только при ошибке. Где: `plugins/dsh-guardrails/lib/hooks.js` (сейчас только pre-execute и intent-хуки), `.dsh/hooks.json`. Эффект: стиль и типы не дрейфуют между итерациями, меньше шума в ревью. Сложность **M**. Риск: средний (скорость; матчер, таймаут, «только изменённые файлы»).

**10. Бюджет описаний роя.** Внедрить: `/kit doctor` считает суммарную цену 14 описаний ролей и предупреждает при превышении порога (у Claude — 15 000 токенов на описания субагентов с предупреждением при старте); рекомендует сокращать. Где: `/kit doctor`, `plugins/dsh-agent-extensions/lib/agents.js`, `scaffold.js`. Эффект: системный промпт не распухает от роя. Сложность **S**. Риск: низкий.

**11. Профиль «не спрашивать» + trust проекта.** Внедрить: режим для CI/фоновых прогонов, где всё, что требует подтверждения, — deny, а не ask (аналог `dontAsk`); и явный контракт: проектные `hooks.json`/`mcp.json` не применяются до `/hooks trust`/`/mcp trust`. Маркеры `hooks.trusted`/`mcp.trusted` уже создаются в `scaffold.js` — нужны тесты и описание. Где: `plugins/dsh-guardrails/lib/modes.js`, `dsh-mcp-manager`, `lib/scaffold.js`. Эффект: безопасный автономный прогон; репозиторий не может «протащить» хук. Сложность **M**. Риск: средний.

**12. Кэпы вывода хуков и политика отказа.** Внедрить: лимит на `additionalContext` (у Claude 10 000 символов; больше — в файл), JSON-схема ответа хука, `onFailure` (block/continue), запрет молчаливого fail-open. Где: `plugins/dsh-guardrails/lib/hooks.js`, docs. Эффект: контекст не взрывается, политика не отключается сама. Сложность **S**. Риск: низкий.

### P2 — после стабилизации P0/P1

**13. Rewind разговора, а не только файлов.** Внедрить: маркеры хода + «откатить код», «откатить разговор», «суммировать отсюда» (аналог `/rewind`); честно документировать ограничения — правки только через shell не откатываются, правки субагентов тоже. Где: `plugins/dsh-checkpoints`, интеграция с `compaction-basic`. Эффект: дешёвый эксперимент и восстановление контекста. Сложность **L**. Риск: высокий (сложно и опасно; только после P0/P1).

**14. Память субагента и индекс вместо простыни.** Внедрить: per-role memory + индекс `MEMORY.md` (200 строк/25 КБ читаются всегда, темы — по требованию) для `project_memory`. Где: `plugins/dsh-project-memory/scan.js`, `index.js`, `dsh-agent-extensions`. Эффект: досье не разрастается в контекст, роли помнят свои уроки. Сложность **M**. Риск: средний (приватность; редактирование уже есть).

**15. Управление вызовом опасных навыков.** Внедрить: поле `invoke: user|model|both` (аналог `disable-model-invocation`) для навыков с побочными эффектами — release, deploy, миграции. Где: `skills/*/SKILL.md`, `dsh-skill-autopilot`, `validate-skills`. Эффект: релиз не запустится «сам», autopilot не предлагает опасное. Сложность **S**. Риск: низкий.

---

## 4. Чего не копировать и почему

- **`bypassPermissions` / `--dangerously-skip-permissions` как «автономный режим по умолчанию».** Anthropic разрешает только в контейнере/VM и предупреждает, что режим не защищает от prompt injection ([permission-modes.md](https://code.claude.com/docs/en/permission-modes.md)). У kit `sandbox_run` — Job Objects без файловой/сетевой изоляции (README), значит копировать нельзя.
- **Auto-classifier (режим `auto`).** Это отдельная модель-проверяющий с собственными правилами и fallback после серии блоков. Без такого слоя «auto» превратится в «разрешить всё»; честная альтернатива — `dontAsk` + allowlist.
- **Все 30+ hook-событий.** Kit нужны единицы: pre-execute, write/edit intent, stop/verify, session start. Копирование всей шины — рост поверхности багов без выгоды.
- **Синтаксис Claude как есть:** `.claude/`, `$ARGUMENTS`, `` !`cmd` ``, exit code 2, `Skill(name)`. Брать идеи, формат — свой (DSH уже имеет `tools/pre-execute`, `fs/*-intent`).
- **Безразмерные `CLAUDE.md`/`AGENTS.md`.** Anthropic сама рекомендует < 200 строк и «только то, чего нет в коде» ([memory.md](https://code.claude.com/docs/en/memory.md), [best practices](https://code.claude.com/docs/en/best-practices.md)). Глобальный `AGENTS.md` kit нельзя превращать в свалку.
- **«Правила в промпте вместо hooks».** Если правило без исключений — это hook или deny-правило; `CLAUDE.md` — руководство, а не enforcement ([best practices](https://code.claude.com/docs/en/best-practices.md)).
- **Много MCP-серверов «на всякий случай» и skills-простыни.** Anthropic: more tools ≠ better; skills добавляют только то, чего модель не знает ([writing tools](https://www.anthropic.com/research/writing-tools-for-agents), [skill best practices](https://agentskills.io/skill-creation/best-practices)).
- **Неограниченный рой и вложенность.** У Claude ~20 параллельных и 3 уровня, и то с предупреждениями; у kit `maxAgents = 4` — это преимущество, а не ограничение, которое надо снять.
- **Agent-teams переписка как замена board.** У kit уже есть board + `team_message`; копировать «чат агентов» не нужно.
- **Копирование текстов/примеров навыков из `anthropics/skills`** без лицензии и адаптации. Брать структуру и приёмы, не контент.
- **«Projects RAG 10×» и artifacts как фичи kit.** Это серверные возможности Claude.ai, локальный пакет их не воспроизводит — заявлять нельзя.

---

## 5. Матрица: Claude-механизм → аналог в kit

| Claude-механизм | В kit | Комментарий |
|---|---|---|
| Skill = папка + `SKILL.md` + refs | **есть** | `skills/*/SKILL.md`, `references/`, 35 навыков |
| Progressive disclosure и бюджет ядра | **есть** | ядро/refs, `tools/skill-cost.mjs`, бюджет 6 000 токенов |
| Лимиты и линт описаний | **частично** | есть проверка имени/папки и минимума длины; нет ≤ 1024 и «когда применять» |
| Управление вызовом навыка | **частично** | autopilot маршрутизирует, но нет `disable-model-invocation`/`allowed-tools` |
| `.claude/agents/*.md` → `.dsh/agents/*.md` | **есть** | 14 ролей, шаблоны в `scaffold.js` |
| Frontmatter роли (tools/model/permission/output) | **есть** | 4 поля + `output: findings` |
| `disallowedTools`/`maxTurns`/`skills`/`isolation`/`memory` | **нет** | главный разрыв; см. заимствование №6 |
| Бюджет описаний роя (15k) | **частично** | описания есть, счётчика и предупреждения нет |
| Параллельность и лимиты роя | **есть** | `maxAgents: 4`, лимит субагентов 8, `team`/`worktrees` |
| Скан отчёта на prompt injection | **частично** | guardrails ищет секреты, но не «инструкции» в findings |
| Lifecycle hooks | **частично** | pre-execute, fs-intent, UI-гейт на `agent/turn-stopping` |
| JSON-decision/exit codes/кэпы вывода хуков | **нет** | свой контракт DSH; нужны кэпы и `onFailure` |
| `deny`/`ask`-правила | **есть** | `dsh-guardrails/lib/policy.js` |
| Порядок `deny → ask → allow`, protected paths | **частично** | порядок не зафиксирован как контракт |
| 6 permission-режимов, auto/classifier | **частично** | режимы DSH (read-only / workspace-write / danger-full-access), classifier не нужен |
| Workspace trust | **частично** | `hooks.trusted`/`mcp.trusted` создаются, но контракт не описан тестами |
| Иерархия CLAUDE.md + `@path`-импорты | **частично** | глобальный AGENTS.md + `.dsh/rules`; импортов и иерархии нет |
| `paths:`-правила | **частично** | поле описано, но не грузится (честно указано в AGENT-HARNESS) |
| Auto memory: индекс + темы | **частично** | досье `project_memory` без жёсткого индекса/лимита |
| Plan mode с блокировкой правок | **частично** | промпт-гейт; жёсткая блокировка — у guardrails |
| Checkpoints/rewind | **частично** | файлы (git-снимки) есть; разговора и summarize нет |
| Background-запуски и worktrees | **есть** | `project_agent background`, `project_worktree` |
| Плагины/маркетплейс | **есть** | `dsh-integrations`, маркетплейс с SHA-256 |
| MCP: OAuth, trust, secrets | **есть** | `dsh-mcp-manager`, OAuth 2.1 + PKCE |
| MCP: бюджет tools и disable | **частично** | trust есть, учёта вклада tools в контекст нет |
| Structured findings (JSON-контракт) | **есть** | `lib/findings.js` |
| Evals harness-функций | **частично** | `tools/eval-run.mjs` (10 проверок); eval навыков нет |
| Projects: knowledge + instructions | **частично** | `project_memory` + `PROJECT.md` + rules |

---

## 6. Источники (открыты 2026-12-02)

1. [Extend Claude with skills](https://code.claude.com/docs/en/skills.md) — Agent Skills в Claude Code: frontmatter, `allowed-tools`, `context: fork`, `disable-model-invocation`, листинг 1 536 символов, компакция 5k/25k. Дата на странице не указана.
2. [Create custom subagents](https://code.claude.com/docs/en/sub-agents.md) — формат `.claude/agents/*.md`, frontmatter, лимиты 15k/20/3, скан отчёта, изоляция контекста. Дата не указана.
3. [Hooks reference](https://code.claude.com/docs/en/hooks.md) — события, matcher/handler, exit code 2, JSON-decision, `onFailure`, кэп 10 000 символов. Дата не указана.
4. [Configure permissions](https://code.claude.com/docs/en/permissions.md) — `deny → ask → allow`, защищённые пути, workspace trust, sandbox. Дата не указана.
5. [Choose a permission mode](https://code.claude.com/docs/en/permission-modes.md) — 6 режимов, classifier, protected paths, critical-path `rm`. Дата не указана.
6. [How Claude remembers your project](https://code.claude.com/docs/en/memory.md) — иерархия CLAUDE.md, импорты ≤ 4, 200 строк, auto memory 200 строк/25 КБ, `paths:`-rules. Дата не указана.
7. [Checkpointing](https://code.claude.com/docs/en/checkpointing.md) — `/rewind`, код/разговор/summarize, 100 чекпоинтов, ограничения. Дата не указана.
8. [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices.md) — «модель решает vs harness гарантирует», Stop hook, 8 блокировок, auto mode fallback, стоимость субагентов. Дата не указана.
9. [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp.md) — scopes, trust/approval, OAuth, отключение серверов. Дата не указана.
10. [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview.md) — тот же loop/hooks/subagents/permissions/sessions/skills/memory/plugins. Дата не указана.
11. [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills) — три уровня progressive disclosure, scripts не попадают в контекст, безопасность skills. Обновление на странице: 2025-12-18.
12. [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) — «наименьший набор высокосигнальных токенов», compaction, структурные заметки, субагенты возвращают 1–2k токенов. Дата на странице не указана.
13. [Writing effective tools for AI agents](https://www.anthropic.com/research/writing-tools-for-agents) — «more tools ≠ better», консолидация, namespacing, токен-эффективность, кэп 25k. Дата не указана.
14. [Building effective AI agents](https://www.anthropic.com/research/building-effective-agents) — простейшее решение, workflows vs agents, сложность только при доказанной пользе. Дата не указана; примечание на странице: часть инструментов изменилась с декабря 2024.
15. [Agent Skills specification](https://agentskills.io/specification) — структура папки, поля frontmatter, лимиты 64/1024/500, `scripts`/`references`/`assets`. Стандарт опубликован 2025-12-18 (по анонсу Anthropic).
16. [Best practices for skill creators](https://agentskills.io/skill-creation/best-practices) — < 500 строк/< 5 000 токенов, «добавляй то, чего агент не знает», условия загрузки refs, validation loops. Дата не указана.
17. [What are projects?](https://support.claude.com/en/articles/9517075-what-are-projects) — project knowledge + instructions, RAG до 10×, новая beta с параллельными threads. На странице «Updated yesterday» (на 2026-12-02).
18. [anthropics/skills](https://github.com/anthropics/skills) — публичный репозиторий Agent Skills (структура, примеры, `package_skill.py`). Проверено 2026-12-02.

**Актуально на:** 2026-12-02. Все 18 URL открыты в этот день; даты публикации/обновления указаны там, где они есть на странице, в остальных случаях стоит «дата не указана». Утверждения без ссылки в отчёте отсутствуют.
