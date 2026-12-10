# DSH Desktop Kit 3.0: что улучшить по итогам чатов, проектов, Claude и ChatGPT

**Дата:** 2026-12-02 · **Версия анализа:** 2.31.0 · **Статус:** предложение, код не менялся.
**Основа:** 132 транскрипта DSH (29 человеческих сессий), 7 активных проектов, 18 официальных источников Anthropic, 27 источников OpenAI. Детали — в [CHATS.md](CHATS.md), [CLAUDE-PRACTICES.md](CLAUDE-PRACTICES.md), [CHATGPT.md](CHATGPT.md), [PROJECTS.md](PROJECTS.md).

---

## 1. Короткий вывод

1. **Kit уже силён по функциям, но проигрывает по исполнению.** В нём есть quality gates, 18 действий browser QA, 14 ролей, 35 навыков, память, guardrails и релиз. В реальных чатах этого почти не видно: `quality_gate` — 0 вызовов, `a11y`/`interact` — по 2 вызова на 1 634 browser_qa, `checkpoint` — 12 на 2 833 правки.
2. **Самый частый технический дефект — не модель, а контракт ролей.** 107 из 303 ошибок инструментов — «tool не входит в allowlist» у субагентов. Роли обещают `skill`, `pwsh`, `read_image`, `web_fetch`, но не получают их. Это дешёвый P0-фикс, который сразу возвращает доверие к рою.
3. **Главный архитектурный разрыв с Claude — отсутствие детерминированного слоя.** Anthropic разделяет «модель решает» и «harness гарантирует»: hooks, deny-правила, лимиты, `disallowedTools`, `maxTurns`, `isolation: worktree`, path-scoped rules. У kit половина этого — текст в промпте. Нужно переносить не 30 hook-событий, а **5 гарантий**.
4. **Главный разрыв с ChatGPT — отсутствие состояния плана/одобрений и границ проекта.** В Projects инструкции проекта переопределяют глобальные, project-only memory изолирует контекст, Deep Research утверждает план и отдаёт Sources/Activity, approvals — сериализуемое состояние, guardrails — вход/выход/инструмент. Kit нужно дополнить **явным состоянием миссии и политикой последствий**, а не новыми кнопками.
5. **Память стоит дорого.** 27 из 132 сессий — фоновые «кураторы памяти», 771 вызов `project_memory`. Это ~20 % всех сессий и заметная доля токенов. Нужен детерминированный журнал + батч-консолидация вместо отдельного агента на каждый ход.
6. **UI-цикл всё ещё ручной.** 1 035 аудитов, 571 скриншот, 1 397 `read_image` на 29 человеческих сессий. Нужен один `browser_qa report`, обязательный `a11y` + `interact`, батч-правки и diff-сводка, а не новый скриншот после каждой правки.
7. **Следующий релиз не должен добавлять 21-й плагин.** Нужен **2.32 «Adoption & Evidence»**: починить контракты, сделать гейты видимыми, автоматизировать доказательства, снизить стоимость памяти. Затем **2.33 «Project OS»** и только потом **3.0 «Memory Fabric + Mission Hub»**.

---

## 2. Что показали данные

### 2.1. Чаты

- 132 сессии, 131 014 событий, 2026-11-03 — 2026-12-02.
- Только **29 человеческих** сессий (546 сообщений); 44 — `project-agent`, 27 — фоновые кураторы памяти, 9 — редакторы навыков, 19 — пустые/прочие.
- 6 рабочих контекстов: `dsh` (10 человеческих), `ГКБ 31` (8), `sp2dzm.ru` (4), `Nexum-core` (3), `Task`/Service Desk (3), `Мониторинг` (1).
- Топ инструментов: `pwsh` 8 333, `edit` 2 833, `read` 2 172, `browser_qa` 1 634, `read_image` 1 397, `project_memory` 771, `skill` 175, `project_agent` 77, `checkpoint` 12, `quality_gate` 0.
- Ошибки: **107** allowlist, **38** timeout, **36** not found, **35** web fetch failed, **30** old_string not found, **24** user rejected `pwsh`, **13** cross-origin redirect, **9** file changed since read, **15** `ACCOUNT_QUOTA`.
- Повторяющиеся задачи: редизайн/перенос сайтов, Битрикс/Аспро, Laravel/PostgreSQL, DataLens-документация, npm/README/релиз kit, SEO/контент/нормативка, UI-проверки.

