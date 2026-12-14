# DSH Desktop Kit 2.43.0

**Русский** · [English](README.en.md)

**Интерфейс без правой панели, командная палитра и миссия качества для DeepSeek Harness — в одном npm-пакете.**

`25 плагинов` · `38 навыков` · `14 ролей` · `7 пресетов` · `14 гейтов` · `0 внешних runtime-зависимостей`

![DSH Desktop Kit 2.43: Aurora Shell — правой панели больше нет](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/docs/images/hero-2.43.png)

---

## Что это

`dsh-desktop-kit` добавляет в DeepSeek Harness то, чего нет в обычном чате: **состояние качества с гейтами**, **проверку интерфейса в реальном браузере**, **команду ролей** и **рабочий контур проекта** — от брифа и референсов до релиза и отката.

- **Доказательства вместо «готово».** Гейт G0–G13 не закрывается без evidence: команды, метрики или пути к отчёту. Фаза не начинается без зелёных гейтов, `handoff` — без PASS приёмки.
- **Проверка глазами браузера.** `browser_qa` без Playwright: `audit matrix=full`, сценарии `interact`, доступность WCAG 2.2 AA, перф-бюджеты, пиксельный дифф, контраст палитры и отчёт `docs/design-qa.md`.
- **Команда, а не один чат.** 14 ролей, 7 пресетов роя, общая доска, worktrees и фоновые запуски. Read-only роли сами прогоняют проверки и возвращают findings, а не мнение.

Установка — одна строка, настройка не нужна. Всё работает локально, без внешних runtime-зависимостей и телеметрии.

---

## Быстрый старт

```powershell
# в DSH: Плагины → Add plugin → dsh-desktop-kit@2.43.0
# или из терминала:
dsh plugin --profile desktop add dsh-desktop-kit@2.43.0
```

