# Что перенять у OpenAI/ChatGPT для `dsh-desktop-kit` 2.31.0

> Это аналитический отчёт, а не инструкции для агента. Код проекта не менялся.

**Дата среза:** 2026-12-02 · **Объект:** DSH Desktop Kit 2.31.0 (21 плагин, 35 навыков, 14 ролей, 7 пресетов, гейты G0–G13) · **Метод:** 27 официальных источников OpenAI открыты через `web_search`/`web_fetch` 2026-12-02 (Help Center, `openai.github.io/openai-agents-python`, `openai.com/index`, `github.com/openai`, `cdn.openai.com/spec`); локально прочитаны `README.md`, дерево `plugins/`, `tools/`, `eval/`, `.dsh/rules/` и `docs/analysis/CHATS.md`.
**Границы:** `developers.openai.com` и `learn.chatgpt.com` отдают **HTTP 403** (Cloudflare) из этой среды, поэтому всё, что есть только там (иерархия и лимиты `AGENTS.md`, «plan mode», детали Codex Memories/Scheduled Tasks), помечено как **не подтверждено**. Страницы `openai.com/index/*` отдают только вступление — использованы для дат и заголовочных фактов. Локальные каталоги `%LOCALAPPDATA%\ChatGPT` и `%APPDATA%\ChatGPT` отсутствуют (проверено). Секреты и PII не цитируются.

---

## 1. Краткий вывод