### 2.2. Проекты

Полный разбор — [PROJECTS.md](PROJECTS.md). Кратко:

| Архетип | Проект | Что повторяется | Чего не хватает kit |
|---|---|---|---|
| WordPress + кастомная тема | `gauzsp7/СП №7` | 55 страниц, 26 врачей, 284 цены, 68 документов, 2FA, бэкапы, НОК | CMS-доктор, импорт контента, админ-гайд, проверка 2FA/бэкапов |
| Статический премиум-сайт | `sp2dzm.ru/AUREA` | 10 страниц, light/dark, формы, 100–200 %, deploy | UI-батч, screenshot diff, static-deploy recipe |
| Laravel HMVC / Blade | `Nexum-core` | темы, шаблоны, ручной деплой, `view:cache`, UI 390 | Laravel-archetype, deploy/runbook, perf-гейт |
| Laravel + PostgreSQL | `Task/Service Desk` | заявки, миграции, PHPUnit, релизы | DB-safety + release-pipeline в одном сценарии |
| Bitrix + Aspro | `ГКБ 31` | SEO/YMYL, нормативка, контент, агенты | CMS-ops, legal-ru-web, SEO-аудит, админ-гайд |
| DataLens / docs-as-code | `Мониторинг` | Sources/Prepare/Params, preview-стенд, 189 правок Prepare | контракт SQL↔Prepare, diff, docx/PDF-отчёт |
| Сам kit | `dsh` | README/CHANGELOG, npm, роли, тесты | dogfooding, role-контракты, release evidence |

**Дополнительный аудит (важнее таблицы):**

- **Глобальные инструкции устарели:** `~\.dsh\AGENTS.md` требует навыки `php-laravel`, `bitrix-aspro`, `javascript-typescript`, `react`, которых нет; версия Service Desk 1.39.0 при фактической 1.40.0. Маршрутизатор молча упирается в пустоту.
- **Две копии Service Desk:** `Desktop\Task` — код 1.44.0 и tgz 1.41–1.44, git — только baseline; вторая копия — 1.40.0; `.env` перекрывает 1.39.0. Релиз может собраться не из того дерева.
- **Git есть не везде:** у `ГКБ 31`, `Мониторинг`, `sp2dzm.ru`, `gauzsp7`, `Projects` git нет; `checkpoints` требует git. У sp2dzm 26–27.11 опустел docroot, файлового бэкапа не было.
- **Память привязана к cwd, а не к изменённым файлам:** сессия gauzsp7 писала в досье sp2dzm; два чата перезатирали одни файлы.
- **Одноразовые скрипты:** 54 Python-скрипта в `.dsh` ГКБ 31, 4 разных deploy в sp2dzm, ~40 `cdp-*.cjs` в gauzsp7.
- **QA-артефакты:** `sp2dzm.ru\.dsh\audit` — 44 034 файла (~5,3 ГБ); нет ретенции/дедупликации.
- **Live-аудит:** Chrome из песочницы не стартует, `browser_qa` даёт `ERR_BLOCKED_BY_CLIENT`; безбраузерного HTTP-аудита нет.
- **Автоскан досье ложный:** «стек не определён / тесты не найдены» при 31 HTML и QA-скриптах; `scan.json` нельзя считать истиной.
- **`remote_ops` не используется:** ни одного `.dsh\hosts.json`; деплой — Python/FTP/вручную.
- **Task: SQLite в тестах vs PostgreSQL в проде**, baseline 1 error + 1 failure — зелёный тест не равен зелёному релизу.

### 2.3. Claude

Полный отчёт — [CLAUDE-PRACTICES.md](CLAUDE-PRACTICES.md). Что действительно стоит перенять:

| Механизм | Суть | Для kit |
|---|---|---|
| Harness, а не промпт | правила без исключений — hooks/deny, а не `CLAUDE.md` | 5 детерминированных хуков вместо текста |
| Лимиты | 1 024 симв. description навыка, 15k токенов описаний ролей, 15k/20/3 для роя, 10k вывода хука | линтеры и бюджеты в `validate-skills`/`kit doctor` |
| Frontmatter роли | `disallowedTools`, `maxTurns`, `skills`, `isolation`, `memory`, `background` | расширить `.dsh/agents/*.md` и раннер |
| Path-scoped rules | `.claude/rules/*.md` с `paths:` | `.dsh/rules` с матчингом и логом |
| Deny → ask → allow | первое совпадение, protected paths | зафиксировать контракт в guardrails |
| Checkpoints/rewind | код/разговор/суммаризация | P2, после P0 |
| Skill eval | baseline с навыком и без | golden-трассы в `npm test` |

### 2.4. ChatGPT/OpenAI

Полный отчёт — [CHATGPT.md](CHATGPT.md). Что стоит перенять:

| Механизм | Суть | Для kit |
|---|---|---|
| Project instructions / project-only memory | project overrides global; память не выходит за проект | прецедентность и границы миссии |
| Plan before run | Deep Research утверждает план, показывает Sources/Activity | G1: утверждение плана + sources/activity |
| Approval state | per-call/sticky, сериализация, fail-closed | approvals как состояние + evidence |
| Consequence defaults | `x-openai-isConsequential`: write требует confirm | политика по последствиям для MCP/remote |
| Tool guardrails/tripwire | вход/выход/инструмент | tool-level guardrails до/после вызова |
| Tracing/evals | spans, ScriptedModel, assert_complete | `trace.jsonl` + golden-трассы |
| Structured outputs | strict JSON Schema | строгая схема evidence/acceptance |
| MCP schema snapshot | защита от tool poisoning/drift | снимок tools/list при trust |

---

## 3. Что не надо менять

- **Не добавлять новые плагины в 2.32.** 21 плагина достаточно; рост поверхности хуже, чем один хороший контракт.
- **Не копировать `bypassPermissions`/auto-approve.** У kit `sandbox_run` — Job Objects без файловой/сетевой изоляции; автономность без подтверждений недопустима.
- **Не копировать 30+ hook-событий Claude.** Нужны 5–7 событий, остальное — шум.
- **Не делать телеметрию.** Только локальный `kit.audit.jsonl`, выключен по умолчанию/без отправки.
- **Не превращать `AGENTS.md` в свалку.** Цель < 200 строк, остальное — skills/refs.
- **Не заставлять quality gates библиотеки и backend.** Автостарт только для веб-проектов; для остальных — явный `/quality start`.
- **Не строить Memory Fabric до P0.** Сначала adoption и роль-контракты, потом сложная память.

---

## 4. Приоритетный backlog