Пакет: [npm](https://www.npmjs.com/package/dsh-desktop-kit/v/2.43.0) · CDN-зеркало: [cdn.jsdelivr.net/npm/dsh-desktop-kit@2.43.0](https://cdn.jsdelivr.net/npm/dsh-desktop-kit@2.43.0/).

После установки перезапустите окно DSH (`Ctrl+R`). Проверка:

```powershell
dsh plugin --profile desktop list
node tools/e2e-smoke.mjs        # профиль + tarball
node tools/e2e-http.mjs         # живой web + API
```

Локальный установщик: `./install.sh` (Linux/macOS) или `install.ps1` / `01-INSTALL.cmd` (Windows) показывают
план и задают один вопрос; `--plan` / `-Plan` — только план, `--yes` / `-Yes` — без вопросов. Диагностика:
`./doctor.sh` или `doctor.ps1`; удаление: `./uninstall.sh` или `uninstall.ps1`. Windows-скрипт `01-INSTALL.cmd`
запускает PowerShell с `-ExecutionPolicy Bypass`.

Требования: DSH `0.2.x–0.3.x` (Aurora Shell проверен на `0.3.0-rc.1` и `0.3.0-rc.2`), Node.js `>=22`, Windows 11 (основная проверенная платформа).

---

## Что нового в 2.43.0

**Aurora Shell: правой панели больше нет, её работу делает Command Palette.**

- **Правая панель убрана целиком.** Правый док (зона «Старт», «Файлы рабочей области», «Терминал»,
  «Браузер», «Журнал сеанса», «Инструменты DSH», «Дополнительные инструменты») скрыт, а не просто
  сложен: кнопка раскрытия убрана, колонка не резервирует ширину, шорткат раскрытия подавлен.
  Плавающая панель сеанса («Среда», «Субагенты») тоже скрыта — диалог занимает всю ширину.
  Вернуть как было: `localStorage["dsh-aurora:rightbar"] = "on"` (или `"dsh-aurora:session-panel"`,
  или выключить весь слой `localStorage["dsh-aurora:off"] = "1"`).
- **Command Palette `Ctrl+K` / `⌘K`** заменяет лаунчер «Старта»: новая сессия, файлы из рабочей
  области (`@`-ссылка), каталог навыков, инструменты DSH, плагины, свернуть/развернуть левую панель,
  тема (светлая/тёмная/системная), настройки; поиск сеансов по названию из каталога
  (`ctx.sessions.list`) и по содержимому через `ctx.sessions.search`, когда полнотекстовый индекс
  включён. Полная клавиатура (`↑↓`, `Home/End`, `Enter`, `Esc`, `Tab`-ловушка), фокус возвращается
  на место, `role=dialog` / `combobox` / `listbox`, ru/en/zh.
- **Редизайн интерфейса (AURORA поверх токенов DSH):** изумрудный акцент в светлой и мятный в
  тёмной теме, primary-кнопка «Новая сессия», строки рабочих пространств и выбранного сеанса,
  сегментированный переключатель «Чат / Траектория / Статистика», шапка с блюром, пузырь
  пользователя, типографика Markdown и код-блоков, композер с кольцом фокуса и акцентной
  отправкой, модальные диалоги, скрытие плиток в узком рельсе, `prefers-reduced-motion`, цели 44 px.
- **Новый плагин `dsh-aurora-shell`** (23-й в каталоге; всего в пакете 25 плагинов), хост-часть
  пустая — вся работа в браузерной. 241 проверка в `tools/aurora-shell-tests.mjs`; живой прогон на
  DSH 0.3.0-rc.1 и rc.2 — 1440/1024/768/844×390/390, light/dark, 0 горизонтального скролла.
- **Совместимость:** `docs/COMPATIBILITY.md` — строки `0.3.0-rc.1` и `0.3.0-rc.2`; отчёт `docs/TEST-2.43.0.md`.

## Что нового в 2.42.0

Кроссплатформенность: Linux и macOS получают поддержку, разобраны 23 дефекта аудита.

- **browser_qa на Linux снова работает (P0).** Профиль Chromium создаётся в `~/Snap/chromium/dsh-browser-qa`
  (`DSH_BROWSER_QA_TMP` переопределяет): snap-Chromium не видит `/tmp`, и любой вызов падал с
  «did not expose a DevTools port». Chromium запускается в отдельной группе процессов — утечки
  десятков процессов после каждого вызова больше нет.
- **Установка, диагностика и удаление на Linux/macOS:** `install.sh`, `doctor.sh`, `uninstall.sh` и
  `tools/{install,doctor,kit-env,uninstall}.mjs`; PowerShell-версии делегируют Node-драйверу, если
  `tools/kit-env.ps1` отсутствует (раньше установка из npm падала всегда).
- **`/kit doctor`** находит CLI `dsh` и Chromium в POSIX-путях (snap, deb, flatpak, macOS).
- **MCP-каталог** собирает `npx`-пресеты по платформе (`cmd.exe /d /s /c` только на Windows).
- **`quality_gate accept/release`** на Windows: `\` в путях больше не escape, `.cmd`-шимзы
  запускаются через ComSpec, shell-метасимволы по-прежнему запрещены.
- **PowerShell 5.1 + кириллица:** манифесты читаются как UTF-8 — пути `C:\Users\Иван\...` не портятся.
- **Навыки:** `wow-design` шаг проверки переведён на кроссплатформенный `browser_qa`; `seo`-скрипты
  требуют `playwright-core` явно и находят Chrome на Linux/macOS.
- Требование Node.js — **22+** (фактическое: WebSocket/zstd). Тесты: `npm run test:crossplatform`.

## Что нового в 2.40.0

**Сделано по анализу 147 чатов: меньше трения, больше доказательств.**

- **Роли обновляются сами:** новый `/kit roles` показывает устаревшие `.dsh/agents/*.md`, `/kit roles --fix` добавляет недостающие инструменты (`skill`, `read_image`, `web_fetch`, `browser_qa`, `glob`…), сохраняет пользовательские правки и делает бэкап. В истории это 108 ошибок allowlist из 545.
- **`browser_qa` больше не роняет результат:** `NaN`/`Infinity` нормализуются в lossless JSON; новые действия `visual` (текстовый visual-brief для моделей без зрения) и `rules` (правила дизайна проекта).
- **Поиск и дайджест по всем чатам:** новый плагин `dsh-session-insights` с инструментом `session_insights` (`search`/`digest`/`list`), локально, с redaction токенов и путей.
- **Безопасное обновление:** `/kit update` и `tools/update.mjs` показывают план, отцепляют junction без рекурсивного удаления, делают бэкап профиля и откатываются при ошибке.
- **Checkpoint без git:** `checkpoint` создаёт файловый снимок для обычных папок, restore не удаляет новые файлы.
- **`/kit doctor` проверяет корни проектов** из `projects-memory/registry.json` и предупреждает о переезде.
- **`guardrails action=explain`** объясняет, какое правило сработало; **`/mcp add <id> <command> …`** добавляет локальный MCP-сервер.
- 22 плагина, 38 навыков. Новые тесты: роли, lossless JSON, session insights, non-git checkpoints, update, project roots, explain, MCP add.

## Что нового в 2.39.6

- **Фоновый export/import:** долгие операции идут в отдельном worker-процессе, UI получает `jobId` и опрашивает статус. HTTP-соединение больше не держится минуты.
- **Без Failed to fetch / signal timed out:** статус пишется в `~/.dsh/profile-transfer-jobs`.
- **Импорт:** worker применяет архив, клиент затем вызывает `install`, если нужен pnpm.
- **46 шагов тестов**, включая фоновый export → import.
- Плагин 1.4.4.

## Что нового в 2.39.3

- **Экспорт/импорт без таймаута:** RPC-таймаут для этих двух операций увеличен с 3 минут до 6 часов. Остальные вызовы — короткие.
- **Проверка импорта:** 53 transfer-теста, включая export → inspect → apply → backup.
- Плагин 1.4.3.

## Что нового в 2.39.1

- **`D:\` не падает с EPERM:** существующая папка назначения, включая корень диска, больше не пересоздаётся через `mkdir`.
- **Убраны дублирующие карточки режимов** «Профиль и окружение» / «Проекты и код»: один список групп, один набор галочек, «Выбрать всё»/«Снять всё».
- **Память разведена:** `memory/` — журнал сессий и окружение; `projects-memory/` — досье проектов; подписи объясняют разницу.
- **Временная папка импорта** создаётся рядом с архивом, при EPERM — в системном temp.
- Плагин 1.4.1.

## Что нового в 2.39.0


| Что | Зачем |
|---|---|
| **«Выбрать всё»** | Полный перенос: профиль, рабочая область, папки проектов, навыки, память, projects-memory, сессии, вложения и секреты — по умолчанию включены все группы; есть кнопки «Выбрать всё»/«Снять всё». |
| **Без лимита размера** | Убраны ограничения 1 ГБ / 250 000 файлов. Архив пишется потоково системным `tar` через staging из hardlink’ов, а не собирается в памяти. |
| **Импорт без памяти** | Проверка читает только `manifest.json`, распаковка идёт через `tar` во временную папку рядом с архивом; файлы восстанавливаются по одному. |
| **Папки проектов** | `node_modules`, `.git`, `pgruntime`, `tmp` и кэши по-прежнему исключаются — это не данные, а мусор. Остальное переносится. |
| **Один экран** | Проектная память больше не скрыта в полном режиме; группы не фильтруются, режим только меняет предустановленный набор. |

## Что нового в 2.38.1

| Что | Зачем |
|---|---|
| **Модалка на `inert`** | Демо-кит закрывает диалог атрибутом `inert`, а не `aria-hidden`: статическая разметка больше не содержит фокусируемых детей в скрытом блоке, и a11y-аудит не даёт ложного `serious`. |
| **a11y-аудит точнее** | `browser_qa` не считает нарушением `aria-hidden` в блоке, который не рендерится (`display:none`/`visibility:hidden`), и не печатает FAIL для программного фокуса, который не является клавиатурным. |

## Что нового в 2.38.0

| Что | Зачем |
|---|---|
| **ComfyUI по умолчанию** | Autopilot отправляет запросы про картинки в `visual-studio`; `content-writing`, `skills-router` и `visual-studio` знают локальный ComfyUI первым маршрутом. |
| **Heal старых установок** | `skills-sync` узнаёт кит-копию из любой выпущенной версии (baseline по версиям + provenance-marker) и обновляет её с бэкапом; пользовательская правка не трогается. |
| **`build:baseline`** | `tools/build-baseline.mjs` собирает baseline по версиям, чтобы копия из любого релиза узнавалась, а не оставалась «пользовательской» навсегда. |
| **Release consistency gate** | `tools/check-release-consistency.mjs` в `npm test`: версии в package/README/CHANGELOG/measured/manifest и хеши скиллов сверяются до упаковки. |
| **CRLF-фикс** | `hashSkillDir` хеширует текст с LF и оставляет байты бинарников; `hashSkillDirRaw` узнаёт копии до фикса. Windows-чекаут с `core.autocrlf=true` больше не даёт ложный дрейф в гейте и ложную «пользовательскую правку» в sync. |

## Что нового в 2.37.0

| Что | Зачем |
|---|---|
| **Source packs** | `tools/source-packs.mjs`: официальные домены и 3–6 запросов для gov/law/med/stats/science; меньше дублей и «не тех» источников. |
| **Search eval** | `tools/data/search-eval.json`: 5 эталонных тем с обязательным официальным доменом; проверяется в `optimization-tests`. |
| **UI preflight** | `tools/ui-lint.mjs`: `outline:none` без focus, `!important`, отступы не кратные 4, перебор hex-цветов, `<img>` без alt, `<html>` без lang. |
| **Timing** | `tools/timing.mjs` пишет `.dsh/quality/timings.jsonl`: label, команда, exit, ms. Видно, где реально простой. |
| **Release queue** | `tools/release-queue.mjs`: 1–5 пунктов на релиз; пусто/больше 5 — стоп. |
| **45 шагов** | `optimization-tests` добавлены в общий runner; полный прогон — 45/45. |

## Что нового в 2.36.0

| Что | Зачем |
|---|---|
| **`fast-lane`** | Глобальный навык ускорения: топологии fan-out/pipeline/jury/verifier, write-scopes, кеш, release train, model routing, метрики. |
| **`npm test` параллельный** | `tools/run-tests.mjs --parallel` — 24 независимых шага в 4 потока, 20 интеграционных последовательно; 44/44 шагов, 96 с вместо 111 с на этой машине. |
| **`--profile=fast`** | Быстрый цикл: integrations + smoke + skills-sync + editorial + release consistency за секунды; полный прогон — перед релизом. |
| **Release train** | 3–5 изменений на релиз, npm в фоне, docs/client/measure параллельно, один рестарт. |
| **`test:parallel` / `test:serial`** | Явные режимы для CI и локальной отладки; `npm test` по умолчанию параллельный. |
| **Fast-lane для редакции** | `editorial-pipeline/references/parallel.md`: 4–7 агентов, write-scopes, готовый workflow-скрипт. |

## Что нового в 2.35.0

| Что | Зачем |
|---|---|
| **`editorial-pipeline`** | Новый навык: бриф → референсы и стиль-карта → факт-таблица → черновик → факт-чек → юр/этика → SEO → визуал → сдача. Режимы: статья, рассказ, обзор, отзыв, пресс-релиз, гос-пост. |
| **`visual-studio`** | Новый навык: арт-направление, дизайн-маршрут без ИИ, API-генерация, локальный ComfyUI, провенанс, лицензии, QA. |
| **`tools/visual-studio.mjs`** | Локальный генератор обложек/карточек: editorial/dark/quote/stat, HTML + PNG через Chrome, `visual.json` с провенансом. Без сети и без ИИ. |
| **Факты и стиль** | `fact-ledger`, `style` и `gov-public` фиксируют источники, тип голоса и запреты; «интересно» = структура, конкретика и ритм, а не украшения. |
| **Гос/мед/отзывы** | Отдельный гейт: официальные источники, 118н/152-ФЗ/38-ФЗ, запрет выдуманных отзывов и ПДн. |
| **Визуал-этика** | ИИ-картинка не выдаётся за реальное фото; провенанс, лицензия, стоимость и подпись хранятся рядом с файлом. |

## Что нового в 2.34.1

- **Описание пакета без версии.** В карточке плагина больше не висит «desktop kit 2.31.0»: версия живёт в `version`, а не в `description`.
- **Гейт релиза** падает, если в `description` снова появится semver-строка.
- README hero/alt и docs-ссылки синхронизированы с 2.34.1.

## Что нового в 2.34.0

| Что | Зачем |
|---|---|
| **Lock без гонки** | Атомарный `wx`-захват, heartbeat 30 с, проверка PID и stale-lock. Два writer-агента больше не могут одновременно стартовать в одном корне. |
| **Надёжный test runner** | `npm test` → `node tools/run-tests.mjs`: шаги запускаются без PowerShell/`&&`-обёртки, виден точный упавший шаг. |
| **Release ждёт registry** | `release.mjs --publish` опрашивает packument до 10 минут и различает «опубликовано / ещё обрабатывается / staged». Ноль от npm больше не выдаётся за live. |
| **Checkpoint: atomic + secret scan** | Snapshot пишется во временную папку и переименовывается атомарно; файлы с секретами пропускаются; хранятся последние 20 snapshot. |
| **Coverage критических сценариев** | Если есть `.dsh/quality/ui.json`, одного passing `interact` уже недостаточно: нужен отдельный прогон на каждый сценарий. |
| **Runtime переживает рестарт** | `guardrails action=runtime` сохраняет bounded-снапшот в `~/.dsh/agent-extensions/runtime.json`; текст команд по-прежнему не хранится. |
| **Роли: budget и isolation** | `max_turns` и `skills` попадают в prompt роли; `isolation: worktree` автоматически создаёт worktree для одиночного запуска. |
| **Manifest-версия в гейте** | `check-release-consistency` теперь сверяет `skills/manifest.json` с `package.json`, чтобы каталог навыков не отставал от релиза. |

## Что нового в 2.33.0

| Что | Зачем |
|---|---|
| **`guardrails action=runtime`** | Consequence-классификатор (`read/write/external/destructive/credential`) и snapshot последних ask/deny: видно, что именно DSH попросил подтвердить, без хранения текста команды. |
| **Валидатор инструкций** | AGENTS.md/CLAUDE.md проверяются на битые `@import`, устаревшие навыки, дубли корня и размер; предупреждение попадает в `<instructions-warning>`, команда `/instructions` показывает отчёт. |
| **`project_memory action=health`** | Сканер проекта: git, `.dsh`, `PROJECT.md`, AGENTS/CLAUDE, предупреждения автоскана, свежесть. |
| **Writer locks** | Два `project_agent`-писателя не стартуют в одном корне одновременно: lock в `~/.dsh/agent-extensions/locks`, TTL 15 минут, чужой owner не снимает. |
| **Project OS dashboard** | `/doctor` и `/project health` показывают агентов, инструкции, locks, quality-миссию, hooks и checkpoints в одном месте. |
| **Тесты** | 43 guardrails-теста, контракт ролей, locks, instructions validator, project health, UI-гейт и checkpoint — в полном наборе. |

## Что нового в 2.32.0

| Что | Зачем |
|---|---|
| **Все 14 ролей умеют `skill`** | Роль больше не падает на первом шаге из-за allowlist: добавлены `skill`, `read_image`, `web_fetch`, `list_agents`; у ролей появился `disallowed_tools`. |
| **UI-гейт требует поведение** | В strict-профиле недостаточно чистого audit: нужен `audit matrix=full` + `a11y` serious 0 + **проходящий `interact`**. Зелёная геометрия с мёртвым меню больше не закрывает ход. |
| **Checkpoint без git** | Проект без репозитория получает файловый snapshot; restore не удаляет файлы, созданные позже. Git-режим по-прежнему не двигает HEAD и индекс. |
| **`/quality start`** | Миссию качества можно создать вручную до первого веб-хода; без миссии команда объясняет следующий шаг, а не молчит. |
| **Intake-first-pass** | Протокол незнакомых задач (PDF/DOCX/фото/карты, «перечерти по образцу»): триаж, один раунд вопросов, бриф, source↔output verify. Спецификация — [docs/analysis/INTAKE-PROTOCOL.md](docs/analysis/INTAKE-PROTOCOL.md). |
| **Тесты** | Контракт ролей, обязательный `interact`, не-git checkpoint и `/quality start` покрыты тестами; полный набор — `npm test`. |

## Что нового в 2.31.0

| Что | Зачем |
|---|---|
| **`/kit doctor`** | Read-only проверка окружения и профиля: dsh/Node/git/gh, Chrome/Edge, диск, версия и источник пакета, конфликты навыков, MCP без доверия, pinned `@deepseek-ai/*`. Пути в выводе — `%DSH_HOME%`. |
| **`/kit plan`** | План установки/обновления до изменений: шаги, команды и что останется как есть; `--json` для машин. Ничего не пишет. |
| **`/kit tune`** | Замеры: стоимость каталога навыков и самое тяжёлое ядро, загрузки skills за 30 дней, MCP и диск; пишет `~/.dsh/kit-tune.json`, `--apply` фиксирует замеры в `kit.settings.json` с бэкапом. |
| **Интерактивная установка** | `./install.sh`, `install.ps1` или `01-INSTALL.cmd` показывают план и задают один вопрос; `--plan`/`-Plan`, `--plan --json`/`-Plan -Json`, `--yes`/`-Yes` — для скриптов. |
| **Измеряемые доки** | `npm run measure` обновляет `docs/measured.json` и `docs/MEASURED.md`; `npm run check:release` блокирует выпуск с дрейфом версий. |
| **English README** | [README.en.md](README.en.md) — сводка для npm-аудитории; русский README остаётся каноничным. |

## Что нового в 2.30.0

| Что | Зачем |
|---|---|
| **`browser_qa action=reference url=… take="…"`** | G1 не закрывается карточкой без вывода: числа без решения — не исследование. |
| **`quality_gate action=blockers`** | Кит сам сканирует проект: нет `.dsh/hosts.json`, `docs/ia.md`, демо-текст/TODO, нет политики данных. Блокеры попадают в план и закрываются `action=blockers close=b1`. |
| **Чистый каталог навыков** | 38 навыков; `ui-craft`, `ui-design-system`, `visual-qa` стали references `design-system` и `ui-batch`. Роутер не предлагает удалённые имена. |
| **README как витрина** | Карта всех 22 плагинов, схема миссии и гейтов, реальные экраны интерфейса и быстрый старт. |

Полная история — [CHANGELOG.md](CHANGELOG.md).

---

## Что внутри

![Карта возможностей: 24 плагина по слоям](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/docs/images/capability-map-2.30.png)

*Один пакет закрывает полный контур: качество, агенты, навыки, ops, знания, безопасность, платформу и панель «Старт».*

| Слой | Плагины | Что даёт |
|---|---|---|
| **Quality loop** | `dsh-quality-pipeline`, `dsh-browser-qa` | Миссия, гейты G0–G13, 20 действий QA, evidence и приёмка. |
| **Agents** | `dsh-agent-extensions` | 14 ролей, 7 пресетов, рой, общая доска, worktrees, фоновые запуски. |
| **Skills** | `dsh-skill-autopilot`, `dsh-gkb-ru-ui`, `dsh-token-lab` | 38 навыков, фазовый роутер, Skills Studio, замер контекста. |
| **Ops** | `dsh-remote-ops`, `dsh-i18n`, `dsh-github-review`, `dsh-integrations` | Типизированные `ssh/scp`, переводы, PR/CI, marketplace и IDE bridge. |
| **Knowledge** | `dsh-project-memory`, `dsh-memory-bridge`, `dsh-research-ledger`, `dsh-repo-map` | Досье проекта, обмен памятью, проверка источников, карта кода. |
| **Safety** | `dsh-guardrails`, `dsh-checkpoints`, `dsh-plan-mode` | Запреты на опасное, снимки и откат, план до правок. |
| **Platform** | `dsh-mcp-manager`, `dsh-session-move`, `dsh-profile-transfer`, `dsh-peak-guard` | MCP с OAuth, перенос сессий и профиля, предупреждение о тарифе. |
| **Interface** | `dsh-aurora-shell`, `dsh-gkb-ru-ui`, `dsh-tools-hub`, `dsh-workspace-attach` | Правой панели нет: `Ctrl+K`-палитра, редизайн, русский UI, хаб инструментов, `@`-вложения. |
| **Start hub** | `dsh-tools-hub` | Карточка «Инструменты DSH» в «Старте»: 11 инструментов со статусом, путём в настройках и копируемой командой. |
| **Composer** | `dsh-workspace-attach` | «Файлы из рабочей области» в поле ввода: поиск и вставка нативной `@`-ссылки на файл или папку. |

---

## Миссия качества

![Схема миссии качества: 7 фаз, 14 гейтов, evidence](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/docs/images/quality-pipeline-2.30.png)

`quality_gate` превращает «сделай премиально» в исполняемое состояние:

```text
quality_gate action=start task="Редизайн сайта: 8 страниц, формы, админка" \
  profile=turnkey stack="wordpress, php" units=["Главная","Услуги","Врачи"] \
  acceptance=[{"title":"audit matrix full","command":"node qa.mjs audit --matrix full","threshold":"overflow 0"}]
quality_gate action=status
quality_gate action=gate id=G4 unit=u1 evidence="audit matrix=full: overflow 0 console 0 markup 0 4/4"
quality_gate action=accept run=true
quality_gate action=phase
```

**Фазы:** `research → plan → system → build → verify → fix → handoff`.

**Гейты:** G0–G13; профили `fast` (3), `standard` (7), `turnkey` (все 14).  
**Правила:** evidence ≥ 12 символов; `unit done` только при зелёных G4/G5/G6; `handoff` — при PASS `acceptance`, для `turnkey` — плюс релиз G13; два падения одного гейта → `escalate`.

**Пре-ворк до кода:** продуктовый бриф (`action=product`), карточки референсов с измерениями (`browser_qa action=benchmark`) и выводом (`action=reference`), IA и контент (`action=ia` → единицы с DoD), план-DAG (`action=plan`), лог решений (`action=decision`), арт-бриф (`action=brief`, 2–3 варианта при триггере).

**Блокеры:** `quality_gate action=blockers` сканирует проект и находит отсутствующие `.dsh/hosts.json`, `docs/ia.md`, демо-текст/TODO и политику данных. Блокеры попадают в план, закрываются `action=blockers close=b1`; открытый P0 держит G2.

---

## Browser QA

`browser_qa` — один инструмент, 20 действий, без Playwright и npm-зависимостей:

| Действие | Что проверяет |
|---|---|
| `status` | путь и версия Chrome/Edge |
| `shot` | PNG одного вьюпорта (`fullPage`, `outDir`) |
| `audit` | overflow, элементы-виновники, console, markup; `matrix=full` — 5 вьюпортов и 4 ориентации |
| `interact` | сценарий `click/fill/press/wait/expect/eval/shot/reload`; клик падает, если элемент перекрыт, выключен или невидим |
| `a11y` | имена, `label`, заголовки, дубли `id`, контраст, тап-таргеты 24 px (AA) и 44 px (advisory), видимость и перекрытие фокуса |
| `perf` | TTFB/FCP/LCP/CLS/INP, запросы, байты; вердикт против бюджета web.dev (2500 / 200 / 0.1) |
| `probe` | обход same-origin ссылок: 404, пустые `href`, разделы без ссылок |
| `locate` | поиск элемента по видимому тексту: селектор, rect, padding/margin, расстояния, PNG-кроп |
| `compare` | baseline и пиксельный дифф: доля изменений, область, `diff-*.png` |
| `tokens` | матрица контраста палитры по ролям до вёрстки + проверка статусных цветов при дейтеранопии |
| `states` | hover/focus/disabled реально меняют стиль; переход не длиннее 250 мс |
| `content` | демо-текст, пустые секции, дубли заголовков, заглушки и пропорции фото |
| `consistency` | согласованность страниц: контейнер, заголовки, паддинги, выбросы |
| `rule` | записать правку владельца в `.dsh/rules/design.md` |
| `report` | `docs/design-qa.md`: audit + a11y + design + content + tokens одним отчётом |
| `benchmark` | измерения референсов (контейнер, h1/h2, паддинги, FCP) и карточки для G1 |
| `reference` | дописывает вывод `take="…"` в карточку референса и в миссию: G1 не закрывается числами без решения |
| `design` | ритм отступов, скопированные правила, `z-index` вне шкалы, разрастание типографики |

Порядок для UI-единицы: `audit matrix=full` → `interact` по ключевым сценариям → `a11y` (serious 0) → `perf` в бюджете. При миссии `standard`/`turnkey` UI-гейт не закрывает ход, пока это не сделано.

---

## Агенты и рой

**14 ролей** создаются в `.dsh/agents/` первого проекта; недостающие дописываются при обновлении.

| Роль | Права | Задача |
|---|---|---|
| `coordinator` | read-only | lead: board, задачи, `team_message`, PASS/FAIL. |
| `reviewer` | read-only | дифф, тесты, риски; только findings. |
| `researcher` | read-only | документация и практики, 2+ источника. |
| `verifier` | read-only | claims, ссылки, даты, тесты; structured findings. |
| `synthesizer` | read-only | единый PASS/FAIL без дублей. |
| `security` | read-only | auth, ввод, секреты, зависимости. |
| `performance` | read-only | N+1, рендеры, бандл, регрессии. |
| `ui-critic` | read-only | скриншоты, сетка, ритм, типографика, состояния. |
| `a11y` | read-only | WCAG 2.2 AA: имена, контраст, фокус, тап-таргеты. |
| `cms-ops` | read-only | WordPress/Bitrix/Drupal: версии, cron, почта, права. |
| `demo-watch` | read-only | демо 200, версии, отсутствие демо-следов на проде. |
| `tester` | workspace-write | тесты и проверки, разбор падений. |
| `builder` | workspace-write | одна единица работы в своём worktree. |
| `release-ops` | workspace-write | сборка, подпись, канал, бэкап, выкатка, откат. |

**7 пресетов роя:** `review`, `research`, `audit`, `security` — read-only; `web-accept` — визуал + a11y + CMS + верификатор; `ops` — релиз + демо + CMS + верификатор; `web-build` — writer в worktree + критик + a11y + верификатор (только явный `team` + `worktrees=true`).

```text
project_agent action=list
project_agent action=run name=reviewer task="Проверь текущий дифф"
project_agent action=team preset=web-accept task="Приёмка главной и формы"
project_agent action=auto task="Исследуй и проверь архитектуру"
project_worktree action=list|create|merge|remove
```

Авто-рой **никогда не выбирает писателя**: `tester`, `builder` и `release-ops` в авто-режиме исключены. Для записи — только явный `team` + `worktrees=true`.

---

## Навыки

**38 навыков** в `~/.dsh/skills`, ваши правки не перезаписываются. Каталог — [skills/](skills/).

- **Конвейер:** `web-build` (формы, отзывы, оплата), `release-pipeline`, `ui-batch`, `design-system`, `a11y-audit`, `cms-ops`, `legal-ru-web`, `delivery-gate`, `web-quality`.
- **Дисциплина:** `skills-router`, `dev-workflow`, `requirements-and-planning`, `research-first`, `web-research`, `testing-strategy`, `debugging-playbook`, `code-review-checklist`, `git-and-ci`, `release-and-deploy`, `context-economy`, `subagent-playbook`.
- **Домен:** `seo`, `content-writing`, `wow-design`, `design-critique`, `database-safety`, `pg-upgrade-verify`, `security-review`, `project-deep-dive`, `project-memory-maintenance`.
- **Service Desk:** `service-desk-conventions`, `service-desk-db-safety`, `service-desk-testing`, `service-desk-release`, `service-desk-ui`.

`ui-craft`, `ui-design-system` и `visual-qa` больше не отдельные навыки: их правила лежат в references `design-system` и `ui-batch`.

**Автопилот** маршрутизирует по фазе миссии (без миссии — по ключевым словам), держит бюджет 6 000 токенов на ход и пишет решения в `.dsh/quality/route.jsonl`. Загрузки навыков — в `skill-usage.jsonl`: видно, что советуется и что реально читается.

---

## Ops: хосты, переводы, релиз

**`remote_ops`** — типизированные `ssh/scp`, а не собранные вручную команды:

```text
remote_ops action=hosts
remote_ops action=state host=prod,demo          # версии, git HEAD, ключи .env, канал
remote_ops action=diff  hosts=prod,demo         # «демо ВАУ, прод ФУ» видно здесь
remote_ops action=run   host=prod command="php artisan cache:clear"
remote_ops action=dry-run host=prod command="systemctl reload php8.5-fpm"
remote_ops action=sync  host=prod from=dist to=/var/www/updates/download apply=true
remote_ops action=logs  host=prod unit=php8.5-fpm lines=80
```

Команда — argv без shell: `; | & > < $` и бэктики запрещены; деструктивное требует `confirm=true`; `sync` копирует только изменённое по sha256; каждый вызов пишет evidence для G13. Паролей в `.dsh/hosts.json` нет — только ключи.

**`i18n_sync`** — перевод как процесс:

```text
i18n_sync action=coverage base=lang/ru
i18n_sync action=diff base=lang/ru extra=en,zh-CN,ar
i18n_sync action=plan lang=zh-CN batch=1
i18n_sync action=apply lang=zh-CN file=.dsh/i18n-zh-CN-batch-1.json
i18n_sync action=check lang=ar
```

`apply` не пишет перевод при несовпадении плейсхолдеров, делает `.bak`; `check` ловит непереведённое и RTL. **G13** закрывается только после PASS релиза, `remote_ops action=state` и проверки канала обновлений.

---

## Знания и память

| Инструмент | Что делает |
|---|---|
| `project_memory` | досье проекта: `PROJECT`, `ARCHITECTURE`, `CODE-MAP`, `INVARIANTS`, `GOTCHAS`, `RUNBOOK`, журнал; автоскан и `/remember`. |
| `memory_bridge` | обмен досье через GitHub/USB с 3-way merge и приватностью. |
| `research_ledger` | claims, URL, дата, цитата, confidence; stale/single-source/contested; `verify` с SSRF-защитой. |
| `repo_map` | карта репозитория, символы, импорты, поиск по задаче. |
| `checkpoints` | git-снимки до правок и безопасный откат. |

Память проекта живёт в `.dsh/` и `~/.dsh/projects-memory/`; в board и отчёты не попадают секреты, транскрипты — `0600`.

---

## MCP и интерфейс

MCP: GitHub (official remote), Filesystem и свои серверы; OAuth 2.1 + PKCE; sampling через approval-карточку DSH; elicitation через Accept/Decline; tools/resources/prompts, health и статусы. Секреты — в `~/.dsh/mcp.secrets.json`, trust — только вручную.

![Настройки MCP: серверы, tools, trust](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-mcp-manager/screenshots/settings-1440.png)

*Настройки → MCP: серверы, health, tools и ручной trust.*

Интерфейс русский, спокойный, без «стеклянных» карточек:

- **Настройки → Агенты** — роли, worktrees, runs, board, Kit controls;
- **Настройки → MCP** — серверы, tools, prompts, OAuth, trust;
- **Настройки → Интеграции** — marketplace, IDE bridge, sandbox;
- **Настройки → Память проектов** — досье и синхронизация;
- **Настройки → Перенос и резервные копии** — профиль, навыки, сессии.

### Aurora Shell: без правой панели, с командной палитрой

![Aurora Shell: новый экран сессии](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/home-1440.png)

![Aurora Shell: командная палитра Ctrl+K](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-1440.png)

*Правый док и панель сеанса убраны, диалог занимает всю ширину; `Ctrl+K` открывает действия и поиск.*

![Aurora Shell: палитра в тёмной теме](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-dark-1440.png)

| 1440, светлая | 1440, тёмная | 390, телефон |
|---|---|---|
| ![](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/home-1440.png) | ![](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-dark-1440.png) | ![](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-390.png) |

- **Что убрано:** правый док (Старт, файлы, терминал, браузер, журнал, инструменты) и плавающая
  панель сеанса. `localStorage["dsh-aurora:rightbar"]="on"` возвращает док,
  `"dsh-aurora:session-panel"="on"` — панель сеанса, `"dsh-aurora:off"="1"` выключает слой.
- **Что вместо:** `Ctrl+K` / `⌘K` — новая сессия, вложения из рабочей области, навыки, инструменты,
  плагины, тема, настройки, поиск сеансов по названию (и по содержимому, если в DSH включён
  полнотекстовый индекс). Кнопка «Команды» есть в шапке и на экране новой сессии.
- **Как выглядит:** изумрудный акцент, сегментированные вкладки, композер с кольцом фокуса,
  читаемая типографика Markdown, `prefers-reduced-motion`, цели 44 px; 390–1440 без overflow.

---

## Безопасность

- **Guardrails** — hooks `tools/pre-execute`, `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent`: блокируют `rm -rf /`, `git push --force`, `DROP DATABASE`, `TRUNCATE`, запись в `.env`, `.ssh`, credentials.
- **MCP** — trust только вручную, секреты отдельно от конфига.
- **Marketplace** — SHA-256, HTTPS, 5 MB, path traversal check, backup.
- **Worktrees** — изоляция веток; merge только чистой ветки.
- **Sandbox** — Job Objects; файловая/сетевая изоляция не заявляется.
- **Данные** — `.dsh/` в проекте; транскрипты `0600`; PII и секреты не попадают в board.

![Права: жёсткие правила, защищённые пути и пресеты DSH](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-guardrails/screenshots/permissions-1440.png)

*Настройки → Права: эффективные правила, защищённые пути и статус hooks.*

---

## Нулевая настройка

После установки и перезапуска всё уже включено:

| Что | Как работает по умолчанию |
|---|---|
| Навыки | 38 навыков копируются в `~/.dsh/skills` при первом запуске; правки пользователя не перезаписываются. |
| Роли и пресеты | 14 ролей и 7 пресетов появляются в `.dsh/agents/` и `.dsh/teams/`; недостающие дописываются при обновлении. |
| Миссия качества | в веб-проекте создаётся автоматически на первом ходе (профиль `standard`). |
| Строгий UI-гейт | включён: правка UI-файлов не закроет ход без `audit matrix=full` и свежего `a11y` без serious. |
| Роутер | фазовый при наличии миссии, ключевой без неё; бюджет 6 000 токенов. |
| Guardrails | включены: опасные команды, `.env`, `.ssh`, ключи — deny/ask. |
| Память проекта | досье и журнал ведутся автоматически. |

Смягчить или выключить — одной правкой в `~/.dsh/kit.settings.json`:

```json
{
  "quality": { "enabled": true, "profile": "fast", "autoStart": false },
  "researchFirst": true,
  "swarm": { "enabled": true, "threshold": 3, "maxAgents": 4 }
}
```

`profile: "fast"` — три гейта вместо четырнадцати; `autoStart: false` — миссия только вручную; `quality.enabled: false` — гейт и автостарт выключены.

---

## Диагностика и замеры

Три команды закрывают вопрос «что сломано и что изменится»:

```text
/kit doctor   # окружение, профиль, навыки, MCP, диск
/kit plan     # что будет сделано при установке/обновлении, без записи
/kit tune     # замеры: каталог навыков, загрузки, MCP, диск
```

Числа без метода — украшение. В [docs/MEASURED.md](docs/MEASURED.md) каждая метрика (каталог навыков, самое тяжёлое ядро, размер tarball) записана с командой, датой и машиной; сырые данные — [docs/measured.json](docs/measured.json). `npm run measure` обновляет замеры, `npm run check:release` не даёт выпустить версию с дрейфом в README/README.en/CHANGELOG/measured.

---

## Проверки

```powershell
npm test                          # включает diagnostics/onboarding/consistency
npm run skills:check              # ядро навыка ≤ 6 000 токенов
npm run build:baseline            # база версий навыков: git-теги + опубликованные версии npm
npm run measure -- --check        # замеры соответствуют версии
npm run check:release             # версии совпадают во всех документах
node tools/e2e-smoke.mjs
node tools/e2e-http.mjs
```

`npm test` включает pipeline, remote_ops, i18n, autopilot, browser QA (20 действий), UI gate, агентов, research, MCP, GitHub review, worktrees, transcripts, swarm, board, guardrails. Browser QA проверяет `matrix=full` (390×844, 844×390, 768×1024, 1024×768, 1440×900), overflow, console, markup, a11y и perf.

---

## Совместимость и ограничения

- DSH `0.2.x–0.3.x`; проверено на `0.2.2-rc.1`–`0.2.2-rc.3` (2.39–2.40) и `0.3.0-rc.1`/`0.3.0-rc.2` (2.43.0), Windows 11.
- Node.js `>=20`; без внешних runtime-зависимостей и телеметрии.
- npm-версии immutable: обновление только новой версией.
- `sandbox_run` — Job Objects; это process containment, не filesystem/network isolation.
- MCP по умолчанию `trusted:false`: процессы не запускаются без явного trust.

---

## Документация

- [CHANGELOG.md](CHANGELOG.md)
- [docs/TEST-2.39.6.md](docs/TEST-2.39.6.md)
- [docs/TEST-2.38.0.md](docs/TEST-2.38.0.md)
- [docs/TEST-2.37.0.md](docs/TEST-2.37.0.md)
- [docs/TEST-2.34.1.md](docs/TEST-2.34.1.md)
- [docs/TEST-2.34.0.md](docs/TEST-2.34.0.md)
- [docs/TEST-2.33.0.md](docs/TEST-2.33.0.md)
- [docs/TEST-2.32.0.md](docs/TEST-2.32.0.md)
- [docs/TEST-2.31.0.md](docs/TEST-2.31.0.md)
- [docs/TEST-2.30.0.md](docs/TEST-2.30.0.md)
- [docs/MEASURED.md](docs/MEASURED.md)
- [README.en.md](README.en.md)
- [docs/AGENT-HARNESS.md](docs/AGENT-HARNESS.md)
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)
- [docs/REMOTE-MARKETPLACE.md](docs/REMOTE-MARKETPLACE.md)
- [docs/VSCODE-EXTENSION.md](docs/VSCODE-EXTENSION.md)
- [docs/UPGRADING.md](docs/UPGRADING.md)
- [docs/ROADMAP-3.0.md](docs/ROADMAP-3.0.md)
- [plugins/dsh-quality-pipeline/README.md](plugins/dsh-quality-pipeline/README.md)
- [plugins/dsh-remote-ops/README.md](plugins/dsh-remote-ops/README.md)
- [plugins/dsh-i18n/README.md](plugins/dsh-i18n/README.md)

---

## Лицензия

MIT. Сделано для DeepSeek Harness; без внешних зависимостей и телеметрии.

**2.39.6** · 21 плагин · 38 навыков · 14 ролей · 7 пресетов · 14 гейтов · Windows 11 · DSH 0.2.x