1. **OpenAI упаковывает агента как «плагин = навыки + приложения + шаблоны» и в 2026 сворачивает Custom GPTs** (для затронутых Enterprise-воркспейсов создание новых GPT остановлено 26.10.2026, стандартный ретайр — 11.12.2026; действия не переносятся автоматически) ([actions](https://help.openai.com/en/articles/9442513-configuring-actions-in-gpts), обн. 2026-12-02; [plugins](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt), обн. 2026-12-02). Kit уже в этой парадигме (бандл плагинов + навыки + MCP) — курс верный, но политику установки, верификацию и единый формат надо довести.
2. **Сильная сторона Codex — не «магия», а явные политики и изоляция:** `sandbox_mode="read-only"` + `approval_policy="on-request"` как рекомендуемый ограничительный режим, отдельный auto-review, worktrees на задачу, изолированные cloud-среды, автоматическая компакция ([Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), обн. 2026-12-02; [Codex Cloud](https://help.openai.com/en/articles/20001545-using-codex-cloud), обн. 2026-12-02). Kit ближе всех к этому (guardrails, checkpoints, worktrees), но политики не оформлены как состояние миссии.
3. **Главный дефицит kit — утверждение плана и границы памяти.** В Projects проектные инструкции переопределяют глобальные, а project-only memory не пускает контекст за пределы проекта ([Projects](https://help.openai.com/en/articles/10169521-projects-in-chatgpt), обн. 2026-12-02; [Memory](https://help.openai.com/en/articles/8590148-memory-in-chatgpt), обн. 2026-12-02). Deep Research утверждает план до старта и отдаёт отчёт с «Sources used» и «Activity history» ([deep research](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt), обн. 2026-12-02). У kit есть `research_ledger` и досье, но обязательного «план утверждён» и границ миссии нет.
4. **Guardrails OpenAI трёхуровневые** (вход/выход/инструмент с tripwire), а human-in-the-loop — это сериализуемое состояние с per-call и sticky-решениями, а не «кнопка ок» ([guardrails](https://openai.github.io/openai-agents-python/guardrails/), проверено 2026-12-02; [HITL](https://openai.github.io/openai-agents-python/human_in_the_loop/), 2026-12-02). В kit guardrails — hooks на команды и запись; перенимать стоит модель approvals и tool-guardrails, а не только deny-листы.
5. **Наблюдаемость строится на span-трассах**, а тестирование агентов — детерминированное, без модели: `ScriptedModel`, `assert_complete()`, детект дрейфа workflow ([tracing](https://openai.github.io/openai-agents-python/tracing/), 2026-12-02; [testing](https://openai.github.io/openai-agents-python/testing/), 2026-12-02). Kit пишет `evidence.jsonl`/`route.jsonl`, но span-модели прогона и redaction по умолчанию нет.
6. **Анти-паттерны видны по эволюции продукта:** удалён `approval_policy="untrusted"` (Codex CLI ≥ 0.149.0) ([Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)), Custom GPTs ретирируются ([actions](https://help.openai.com/en/articles/9442513-configuring-actions-in-gpts)), видимость инструментов управляется политикой (`is_enabled`, `tool_filter`) и «специализированные агенты лучше универсального» ([orchestration](https://openai.github.io/openai-agents-python/multi_agent/), 2026-12-02). Kit рискует перегрузом инструментов и инструкций.
7. **Порядок работ для 2.31.x:** сначала дешёвые контракты (**S**) — прецедентность инструкций, утверждение исследовательского плана, дефолт подтверждений по последствиям, границы памяти; затем (**M**) — auto-review, approvals-state, трассы, evals. По локальным данным `docs/analysis/CHATS.md` `quality_gate` в реальных сессиях не вызывался ни разу, поэтому новые гейты должны снижать трение, а не добавлять шагов.

---

## 2. Механизм → как работает → источник/дата → польза для kit

| Механизм | Как работает у OpenAI/ChatGPT | Источник / дата | Чем полезен kit |
|---|---|---|---|
| `AGENTS.md` | `/init` в Codex создаёт скелет `AGENTS.md` для текущего проекта; Codex использует проектные инструкции. Детальный гайд (иерархия, прецедентность, лимит байт) — [developers.openai.com/codex/guides/agents-md](https://developers.openai.com/codex/guides/agents-md); страница **403 при проверке**, детали не подтверждены | [Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), обн. 2026-12-02; [openai/codex docs stub](https://github.com/openai/codex/blob/main/docs/agents_md.md), 2026-12-02; [п. 27, не подтверждено] | Проектный файл-инструкция вместо повторения в каждом промпте; в kit — скаффолд из досье и `/kit doctor` |
| Иерархия инструкций | Developer-инструкции выше пользовательского ввода; цепочка командования Model Spec ниже — платформа, разработчик, пользователь, инструмент | [context](https://openai.github.io/openai-agents-python/context/), 2026-12-02; [Model Spec](https://openai.com/index/introducing-the-model-spec/), 2024-05-08 (историческая версия) | Явная прецедентность «глобальные → проект → миссия → навык»; защита от prompt injection в веб-тексте |
| Sandbox + approvals | Рекомендуемый ограничительный режим: `sandbox_mode="read-only"` и `approval_policy="on-request"`; политика `untrusted` удалена с CLI 0.149.0; уровень доверия проекта `trust_level="untrusted"` остаётся | [Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), обн. 2026-12-02 | Фазы миссии: research/plan — read-only, запись — только build/verify |
| Auto-review | Отдельный ревьюер проверяет действия, которые иначе ждали бы человека; при одобрении Codex продолжает, при отказе — ищет безопасный путь или спрашивает. Включается «Approve for me» в desktop | [Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), обн. 2026-12-02 | Второй read-only ревьюер в `tools/pre-execute`: меньше ложных stop-ов без автономии |
| Worktrees | Отдельный Git worktree на задачу в обновлённом CLI | [Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), обн. 2026-12-02 | У kit `project_worktree` уже есть; сделать дефолтом для writer-ролей и явно указать в миссии |
| Компакция контекста | Codex автоматически сжимает контекст; частые «Context automatically compacted» без прогресса — повод остановиться и начать новый чат с кратким резюме | [Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), обн. 2026-12-02 | Детектор «2+ компакта без закрытых unit» → рекомендация `/compact` или новая сессия |
| Codex Cloud | OpenAI-среды: задача стартует в изолированном workspace, VM-состояние восстанавливается до 7 дней, задачу можно продолжать с другого устройства, пока компьютер спит | [Codex Cloud](https://help.openai.com/en/articles/20001545-using-codex-cloud), обн. 2026-12-02 | Аналог — фоновые агенты и worktrees; облачные среды не копировать (kit локальный) |
| Code Review | PR, дифф, findings, комментарии, тесты и checks, неразрешённые конфликты; GitLab MR — preview; можно попросить Codex объяснить изменение или подготовить фикс | [Review PRs](https://help.openai.com/en/articles/20001552-review-pull-requests-with-codex), обн. 2026-12-02 | `github_review` уже читает PR/checks/дифф; добавить формат findings и состояние «незакрытые замечания» |
| ChatGPT Projects | Чаты, файлы и инструкции вместе; проектные инструкции переопределяют глобальные custom instructions; лимиты файлов 5/25/40 по плану (до 10 за раз); shared projects | [Projects](https://help.openai.com/en/articles/10169521-projects-in-chatgpt), обн. 2026-12-02 | Досье `project_memory` — аналог; добавить «файлы проекта» как first-class и правило override |
| Project-only memory | Память ограничена проектом: сохранённые memories не используются, чаты не выходят за пределы проекта; shared projects всегда project-only | [Projects](https://help.openai.com/en/articles/10169521-projects-in-chatgpt), обн. 2026-12-02 | Правило изоляции досье и запрет подмешивать чужие проекты в контекст миссии |
| Saved memories / history / Sources | Явные saved memories хранятся отдельно от истории чатов; под ответом могут показываться «Sources»; удаление и propagation занимают время (логи до 30 дней); improved memory — сводка, а не список | [Memory](https://help.openai.com/en/articles/8590148-memory-in-chatgpt), обн. 2026-12-02 | Разделить в `project_memory` «факты» (explicit) и «журнал» (history), показывать источник в дайджесте |
| Deep Research | Сначала предлагается план исследования — его можно изменить до старта; прогресс виден, можно прервать; отчёт с citations, «Sources used», activity history, экспорт MD/Word/PDF; app read-actions only | [Deep research](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt), обн. 2026-12-02 | G1: «план утверждён» + отчёт с источниками и историей вместо «нашли ссылки» |
| Canvas | Отдельный артефакт для письма/кода вместо потока чата (запуск 2024) | [Canvas](https://openai.com/index/introducing-canvas/), 2024-10-03 | Идея «артефакт, а не чат»: `docs/design-qa.md` и отчёты уже так работают; интерактив не копировать |
| GPT actions | Действия описываются OpenAPI (JSON/YAML): сервер, эндпоинты, параметры, operationId; auth — none / API key (Basic, Bearer, custom header) / OAuth (client id+secret, auth/token URL, scope); `x-openai-isConsequential` задаёт подтверждение (GET по умолчанию false, остальные true) | [Actions](https://help.openai.com/en/articles/9442513-configuring-actions-in-gpts), обн. 2026-12-02 | Дефолт подтверждений по последствиям для MCP/remote-инструментов, а не «всё подряд» |
| Plugins | Плагин = skills + connected apps + app templates + extensions; ZIP-загрузка, маркетплейс из GitHub с ежедневной синхронизацией, бейдж OpenAI Verified, «Desktop only», политика Available/Installed по ролям | [Plugins](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt), обн. 2026-12-02 | Единый формат бандла kit, политика установки, верификация для собственного маркетплейса |
| Skills | Навык = инструкции + примеры + код; skill-creator; загрузка сканируется, возможны статусы Needs Review/Blocked; в админке видно invocations за 30 дней; share/publish | [Skills](https://help.openai.com/en/articles/20001066-skills-in-chatgpt), обн. 2026-12-02 | Сканер загружаемых навыков и статусы в Skills Studio; у kit есть статистика, но нет блокировок |
| MCP | Только удалённые серверы (HTTPS или Secure MCP Tunnel с `tunnel_id`); настройка auth; OAuth нужен refresh (`offline_access`, `.well-known`); «dynamic tools» vs снимок списка инструментов; write-действия требуют подтверждения; предупреждение о prompt injection | [Custom MCP](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), обн. 2026-12-02 | Хэш схемы `tools/list` при trust + предупреждение о дрейфе; approve по последствиям |
| Agents SDK primitives | Агент = LLM + инструкции + инструменты; handoffs / agents-as-tools; guardrails; sessions; tracing; HITL; sandbox agents | [SDK intro](https://openai.github.io/openai-agents-python/), 2026-12-02; [README](https://github.com/openai/openai-agents-python), 2026-12-02 | Модель ролей kit уже такая; добавить сериализуемое состояние прогона и трассы |
| Оркестрация | Два способа: LLM решает (handoffs) или код (workflow); manager-паттерн «agents as tools» держит финальный ответ у одного агента; совет — специализированные агенты вместо одного универсального | [Orchestration](https://openai.github.io/openai-agents-python/multi_agent/), 2026-12-02 | Разделение ролей и пресетов; авто-рой только read-only (в kit уже так) |
| Guardrails | Input/output/tool guardrails; параллельный (default) или блокирующий режим; tripwire немедленно останавливает; tool guardrails живут на `FunctionTool` (до и после вызова) | [Guardrails](https://openai.github.io/openai-agents-python/guardrails/), 2026-12-02 | Добавить tool-уровневые проверки (до/после вызова), а не только hooks на команды |
| Human-in-the-loop | `needs_approval` (true или функция), interruptions, `RunState.approve/reject`, sticky-решения, отказ fail-closed при кривых аргументах; состояние можно сериализовать и продолжить | [HITL](https://openai.github.io/openai-agents-python/human_in_the_loop/), 2026-12-02 | Approvals как состояние (с журналом в evidence), а не как разовый диалог |
| Sessions | Persistent memory layer для истории разговора; варианты хранения (SQLAlchemy/SQLite/Redis/Dapr) | [SDK intro](https://openai.github.io/openai-agents-python/), 2026-12-02 | У DSH сессии уже есть; учитывать при экспорте/переносе (profile transfer) |
| Tracing | Трасса = workflow, spans на turn/agent/generation/function/guardrail/handoff; `trace_include_sensitive_data` по умолчанию **true**; можно заменить процессоры и редактировать данные до экспорта | [Tracing](https://openai.github.io/openai-agents-python/tracing/), 2026-12-02 | `trace.jsonl` прогона + redaction **по умолчанию off** (наоборот от OpenAI) |
| Testing / evals | Детерминированные тесты без модели: `ScriptedModel`, `function_call`, `assert_complete()`, инъекция ошибок, детект дрейфа workflow; трассировка отключается в тестах | [Testing](https://openai.github.io/openai-agents-python/testing/), 2026-12-02 | Golden-трассы для `quality_gate` и роутера в `tools/*-tests.mjs` и `eval/` |
| Structured outputs | В function calling `strict: true` гарантирует аргументы по JSON Schema (поддерживаемое подмножество); JSON mode гарантирует только валидный JSON и требует упоминания `json` во входе | [Function calling](https://help.openai.com/en/articles/8555517-function-calling-in-the-openai-api), обн. 2026-12-02; [Structured Outputs](https://openai.com/index/introducing-structured-outputs-in-the-api/), 2024-08-06 | Строгая JSON-схема для `evidence`/`acceptance`, отказ при несоответствии |
| Prompt engineering | Инструкции в начале, разделители, конкретика, few-shot, «говори что делать, а не что не делать», temperature 0 для фактов | [Prompt best practices](https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api), обн. 2026-12-02 | Линтер формулировок навыков и отчётов (без «магии» и размытых прилагательных) |
| Managed harness / Agents API | OpenAI отдаёт Codex-harness как управляемый API для облачных агентов с видимостью ядра | [Agents API](https://openai.com/index/introducing-the-agents-api/), 2026-09-10 | Не копировать (kit локальный, без телеметрии), но полезно как эталон контракта «harness как продукт» |

---

## 3. Что внедрить: 15 заимствований по приоритету

P0 не выделяю: ни одно заимствование не блокирует выпуск 2.31.x. P1 — до следующего минора, P2 — после стабилизации P1.

| № | Приоритет | Заимствование | Эффект | Сложность | Риск | Точка внедрения |
|---|---|---|---|---|---|---|
| 1 | P1 | `AGENTS.md`-скаффолд из досье: `/kit init` генерирует проектный файл (цели, инварианты, команды, запреты) и фиксирует его в G0/G2 | Меньше повторов контекста, стабильнее роли | S | Устаревание файла → regenerate + diff | `plugins/dsh-project-memory/scan.js`, `plugins/dsh-agent-extensions/lib/scaffold.js`, `quality_gate action=brief` |
| 2 | P1 | Явная прецедентность инструкций (global → project → mission → skill) с правилом «project overrides global», как в Projects | Предсказуемые конфликты, проще ревью | S | Ломает привычки → миграция и подсказка в `/kit doctor` | `plugins/dsh-agent-extensions/lib/instructions.js`, `.dsh/rules/`, `docs/AGENT-HARNESS.md` |
| 3 | P1 | Auto-review как второй read-only ревьюер в `tools/pre-execute`: approve/deny по политике, deny → ask | Меньше ложных блокировок без автономии, журнал решений | M | Латентность/стоимость; риск «согласия со всем» → лимит и deny-list | `plugins/dsh-guardrails/lib/hooks.js`, роль `reviewer` (`dsh-agent-extensions`) |
| 4 | P1 | Approvals как состояние: per-call approve/reject + sticky по инструменту, сериализация и продолжение (аналог interruptions/`RunState`) | Отказ/повтор без потери контекста, evidence по каждому решению | M | Аргументы в логах → redaction; sticky может «протечь» на другой инструмент | `plugins/dsh-guardrails/lib/{policy,modes}.js`, `dsh-quality-pipeline` evidence |
| 5 | P1 | Гейт «план исследования утверждён» + «Sources used» и «Activity history» в отчёте | G1 нельзя закрыть без утверждения и ссылок | S | Бюрократия на `fast`-профиле → только `standard`/`turnkey` | `quality_gate` G1, `plugins/dsh-research-ledger/lib/ledger.js`, `docs/research-*.md` |
| 6 | P1 | Project-only memory на уровне миссии: запрет подмешивать глобальные memories и досье других проектов | 0 смешения проектов | S | Потеря полезного контекста → явный allowlist | `plugins/dsh-project-memory`, `quality_gate action=decision` |
| 7 | P1 | Дефолт подтверждений по последствиям: write/remote → confirm, read → auto (аналог `x-openai-isConsequential`) | 0 write-действий без подтверждения, меньше шума на чтении | S | Мисклассификация → ручной override в описании инструмента | `plugins/dsh-mcp-manager`, `plugins/dsh-remote-ops` |
| 8 | P1 | Снимок схемы MCP-инструментов при trust + предупреждение о дрейфе | Tool poisoning/drift ловится до вызова | M | Ломает легитимные апдейты → режим warn | `plugins/dsh-mcp-manager/lib/{manager,client,config}.js`, `tools/mcp-manager-tests.mjs` |
| 9 | P1 | Видимость инструментов по фазе и бюджет инструментов на ход (аналог `is_enabled`/`tool_filter`) | Меньше «перегруза инструментов» и токенов | M | Агент не видит нужное → лог «почему скрыто» | `plugins/dsh-skill-autopilot/index.js`, `plugins/dsh-token-lab` |
| 10 | P2 | Сканер загружаемых навыков + статусы Needs Review/Blocked (аналог сканирования skills) | Меньше риска навыка с секретом или инъекцией | M | Ложные блокировки → ручной обзор | `plugins/dsh-skill-autopilot`, Skills Studio |
| 11 | P2 | Строгая JSON-схема `evidence`/`acceptance` (по образцу `strict: true`) | Evidence нельзя «написать словами» | S | Старые миссии → миграция схемы | `plugins/dsh-quality-pipeline/lib/schema.js`, `machine.js` |
| 12 | P2 | JSONL-трасса прогона: spans turn/agent/tool/guardrail, redaction по умолчанию | Разбор инцидентов без чтения транскрипта | M | Объём и секреты → лимит и маскирование | `plugins/dsh-quality-pipeline` + `dsh-agent-extensions/lib/transcripts.js` |
| 13 | P2 | Детерминированные evals гейтов и роутера: golden-трассы + `assert` | Регрессии G0–G13 ловятся в `npm test` | M | Хрупкие ассерты → версия фикстур | `tools/{eval-run,research-eval,citation-eval}.mjs`, `eval/baseline.json` |
| 14 | P2 | Compaction-guard: 2+ компакта без закрытых unit → стоп и резюме | Не «крутится» на сжатом контексте | M | Лишние прерывания → настройка порога | `plugins/dsh-token-lab`, `dsh-quality-pipeline/lib/autostart.js` |
| 15 | P2 | Единый формат упаковки + политика Available/Installed + «verified» для маркетплейса | Меньше путаницы при установке, доверие к каталогу | M | Ломает текущий контракт маркетплейса → новая версия схемы | `plugin_manager`/`plugin_market`, `dsh-integrations`, `docs/REMOTE-MARKETPLACE.md` |

---

## 4. Чего не копировать и почему

- **«Always allow» и автономность без подтверждения для записи.** OpenAI отделяет последствия флагом `x-openai-isConsequential`: `true` убирает «Always allow» и требует подтверждение каждый раз ([actions](https://help.openai.com/en/articles/9442513-configuring-actions-in-gpts)); auto-review не отменяет approvals ([Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)).
- **Обещание «агент сам всё сделает».** OpenAI прямо пишет, что Codex может ошибаться и не гарантирует выполнение задачи ([Codex plan FAQ](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)); kit не должен продавать магическую автономность.
- **Раздутые инструкции и «всё в одном промпте».** Официальные рекомендации обратные: конкретика, разделители, few-shot, «что делать» вместо «что не делать» ([prompt best practices](https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api)); у kit бюджет 6 000 токенов — это преимущество, а не ограничение.
- **Устаревшие конфиги «на всякий случай».** `approval_policy="untrusted"` удалён, Codex может не запуститься при его наличии ([Codex plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)); в kit нельзя тащить deprecated-режимы без тестов.
- **Custom GPTs как формат и GPT-store как каталог.** Создание новых GPT остановлено 26.10.2026, стандартный ретайр 11.12.2026, действия не переносятся автоматически ([actions](https://help.openai.com/en/articles/9442513-configuring-actions-in-gpts)); kit не должен строить аналог.
- **Телеметрия и облачные managed-среды по умолчанию.** У OpenAI tracing включён по умолчанию ([tracing](https://openai.github.io/openai-agents-python/tracing/)), Codex Cloud — управляемые среды ([Codex Cloud](https://help.openai.com/en/articles/20001545-using-codex-cloud)); kit заявлен локальным и без телеметрии — это надо сохранить.
- **Слепое доверие MCP-серверам.** OpenAI предупреждает о prompt injection и требует ветировать серверы ([custom MCP](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)); у kit trust только вручную — сохранить и добавить снимок схемы.
- **Копирование UI/лимитов ChatGPT** (5/25/40 файлов, shared projects, branch chats, «Desktop only» как бренд) — это продуктовые ограничения ChatGPT, а не контракт для DSH.
- **Захардкоженные модели и названия** (например, модели Codex из FAQ) — это продуктовые факты на дату, а не API-контракт; kit не должен на них опираться.
- **«Plan mode» как ярлык.** Официального подтверждения отдельного plan mode в проверенных текстах нет (документация Codex на `developers.openai.com` отдаёт 403) — см. §7; кнопку без поведения не добавлять.

---

## 5. Матрица: механизм ChatGPT/OpenAI → аналог в kit

| Механизм OpenAI/ChatGPT | В kit | Комментарий |
|---|---|---|
| `AGENTS.md` + проектные инструкции | **частично** | DSH `agent-instructions` читает глобальный и проектный `AGENTS.md`; скаффолда, прецедентности и лимитов нет |
| Иерархия инструкций / chain of command | **частично** | явной политики «global → project → mission → skill» и защиты от инъекций в тексте нет |
| Sandbox-режимы и approval-политики | **частично** | DSH `sandbox_run` (Job Objects) и approvals есть; политика миссии read-only/on-request не описана |
| Auto-review вторым ревьюером | **нет** | в guardrails только deny/ask-правила и hooks |
| Approvals с сохранением состояния | **частично** | карточки approvals DSH есть; sticky-решений, сериализации и журнала решений нет |
| Планирование до правок (read-only) | **частично** | `plan`-инструмент и `dsh-plan-mode` есть; жёсткой блокировки записи и утверждения плана нет |
| Worktrees на задачу | **есть** | `project_worktree`; не по умолчанию — включается явно (`team` + `worktrees=true`) |
| Code review (PR/findings/checks) | **частично** | `github_review` читает PR, checks, comments, diff; машины findings/незакрытых замечаний нет |
| Фоновые/долгие задачи | **частично** | `project_agent background`, фоновые jobs; расписаний и облачных сред нет |
| Компакция контекста | **частично** | DSH `compaction-basic`, `context-economy`; детектора «компакт без прогресса» нет |
| Projects (файлы + инструкции) | **частично** | досье `project_memory` + `.dsh/rules`; «файлы проекта» как first-class и override-правило отсутствуют |
| Project-only memory и границы | **частично** | изоляция `~/.dsh/projects-memory/` есть; режима и проверки границ в миссии нет |
| Saved memories vs history + Sources | **частично** | JOURNAL авто-ведётся; разделения «факт/история» и показа источника в дайджесте нет |
| Deep Research: план, citations, activity | **частично** | `research_ledger` (claims, verify, stale) есть; утверждения плана и activity history нет |
| Canvas / артефакты | **частично** | отчёты `docs/design-qa.md`, `docs/MEASURED.md`; интерактивного артефакта нет и не нужен |
| Code interpreter | **частично** | `pwsh`, `sandbox_run`, скрипты; встроенного python-интерпретатора нет |
| GPT actions (OpenAPI + auth) | **нет** | прямого аналога нет; частично закрывается MCP-инструментами |
| Apps SDK / MCP connectors | **частично** | `dsh-mcp-manager`: tools/resources/prompts, OAuth 2.1+PKCE, sampling, elicitation, trust; снимка схемы и политики последствий нет |
| Skills (инструкции + примеры + код) | **есть** | 35 навыков, Skills Studio, статистика использования, бюджет 6 000 токенов |
| skill-creator / сканирование навыков | **нет** | создание навыков вручную; сканера и статусов Needs Review/Blocked нет |
| Плагины/упаковка + политика установки | **частично** | бандл и `plugin_manager`/`plugin_market` с SHA-256; нет ролей Available/Installed и «verified» |
| Агенты, handoffs, роли | **есть** | 14 ролей, 7 пресетов, `project_agent`/`team`/`auto`, board |
| Guardrails (input/output/tool) + tripwire | **частично** | hooks `tools/pre-execute`, `fs/*-intent`; guardrails уровня инструмента и tripwire-механики нет |
| Sessions | **есть** | сессии DSH, `dsh-session-move`, transcripts `0600` |
| Tracing / spans | **частично** | `evidence.jsonl`, `route.jsonl`, transcripts; span-модели и redaction-дефолта нет |
| Testing / evals | **частично** | `tools/*-tests.mjs`, `eval/baseline.json`, research/citation eval; golden-трасс гейтов нет |
| Structured outputs (strict) | **частично** | JSON-артефакты и схемы есть; strict-валидации evidence нет |
| Prompt engineering (конкретика, few-shot) | **частично** | дисциплина в навыках есть; линтера формулировок нет |
| Custom GPTs / GPT-store | **нет и не нужно** | формат ретирируется, аналог строить не стоит |
| Scheduled tasks | **нет** | фоновые запуски есть, расписаний нет |

---

## 6. Источники (открыты 2026-12-02)

1. [Projects in ChatGPT](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) — инструкции проекта переопределяют глобальные, project-only memory, лимиты файлов и shared projects. Обновлено 2026-12-02 (метка «16 hours ago»).
2. [Memory in ChatGPT](https://help.openai.com/en/articles/8590148-memory-in-chatgpt) — saved memories vs reference chat history, «Sources», удаление и propagation до 30 дней, improved memory. Обновлено 2026-12-02.
3. [Using Codex with your ChatGPT plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) — auto-review, worktrees, CLI/IDE/desktop/cloud, `/init` и `AGENTS.md`, компакция, `sandbox_mode`/`approval_policy`, удаление `untrusted`. Обновлено 2026-12-02.
4. [Deep research in ChatGPT](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt) — план до старта, прерывание, citations, «Sources used», activity history, экспорт MD/Word/PDF, read-only app actions. Обновлено 2026-12-02.
5. [Configuring actions in GPTs](https://help.openai.com/en/articles/9442513-configuring-actions-in-gpts) — OpenAPI-схема, auth (none/API key/OAuth), `x-openai-isConsequential`, ретайр Custom GPTs (создание остановлено 26.10.2026, ретайр 11.12.2026). Обновлено 2026-12-02.
6. [Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) — плагин = skills + apps + templates + extensions, ZIP, marketplace из GitHub, OpenAI Verified, Desktop only, политика Available/Installed, права воркспейса. Обновлено 2026-12-02.
7. [Skills in ChatGPT](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) — навык = инструкции + примеры + код, skill-creator, сканирование загрузок (Needs Review/Blocked), invocations 30d, share/publish. Обновлено 2026-12-02.
8. [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) — remote MCP, Secure MCP Tunnel, OAuth refresh (`offline_access`, `.well-known`), snapshot vs dynamic tools, подтверждение write-действий, риск prompt injection. Обновлено 2026-12-02.
9. [Best practices for prompt engineering with the OpenAI API](https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api) — 9 правил формулировок, temperature 0 для фактов. Обновлено 2026-12-02.
10. [Function Calling in the OpenAI API](https://help.openai.com/en/articles/8555517-function-calling-in-the-openai-api) — `strict: true` и Structured Outputs, JSON mode и его ограничения. Обновлено 2026-12-02.
11. [Using Codex Cloud](https://help.openai.com/en/articles/20001545-using-codex-cloud) — изолированный workspace на задачу, VM-состояние до 7 дней, продолжение с другого устройства, GitHub-доступ. Обновлено 2026-12-02.
12. [Review pull requests with Codex](https://help.openai.com/en/articles/20001552-review-pull-requests-with-codex) — PR, findings, comments, checks, конфликты, GitLab preview, локальное ревью. Обновлено 2026-12-02.
13. [OpenAI Agents SDK — intro](https://openai.github.io/openai-agents-python/) — агенты, handoffs/agents-as-tools, guardrails, sessions, tracing, sandbox agents. Дата на странице не указана; проверено 2026-12-02.
14. [Agent orchestration](https://openai.github.io/openai-agents-python/multi_agent/) — LLM-оркестрация vs код, manager/handoffs, «специализированные агенты», evals. Проверено 2026-12-02.
15. [Guardrails](https://openai.github.io/openai-agents-python/guardrails/) — input/output/tool, параллельный и блокирующий режимы, tripwires, привязка к `FunctionTool`. Проверено 2026-12-02.
16. [Human-in-the-loop](https://openai.github.io/openai-agents-python/human_in_the_loop/) — `needs_approval`, interruptions, `RunState.approve/reject`, sticky-решения, fail-closed. Проверено 2026-12-02.
17. [Context management](https://openai.github.io/openai-agents-python/context/) — локальный контекст vs контекст LLM, инструкции/input/tools/retrieval, ссылка на Model Spec. Проверено 2026-12-02.
18. [Tracing](https://openai.github.io/openai-agents-python/tracing/) — traces/spans, `trace_include_sensitive_data` (default true), процессоры и redaction, ZDR-ограничение. Проверено 2026-12-02.
19. [Testing](https://openai.github.io/openai-agents-python/testing/) — детерминированные тесты, `ScriptedModel`, `assert_complete()`, инъекция ошибок, детект дрейфа. Проверено 2026-12-02.
20. [openai/openai-agents-python (README)](https://github.com/openai/openai-agents-python) — primitives, sandbox-агенты, MCP, sessions, tracing, установка. Проверено 2026-12-02.
21. [Introducing Codex](https://openai.com/index/introducing-codex/) — запуск Codex (cloud-агент, codex-1), 2025-05-16; страница помечена «outdated».
22. [Introducing the Agents API](https://openai.com/index/introducing-the-agents-api/) — managed cloud-агенты на Codex-harness, 2026-09-10.
23. [Introducing Structured Outputs in the API](https://openai.com/index/introducing-structured-outputs-in-the-api/) — JSON Schema для выходов, 2024-08-06.
24. [Introducing apps in ChatGPT and the new Apps SDK](https://openai.com/index/introducing-apps-in-chatgpt/) — apps + Apps SDK, 2025-10-06.
25. [Introducing canvas](https://openai.com/index/introducing-canvas/) — артефакт для письма/кода, 2024-10-03.
26. [Introducing the Model Spec](https://openai.com/index/introducing-the-model-spec/) — цепочка командования и приоритет инструкций, 2024-05-08; HTML-версия [cdn.openai.com/spec/model-spec-2024-05-08.html](https://cdn.openai.com/spec/model-spec-2024-05-08.html).
27. [openai/codex (репозиторий)](https://github.com/openai/codex) — CLI, установка, ссылки на документацию; `docs/agents_md.md` ведёт на [developers.openai.com/codex/guides/agents-md](https://developers.openai.com/codex/guides/agents-md) (403 при проверке). Проверено 2026-12-02.

**Актуально на:** 2026-12-02. Все URL открыты в этот день; даты публикации/обновления указаны там, где они есть на странице. Утверждения без ссылки в отчёте отсутствуют.

---

## 7. Ограничения проверки и что уточнить

- **403 Cloudflare:** `developers.openai.com` (все страницы Codex/API/Actions) и `learn.chatgpt.com` недоступны из этой среды. Поэтому **не подтверждены**: точная иерархия и лимиты `AGENTS.md`, наличие и поведение отдельного «plan mode», детали Codex Memories и Scheduled Tasks, страница «consequential flag» (есть только пересказ в Help Center).
- **Усечённые страницы:** `openai.com/index/*` отдают только вступление, поэтому оттуда взяты только даты и заголовочные факты (Codex, Agents API, Structured Outputs, Apps SDK, Canvas, Model Spec).
- **Даты:** Help Center показывает относительную метку («16 hours ago») — переведена в 2026-12-02; страницы Agents SDK даты не содержат, проверены 2026-12-02.
- **Локально:** каталогов ChatGPT на машине нет; сторонние разборы (в т.ч. цитирующие закрытые доки) в отчёт не включались, чтобы не выдавать пересказ за первоисточник.
- **Уточнить при первой возможности:** открыть `developers.openai.com/codex/guides/agents-md`, `/codex/cli/slash-commands`, `/codex/config-reference` и подтвердить иерархию/лимиты `AGENTS.md`, plan mode и флаги approval для возможного заимствования №1–2.