| # | Приоритет | Доработка | Источник | Эффект | Сложность |
|---|---|---|---|---|---|
| 0 | **P0** | `intake-first-pass`: триаж, извлечение PDF/DOCX/изображений/карт, один блок вопросов, brief freeze, source↔output verify | новое требование 02.12; локальные ошибки понимания | корректный первый проход, меньше переделок | M |
| 1 | **P0** | Починить allowlist всех 14 ролей + контрактный тест каждой роли | локальные 107 ошибок; Claude frontmatter | рой перестаёт падать на первом шаге | S |
| 2 | **P0** | UI-гейт v2: обязательные `audit matrix=full` + `a11y` + `interact`; `report` собирает всё | локальные 1 035 audit / 2 a11y; Claude Stop-hook | закрывает «зелёный аудит при мёртвом меню» | S/M |
| 3 | **P0** | Авто-checkpoint перед батчем правок + **non-git snapshot** + canonical root + file locks + re-read on conflict | локальные 12 checkpoints / 2 833 edit, 30 old_string, 9 file changed; 7/12 проектов без git; sp2dzm docroot | меньше потерь и stale-правок даже без git | M |
| 4 | **P0** | Детерминированный журнал памяти + батч-куратор вместо агента-на-ход + привязка к изменённым файлам | 27 фоновых сессий, 771 project_memory; cwd-ошибка gauzsp7 | −20 % сессий, меньше токенов | M |
| 5 | **P1** | `quality-state` всегда в промпте + `/quality start` + расширенный autoStart | 0 quality_gate; Claude hooks | adoption гейтов | S |
| 6 | **P1** | Approvals как состояние + политика последствий + read-only allowlist | 24 reject; ChatGPT HITL/consequential | меньше трения, журнал решений | M |
| 7 | **P1** | Auto-background > N сек + web-fetch retry/redirect fallback | 38 timeout, 35 fetch failed, 13 redirect | −70 ошибок исполнения | S |
| 8 | **P1** | Валидатор глобальных инструкций/ссылок на навыки/версий + `project_memory scan` v2 | AGENTS: несуществующие `php-laravel`/`bitrix-aspro`; ложный scan | не маршрутизировать в пустоту, не врать в досье | S |
| 9 | **P1** | `verify.json`, baseline parity (SQLite vs PostgreSQL), release evidence | Task: 1 error + 1 failure baseline; 1.44/1.40/1.39 drift | релиз из правильного дерева и среды | M |
| 10 | **P1** | Project OS: `/kit init` deep scan, `AGENTS.md` scaffold, precedence, `paths:` rules | ChatGPT Projects; Claude memory | меньше повторов и конфликтов инструкций | M |
| 11 | **P1** | Линт навыков + skill eval + `invoke: user|model|both` | Claude limits/eval | меньше промахов активации, опасные навыки не автозапускаются | M |
| 12 | **P1** | MCP tool budget + snapshot схемы + consequence policy | Claude MCP budget; OpenAI MCP | меньше контекста и tool poisoning | M |
| 13 | **P2** | `trace.jsonl` + golden-трассы гейтов + strict JSON evidence + retention артефактов | ChatGPT tracing/testing; 44k QA files | регрессии ловятся, диск не разрастается | M |
| 14 | **P2** | Project archetypes: WordPress/Битрикс, Laravel/Blade, Service Desk, static, DataLens + HTTP-only audit | локальные проекты; Chrome blocked | меньше ручных `cd`/поиска, быстрее старт | M/L |
| 15 | **P2** | Mission Hub: гейты, evidence, QA matrix, агенты, память, стоимость в одном экране | локальные чаты; Claude/ChatGPT UI | видимость состояния и adoption | L |
| 16 | **P3** | Memory Fabric: FTS-индекс, provenance/confidence, semantic merge, encrypted transfer | ROADMAP-3.0; ChatGPT memory; Claude memory | память, которая не теряет и не раздувает контекст | L |

---

## 5. Релиз 2.32 «Adoption & Evidence» — спецификация P0

**Статус 2.33.0 (2026-12-02):** реализованы роли (14 шаблонов, `skill`/`read_image`/`web_fetch`/`list_agents`, `disallowed_tools`), UI-гейт v2 (обязательный `interact`), checkpoint без git (файловые snapshots), `/quality start`, approvals runtime (`guardrails action=runtime`), instruction validator (`/instructions`), project health (`project_memory action=health`), writer locks и Project OS dashboard (`/doctor`, `/project health`). Intake-first-pass — спецификация и правила в `AGENTS.md`; отдельный навык/команда ещё не добавлены. Карты и OCR-toolchain **отложены** по решению пользователя. Остальные P1/P2 — backlog.

### 5.0. Intake-first-pass: незнакомые задания без переделок

**Новое требование (02.12.2026):** любое задание, которого не было раньше — фото/PDF/DOCX с картой больницы, «перечерти по образцу», «найди сам и предложи», незнакомый формат — должно проходить единый intake, а не сразу «делаю».

**Сделать:**
- Новый навык `intake-first-pass` (≤1 024 симв. description) и команда `/intake start|extract|questions|freeze|verify|close`.
- Триаж за 60–120 секунд: тип входа, режим (ответ / преобразование / создание / анализ / операция), риск, формат выхода.
- Материализация: `.dsh/tasks/<id>/{input,extract,brief.md,work,out,evidence.md}`, SHA-256, оригинал не меняется.
- Один блок ≤5 вопросов только по blocking/material; у каждого — рекомендуемый default; cosmetic решается сам.
- Brief freeze до сборки (для режимов C/D/E); для A/B — короткий путь.
- 2–3 варианта с рекомендацией; для карты: точный вектор / чистая схема / пациентский стиль.
- Research только по официальным источникам, 2+ источника, дата/ссылка; имена отделений/входов не выдумывать.
- Обязательный self-verify source↔output (overlay, подписи, топология, форматы) до слова «готово».
- No flattery/no fake: запрещены «отличный вопрос», «абсолютно правы», «идеально», «готово» без evidence; неизвестное — `неизвестно/требует проверки`.

**Карта больницы:** извлечь текст/OCR/вектор/изображение; уточнить назначение, этаж/границы, точность, язык, формат; строить SVG по underlay; проверить все помещения/двери/входы/лестницы/легенду/масштаб; экспорт SVG+PDF+PNG (+DOCX как PNG 300 dpi + ссылка на SVG). Если исходник плохой — сказать, что точная копия невозможна, и предложить варианты, а не придумывать.

**Инструменты:** минимальный набор — Tesseract + rus, Poppler, LibreOffice, Python `pymupdf/pdfplumber/pytesseract/python-docx/reportlab`; опционально Pandoc/Inkscape/ImageMagick. Ничего не устанавливать без разрешения; полная цепочка команд и fallback — в [INTAKE-PROTOCOL.md](INTAKE-PROTOCOL.md).

**Критерий:** для незнакомой задачи есть brief до сборки; ≤1 раунд вопросов; source fidelity проверена; 0 выдуманных подписей; повторных переделок по вине неверно понятого задания — < 10 %.

### 5.1. Роли: «не могут», а не «не должны»

**Проблема:** 107 ошибок `subagent ... tool ... не входит в allowlist`. Причина — шаблоны ролей не содержат `skill` (глобальный контракт требует его у всех), `read_image`, `web_fetch`, `list_agents`, `browser_qa` для координатора.

**Сделать:**
- В `plugins/dsh-agent-extensions/lib/scaffold.js` добавить:
  - всем ролям — `skill`;
  - `ui-critic`, `a11y`, `performance`, `reviewer`, `coordinator` — `read_image`;
  - `coordinator` — `list_agents`, `web_fetch`, `glob`, `browser_qa`;
  - `researcher`/`verifier`/`synthesizer` — `web_fetch`, `skill`;
  - `release-ops` — `remote_ops`, `quality_gate`, `github_review`;
  - `cms-ops` — `web_fetch`, `read_image`.
- Добавить поля frontmatter: `disallowed_tools`, `max_turns`, `skills`, `isolation` (`worktree` для writer), `memory`, `background`; раннер читает их с обратной совместимостью.
- Добавить тест: для каждой из 14 ролей запускается типовой сценарий и проверяется, что нет allowlist-ошибок; в `tools/agent-extensions-tests.mjs` — бюджет описаний.
- Показывать в `/kit doctor`: суммарную цену описаний ролей и предупреждение > 15k токенов.

**Критерий:** 0 ошибок allowlist в тестовом рое; все роли проходят smoke.

### 5.2. UI-гейт: доказательство, а не один audit

**Проблема:** 1 035 audit, 571 shot, 2 a11y, 2 interact. UI-гейт принимает audit без интеракций и доступности.

**Сделать:**
- `browser_qa action=report` всегда запускает цепочку: `audit matrix=full` → `a11y` (serious 0) → `interact` по ключевым сценариям → `perf` → `content`/`states`; сохраняет единый `docs/design-qa.md`.
- Quality gate G5/G6 принимает только evidence kinds `browser_qa:audit`, `:a11y`, `:interact` в одном ходе/юните; audit-only — `FAIL`.
- `ui-batch`: собрать замечания, сделать все правки, один `compare` + один `report`; не переснимать каждый шаг.
- `browser_qa compare` — по умолчанию хранить baseline и возвращать короткую diff-сводку (сколько пикселей, где), а не только PNG.

**Критерий:** UI-правка без a11y/interact не закрывает ход; на типовой странице 390/768/1440 — один report вместо 5–10 shot.

### 5.3. Память: дешёвый журнал, дорогая консолидация

**Проблема:** 27 фоновых сессий куратора; каждый ход может spawn-ить LLM-агента; 771 вызов project_memory; шум в сессиях.

**Сделать:**
- Детерминированная запись JOURNAL после каждого хода без LLM: факты из изменённых файлов/команд/ошибок; шаблон + redaction.
- LLM-консолидация — раз в N ходов или по `/memory consolidate`, отдельным действием; не отдельная сессия на каждый ход.
- Индекс `MEMORY.md` (≤200 строк) + тематические файлы; project-only границы: миссия не подмешивает досье других проектов.
- `memory doctor`: stale/дубли/конфликты/размер; `missing` факты.
- Дать `project_memory action=search` по локальному индексу (FTS5/BM25) без внешних зависимостей.

**Критерий:** synthetic memory sessions < 5 %; JOURNAL обновляется на каждом ходу; digest ≤ 2 800 символов; ноль LLM-вызовов на тривиальный ход.

### 5.4. Checkpoint и один писатель

**Проблема:** 2 833 edit против 12 checkpoint; 30 `old_string not found`; 9 `file changed since read`.

**Сделать:**
- `checkpoints` на `fs/write-intent`/`fs/edit-intent`: автоматический снимок перед первым изменением файла в ходе; батч — один checkpoint на ход.
- **Без git:** файловый снимок в `.dsh/backups/<turn>/` + manifest SHA-256 (сейчас `dsh-checkpoints` требует git; 7 из 12 рабочих каталогов git не имеют). Для больших каталогов — allowlist/исключения, лимит размера.
- **Canonical root:** `.dsh/project.json` с корнем и владельцем; если cwd не совпадает с файлами, предупреждать и писать память по файлам, а не по cwd.
- Writer lock на файл/зону; второй агент получает `stale` и обязан re-read. Writer-роли (`builder`, `tester`, `release-ops`) — по умолчанию `isolation: worktree`; merge только чистой ветки.
- В `/kit doctor` — «сколько edit без checkpoint за 7 дней», «git отсутствует», «дубли корней».

**Критерий:** > 90 % батчей с checkpoint (git или файловый); 0 конфликтов при параллельном рое; `old_string`-ошибок меньше в 2 раза; 0 проектов без возможности отката.

### 5.5. Quality visibility

**Проблема:** `quality_gate` 0 вызовов; `/quality` существует, но не виден.

**Сделать:**
- В системный промпт всегда добавлять строку: `quality: not started · /quality start · profile standard`, даже без миссии.
- `/quality start` из команды (сейчас только tool), `/quality status|next|accept`.
- `autoStartMission` расширить: `theme/`, `wp-content/`, `public_html/`, `*.html` в корне, `composer.json` Laravel, `web/`, `site/`; не стартовать для библиотек/бэкенда.
- В composer/шапке — маленький статус: `G4 active · evidence 12` (без нового тяжёлого UI).
- Локальный `kit.adoption.jsonl`: факт вызова `/quality`, гейтов, report; без сети.

**Критерий:** в 80 % новых веб-сессий миссия создана и видна; adoption можно посчитать.

### 5.6. Runtime-устойчивость и честные проверки

- **Auto-background:** команда > 30 с автоматически уходит в job, агент получает `job_output`; в навыке `dev-workflow` — правило. Цель: −38 timeout.
- **Web fetch:** retry с backoff, следование cross-origin redirect с предупреждением, fallback на `browser_qa` для страниц; сохранять источник. Цель: −35 fetch + −13 redirect.
- **HTTP-only live audit:** без Chrome/CDP проверять canonical, meta, JSON-LD, `hreflang`, robots/sitemap, 404/редиректы. Сейчас Chrome из песочницы и `browser_qa` на live могут быть заблокированы (`ERR_BLOCKED_BY_CLIENT`), а `seo-audit.mjs` тоже CDP-only.
- **Artifact retention:** `browser_qa`/QA-скрипты пишут в `.dsh/audit`; добавить `/kit gc` (dry-run, keep last N, dedupe `.bak`/` copy`, отчёт «сколько освободится»). У sp2dzm — 44 034 файла/5,3 ГБ; без auto-delete.
- **Instruction validator:** `/kit doctor` проверяет, что навыки, упомянутые в `AGENTS.md`/README/skills-router, существуют (сейчас `php-laravel`, `bitrix-aspro`, `javascript-typescript`, `react` отсутствуют), версии в памяти не старше факта (Service Desk 1.39 vs 1.40), а `project_memory scan` не пишет «нет тестов» при найденных HTML/JS/stand-тестах.
- **Baseline parity:** `verify.json` должен проверять ту же СУБД/среду, что прод: Task — SQLite в тестах vs PostgreSQL в проде; baseline 1 error + 1 failure. Без этого зелёный тест — фикция.
- **Approvals:** allowlist read-only команд, per-call/sticky решения, журнал в evidence; отказ не теряет контекст. Цель: −24 reject.
- **Cost guard:** при 2+ компактах без закрытых unit — предложить новую сессию/суммаризацию; `/kit tune` показывает стоимость навыков.

---

## 6. Релиз 2.33 «Project OS»

1. **`/kit init` deep scan.** Определить стек, команды, тесты, деплой, опасные зоны; сгенерировать `AGENTS.md` (цели, инварианты, команды, запреты) и `.dsh/rules/*.md`; не перезаписывать ручное.
2. **Precedence инструкций.** `global AGENTS.md → project AGENTS.md → .dsh/rules → mission → skill`; project overrides global; конфликт — warning в `/kit doctor`.
3. **Path-scoped rules.** `paths:` в `.dsh/rules/*.md`; грузить при чтении/правке; лог «какое правило применилось».
4. **Project archetypes.** Рецепты и проверки:
   - WordPress: тема/плагин, контент-мэппинг, 2FA, бэкап, обновления, НОК, admin guide;
   - Bitrix/Aspro: компоненты, шаблоны, SEO/YMYL, legal, кеш;
   - Laravel/Blade: токены, view:cache, миграции, PHPUnit, deploy;
   - static: image optimizer, deploy, redirects, noindex;
   - DataLens: SQL↔Prepare contract, preview stand, snapshot/rollback;
   - Service Desk: DB backup, PHPUnit baseline, release/rollback.
5. **MCP budget + schema snapshot.** Показывать tools/токены; `trusted` фиксирует hash `tools/list`; дрейф — warning; `disable` без удаления.
6. **Skill lint + eval + invocation policy.** `description` ≤ 1024; references с условием; `invoke: user|model|both` для release/deploy/db; eval on/off на 5–10 реальных промптах.
7. **Verify gate / Stop.** `.dsh/verify.json` + попытка завершения хода: тесты/линт/аудит; блок с капом 8, fail-closed; evidence.
8. **Auto-review.** Второй read-only ревьюер в `tools/pre-execute` для рискованных действий: approve/deny по политике, лог; не автономность.
9. **CMS/deploy pipeline.** Вместо 54 `patch_*.py` и 4 deploy-скриптов: один проектный `deploy.json` + `remote_ops`/static/FTP-адаптер, dry-run, diff, бэкап, rollback; `cms-ops` знает WordPress/Bitrix/Aspro.
10. **Project scan v2.** Определять стек/тесты/страницы/команды по HTML/JS/PHP/stand-тестам, а не только `package.json`; никогда не писать «нет тестов» без проверки известных каталогов; хранить `evidence` скана.
11. **HTTP-only audit.** canonical/meta/JSON-LD/robots/sitemap/redirects без Chrome; fallback, когда CDP/`ERR_BLOCKED_BY_CLIENT`.
12. **Artifact retention.** `/kit gc --dry-run` для `.dsh/audit`/скриншотов/`.bak`; отчёт и подтверждение, без автоудаления.

---

## 7. Релиз 3.0 «Memory Fabric + Mission Hub»

- **Memory Fabric** (из [ROADMAP-3.0.md](../ROADMAP-3.0.md), но с приоритетом на детерминизм):
  - Markdown — канон; FTS5/BM25 индекс; provenance/confidence/temporal; dedup/supersede; abstention.
  - semantic block merge + fuzz 1000 сценариев; encrypted transfer; per-project sync.
  - ноль обязательных LLM-токенов на запись/поиск.
- **Mission Hub UI:** один экран: миссия/фаза/гейты, evidence, UI-матрица, агенты/рой, память, стоимость, риски; 1440/768/390, light/dark, AA; без «стекла» и градиентов.
- **Trace/evals:** `trace.jsonl` со spans turn/agent/tool/guardrail; redaction по умолчанию; golden-трассы гейтов/роутера в CI; `ScriptedModel`-подобные фикстуры.
- **Cross-model:** прогон одних и тех же миссий на DeepSeek/Claude/ChatGPT; сравнивать не «нравится», а gates/evidence/стоимость/время.
- **Marketplace:** единый формат bundle, политика Available/Installed, SHA-256/подпись, проверка skills на секреты/инъекции.

---

## 8. Метрики успеха

| Метрика | Сейчас (по чатам) | Цель 2.32 | Цель 3.0 |
|---|---:|---:|---:|
| Allowlist-ошибки субагентов | 107 | 0 | 0 |
| `quality_gate` в веб-сессиях | 0 | ≥ 80 % | ≥ 95 % |
| UI-правки с `a11y`+`interact` | 2 из 1 634 browser_qa | 1 report на UI-батч | автоматически |
| Checkpoint на батч правок | 12 на 2 833 edit | ≥ 90 % | ≥ 98 % |
| Фоновые сессии памяти | 27 из 132 | < 5 % | 0 |
| Timeout / fetch failed | 38 / 35 | −50 % | −80 % |
| Стоимость хода | 15 ACCOUNT_QUOTA | видно в `/kit report` | бюджет на проект |
| Время до первого зелёного G4 | не измеряется | измеряется | p50 < 1 день |
| Вопросов на незнакомую задачу | не измеряется | ≤ 5, 1 раунд | ≤ 3 |
| Переделки из-за неверно понятого задания | не измеряется | < 10 % | < 3 % |
| Source fidelity карты/документа | не измеряется | 100 % проверенных подписей | автоматический overlay |

---

## 9. Что делать первым (2 недели)

1. **День 1–2:** `intake-first-pass` (триаж, questions, brief, verify) + роли + allowlist + тест; это снимает 107 ошибок и неверное понимание задачи.
2. **День 2–3:** UI-гейт v2 и `browser_qa report`; обязательные a11y/interact.
3. **День 3–4:** auto-checkpoint + non-git snapshot + canonical root + locks.
4. **День 4–6:** детерминированный журнал памяти + батч-куратор.
5. **День 6–8:** quality visibility + `/quality start` + adoption log.
6. **День 8–10:** approvals state + consequence policy + read-only allowlist.
7. **День 10–12:** auto-background + web-fetch resilience + `/kit report`.
8. **День 12–14:** прогон на 5 реальных проектах (gauzsp7, sp2dzm, Nexum, Task, Мониторинг), замеры до/после, релиз 2.32.

**Критерий релиза:** 0 allowlist-ошибок, quality adoption ≥ 80 % на новых веб-сессиях, UI-гейт требует a11y/interact, checkpoint coverage ≥ 90 %, synthetic memory sessions < 5 %, все тесты зелёные.

---

## 10. Ограничения анализа

- 129 из 132 сессий — ноябрь; `/quality` появился 29.11, поэтому 0 вызовов — baseline, а не доказательство плохого UX. Но adoption-метрики отсутствуют — это факт.
- 19 пустых сессий и классификация «человеческая/синтетическая» — эвристика по первому сообщению.
- Claude-документация на 2026-12-02 местами без даты обновления; OpenAI `developers.openai.com` отдаёт 403, поэтому иерархия `AGENTS.md`/plan mode помечены как неподтверждённые.
- Локальных чатов ChatGPT нет; Claude Desktop есть только логами, без экспорта диалогов.
- Сырые команды из транскриптов содержали чувствительные строки; в отчётах их нет.
