## 2.41.1 (2026-12-11)

**browser_qa: холодный первый переход на страницу больше не роняет Windows CI.**

- Бюджет первой команды `Page.navigate` поднят с 15 до 30 секунд (общий бюджет страницы по-прежнему
  задаёт вызывающий код). На Windows CI (Node 22) первый переход после старта Chrome иногда не
  укладывался в 15 секунд и тест `browser-qa-extras` падал с `CDP timeout: Page.navigate`.
- Остальное — как в 2.41.0: панель «Инструменты» в зоне «Старт», 11 инструментов со статусом,
  ru/en/zh, светлая/тёмная темы, fallback-меню. Набор kit снова зелёный на Windows (Node 22 и 24)
  и локально (55/55 шагов).
- Версия пакета 2.41.1.

## 2.41.0 (2026-12-11)

**Панель «Инструменты» в зоне «Старт»: видно, что установлено и как этим пользоваться.**

- Новый плагин **`dsh-tools-hub`** добавляет карточку «Инструменты DSH» в «Старт» — такую же, как у встроенных
  Файлов/Терминала/Браузера: иконка, название, описание и счётчик. Карточка открывает вкладку правого дока
  с хабом всех инструментов kit.
- **11 инструментов с живым статусом** (MCP, права, агенты, интеграции, токены, память проекта, навыки,
  сессии, качество, браузер, профиль): что настроено, где это лежит в DSH и какой командой открывается.
  Раскрытие строки показывает факты (глобально/проект, записи, сессии) и действие: копируемая команда,
  путь в настройках или кнопка «Открыть» для живого интерфейса.
- **Fallback без приватных API**: если реестр вкладок правого дока недоступен, хаб открывается из
  «Дополнительных инструментов» и кнопкой в панели композера — оверлеем. Режим можно зафиксировать
  через `localStorage["dsh-tools-hub:mode"] = "menu"` для отладки.
- **Локализация**: русский, английский и китайский полностью; остальные локали DSH пока используют
  английский словарь. Язык берётся из общей настройки и переключается на лету.
- **Темы и доступность**: только токены `--dsw-alias-*`, светлая/тёмная темы, видимый focus,
  `aria-expanded`/`aria-controls`, тап-таргеты ≥24 px, `prefers-reduced-motion`.
- **Кросс-платформенность**: это Web-клиент, OS-веток нет; на Windows/macOS/Linux совпадает всё, кроме
  подписи платформы в шапке. Проверено в Chromium на изолированном профиле `dsh web` на 1440/1024/768/390 px,
  плюс unit-тесты в общем наборе kit.
- Версия пакета 2.41.0.

## 2.40.2 (2026-12-10)

**Долгий старт браузера больше не роняет browser_qa на холодной машине.**

- `browser_qa`: бюджет запуска Chrome поднят с 15 до 30 секунд (`withSession`/`launchTimeoutMs`).
  На CI и на медленных Windows-машинах первый старт Chrome иногда не успевал отдать
  `DevToolsActivePort` за 15 секунд — все действия browser_qa падали с «did not expose a DevTools port».
- Тест Chrome-smoke повторяет запуск один раз с бюджетом 40 секунд; если Chrome в hosted-CI
  окружении так и не поднялся, тест пишет SKIP (это проблема раннера, а не набора), на Windows-матрице
  и локально браузерная проверка продолжает выполняться.
- Версия пакета 2.40.2; остальное содержимое совпадает с 2.40.1 (кроссплатформенные установщики,
  snap-профиль Chromium, MCP/quality-фиксы, UTF-8 в PowerShell 5.1).

## 2.40.1 (2026-12-10)

**Кроссплатформенность: Linux и macOS получают поддержку, разбор 23 дефектов аудита.**

- **browser_qa снова работает на Linux (P0).** Профиль Chromium создаётся в `~/Snap/chromium/dsh-browser-qa`
  (переопределяется `DSH_BROWSER_QA_TMP`): snap-Chromium не видит `/tmp`, и любой вызов падал с
  «Chrome did not expose a DevTools port». Локально проверено: `probeChrome` на `/usr/bin/chromium-browser`
  и `/snap/bin/chromium` — OK за ~6 с. Chromium запускается в отдельной группе процессов, поэтому exit-guard
  больше не оставляет десятки процессов после каждого вызова.
- **Установка, диагностика и удаление на Linux/macOS.** Новые `install.sh`, `doctor.sh`, `uninstall.sh` и
  `tools/{install,doctor,kit-env,uninstall}.mjs` — без PowerShell, с поиском встроенного Node из DSH
  (пути Linux, macOS, Windows). `install.ps1`/`doctor.ps1` делегируют им, если PowerShell-версия
  `tools/kit-env.ps1` недоступна (её не было в npm-пакете — установка из npm падала всегда).
- **`/kit doctor` видит CLI dsh на Linux/macOS.** Добавлены POSIX-кандидаты (`/opt/DeepSeek Harness/...`,
  `/usr/local/bin/dsh`, `~/.local/bin/dsh`, macOS-бандл) вместо `LOCALAPPDATA`-фолбэка; `browser` в
  отчёте находит `/snap/bin/chromium`, `/usr/bin/chromium*`, flatpak и macOS-приложения.
- **MCP-каталог запускается на любой ОС.** Пресеты `npx` собираются по платформе: `cmd.exe /d /s /c npx`
  на Windows, `npx` на POSIX (раньше на Linux/macOS было `spawn cmd ENOENT`).
- **`quality_gate accept/release` на Windows.** Токенизатор не съедает `\` в путях (`C:\projects`),
  `.cmd`-шимзы (`npm`, `pnpm`, `npx`) запускаются через ComSpec; команды с shell-метасимволами
  по-прежнему отвергаются.
- **PowerShell 5.1 и кириллица.** Профильные манифесты читаются как UTF-8
  (`[System.IO.File]::ReadAllText`), поэтому `C:\Users\Иван\...` больше не превращается в мусор при
  установке/удалении/диагностике.
- **Публикация.** В `files` добавлены `*.sh`, `tools/*.mjs`, `tools/*.ps1`; `engines.node` — `>=22`
  (фактическое требование WebSocket/zstd). Тест кросс-платформенного слоя: `npm run test:crossplatform`.

## 2.40.0 (2026-12-09)

**Доработки по анализу 147 чатов: роли, потерянные ошибки, поиск по чатам и безопасные обновления.**

- **Миграция ролей:** kit обновляет существующие `.dsh/agents/*.md`, а не только создаёт отсутствующие; добавляет недостающие инструменты (`skill`, `read_image`, `web_fetch`, `browser_qa`, `glob`, `grep`, `pwsh`, `list_agents`), сохраняет пользовательские правки и делает бэкап. Новые команды: `/kit roles`, `/kit roles --fix`; `kit_role_version` в frontmatter. В истории 108 ошибок allowlist.
- **Lossless JSON в browser_qa:** рекурсивная нормализация результата (NaN/Infinity/undefined), исправляет 6 ошибок «value is not lossless JSON». Новые действия `visual` (текстовый visual-brief) и `rules` (список правил дизайна).
- **Новый плагин `dsh-session-insights`:** `session_insights` с `search`/`digest`/`list` по локальным сессиям; redaction токенов и домашних путей; host-only.
- **Безопасное обновление:** `/kit update` (план) и `tools/update.mjs` (apply) — бэкап профиля, безопасное отцепление junction, проверка версии, откат; отказ при запущенном DSH.
- **Checkpoint без git:** файловый снимок в `~/.dsh/checkpoints/<hash>/<id>/`, restore без удаления новых файлов, retention 20.
- **`/kit doctor`:** проверка корней зарегистрированных проектов; предупреждение `project-root-missing`.
- **`guardrails action=explain`:** команда/путь → сработавшие правила, severity и безопасный обход без `DSH_GUARDRAILS=off`.
- **`/mcp add <id> <command> [args...]` и `/mcp remove <id>`:** локальный MCP-сервер без каталога, `enabled=false/trusted=false` по умолчанию.
- 22 плагина, 38 навыков; 8 новых тестовых шагов (роли, lossless, session insights, non-git checkpoints, update, project roots, explain, MCP add).

## 2.39.6 (2026-12-05)

**Проверка архива больше не рвёт соединение.**

- inspect теперь фоновый job, как export/import.
- manifest.json пишется первым в архив: проверка нового архива не сканирует все 4+ ГБ.
- Для старого архива (manifest в конце) проверка идёт в фоне, UI не получает Failed to fetch.
- Плагин 1.4.6; worker-тест: export → inspect → import.

## 2.39.5 (2026-12-05)

**EPERM при удалении staging больше не валит экспорт.**

- Причина: Defender/OneDrive кратковременно держит файл в `%TEMP%\dsh-transfer-stage-*`; `fs.rmSync` падал с `EPERM` уже **после** записи архива.
- Теперь очистка: `maxRetries: 8`, `retryDelay: 250`, ошибка очистки **не фатальна** — архив остаётся, экспорт завершается.
- То же для временных папок inspect/import.
- Плагин 1.4.5.

## 2.39.4 (2026-12-05)

**Долгий экспорт/импорт вынесен из RPC.**

- `export` и `import` теперь запускают **фоновый worker-процесс** и сразу возвращают `jobId`; UI опрашивает `job`.
- Это убирает `Failed to fetch`/`signal timed out`: HTTP-соединение больше не держится минуты.
- Worker пишет статус в `~/.dsh/profile-transfer-jobs/<id>.json`; при ошибке UI её получает.
- Импорт после worker’а сам вызывает `install`, если нужен pnpm.
- Плагин 1.4.4; добавлен `profile-transfer-worker-tests` (фоновый export → import).
- 46 шагов тестов.

## 2.39.3 (2026-12-05)

**Экспорт и импорт больше не обрываются по таймауту.**

- Клиентский RPC-таймаут для `export` и `import` увеличен с 3 минут до 6 часов: 10+ ГБ архив физически не успевает за 180 с.
- Остальные вызовы (`options`, `inspect`, `reveal`) остаются с коротким таймаутом.
- Плагин 1.4.3.
- Проверка импорта: 53 transfer-теста, включая экспорт → inspect → apply → backup.

## 2.39.2 (2026-12-05)

**Картинка на странице npm.**

- Hero README переведён с `unpkg.com` на `cdn.jsdelivr.net/npm/dsh-desktop-kit@…`, потому что unpkg отдавал 404 для свежей версии, а npm-страница показывала сломанное изображение.
- `check-release-consistency` принимает jsDelivr или unpkg, но требует точную версию.
- Плагин 1.4.2.

## 2.39.1 (2026-12-05)

**Перенос: исправления по живому UI.**

- **`D:\` больше не падает с EPERM:** существующая папка назначения (включая корень диска) не пересоздаётся через `mkdir`.
- **Убраны дублирующие карточки режимов** «Профиль и окружение» / «Проекты и код»: один список групп, один набор галочек, «Выбрать всё»/«Снять всё».
- **Память разведена:** `memory/` — журнал сессий и окружение; `projects-memory/` — досье проектов; подписи объясняют разницу.
- **Временная папка импорта** создаётся рядом с архивом, при EPERM — в системном temp.
- Плагин 1.4.1.

## 2.39.0 (2026-12-05)

**Полный перенос DSH на другую машину без лимитов.**

- **Все группы по умолчанию:** профиль, локальные плагины, рабочая область, папки проектов, навыки, память, projects-memory, сессии, вложения, секреты, глобальные конфиги. Кнопки «Выбрать всё»/«Снять всё».
- **Убраны лимиты** 1 ГБ и 250 000 файлов. Экспорт пишет `.tar.gz` потоково через системный `tar`, staging — hardlink’и; архив больше не собирается в памяти.
- **Импорт потоковый:** `inspectBundle` читает только manifest, `applyBundle` распаковывает во временную папку рядом с архивом и восстанавливает файлы по одному.
- **Проектная память** больше не скрыта в полном режиме.
- **Исключения:** `node_modules`, `.git`, `pgruntime`, `tmp`, кэши — это не пользовательские данные.
- **Тесты:** 53 проверки transfer, включая «всё выбрано по умолчанию» и bootstrap в manifest.

## 2.38.1 (2026-12-04)

**Доступность демо-кита и честный a11y-аудит.**

- **Модалка на `inert`** — закрытый диалог в демо-ките больше не держит фокусируемые кнопки в блоке с `aria-hidden`: `skills/wow-design/assets/kit/showcase.html` и `kit.js` используют `inert` (открытие атрибут снимает, закрытие возвращает). Статическая проверка `aria-hidden-focusable` больше не даёт ложный serious на скрытом диалоге.
- **`browser_qa` a11y точнее** — `aria-hidden` в неотрисованном блоке (`display:none`/`visibility:hidden`, `checkVisibility`) не считается нарушением; в текстовом отчёте FAIL печатается только для клавиатурного фокуса без видимого индикатора, а не для программного.
- **Регрессионный тест** — `tools/browser-qa-extras-tests.mjs`: невидимый dialog не репортится, а видимый `aria-hidden` с кнопкой — репортится.
- **Проверки** — audit matrix=full: overflow 0/5, console 0, markup 0; a11y: serious 0, невидимый фокус 0; interact: открытие и закрытие модалки — PASS.

## 2.38.0 (2026-12-03)

**Скиллы приходят из релиза, а не из «пользовательских».**

- **ComfyUI по умолчанию** — autopilot отправляет запросы про картинки в `visual-studio`; `content-writing`, `skills-router` и `visual-studio` знают локальный ComfyUI первым маршрутом. Тест: `tools/autopilot-route-tests.mjs`.
- **Heal старых установок** — `skills-sync` сверяет копию со всеми выпущенными версиями (`skills-baseline.json`) и provenance-marker: кит-копия обновляется с бэкапом в `.dsh-kit-backups/skills/`, пользовательская правка остаётся нетронутой.
- **`build:baseline`** — `tools/build-baseline.mjs` собирает baseline по версиям, чтобы копия из любого релиза узнавалась, а не оставалась «пользовательской» навсегда.
- **Release consistency gate** — `tools/check-release-consistency.mjs` в `npm test`: версии в package/README/CHANGELOG/measured/manifest и хеши скиллов сверяются до упаковки.
- **CRLF-фикс** — `hashSkillDir` хеширует текст с LF и оставляет байты бинарных файлов, `hashSkillDirRaw` узнаёт копии, установленные до фикса. Windows-чекаут с `core.autocrlf=true` больше не даёт ложный дрейф в релизном гейте и ложную «пользовательскую правку» в sync.
- **Манифест и baseline 2.38.0** пересобраны на EOL-независимых хешах: 21 плагин, 38 навыков.

## 2.37.0 (2026-12-02)

**Поиск, UI и релиз: меньше переделок, меньше ожидания.**

- **Source packs** — `tools/source-packs.mjs`: gov/law/med/stats/science, официальные домены, 3–6 запросов, без дублей.
- **Search eval** — `tools/data/search-eval.json`: 5 тем с обязательным официальным доменом; проверка в `optimization-tests`.
- **UI preflight** — `tools/ui-lint.mjs`: focus, `!important`, spacing 4/8, hex-цвета, alt, lang.
- **Timing** — `tools/timing.mjs` + `.dsh/quality/timings.jsonl`.
- **Release queue** — `tools/release-queue.mjs`: 1–5 пунктов на релиз.
- **45 шагов** — optimization tests в runner.
- **Hero 2.37** — `docs/images/hero-2.37.png`.

## 2.36.0 (2026-12-02)

**Fast lane: скорость без потери качества.**

- **`fast-lane`** — глобальный навык: fan-out/pipeline/jury/verifier, write-scopes, кеш, release train, model routing, метрики.
- **Параллельный test runner** — `node tools/run-tests.mjs --parallel`: 24 независимых шага в 4 потока, 20 интеграционных последовательно. Замер: 44/44, 96 с против 111 с последовательно.
- **`--profile=fast`** — быстрый цикл integrations + smoke + skills-sync + editorial + release consistency; полный прогон перед релизом.
- **`npm test` по умолчанию параллельный**; `test:parallel`/`test:serial` — явные режимы.
- **Release train** — 3–5 изменений на релиз, npm в фоне, docs/client/measure параллельно, один рестарт.
- **Editorial fast lane** — `editorial-pipeline/references/parallel.md`: 4–7 агентов, write-scopes, workflow-скрипт.
- **Hero 2.36** — `docs/images/hero-2.36.png`, 2400×1260.

## 2.35.0 (2026-12-02)

**Редакция и визуал: два новых навыка + локальный генератор обложек.**

- **`editorial-pipeline`:** бриф, стиль-карта по 3–5 референсам, факт-таблица, черновик, факт-чек, редактура, юр/этика, SEO, визуал, пакет сдачи. Режимы: статья, рассказ, обзор, отзыв, пресс-релиз, гос-пост.
- **`visual-studio`:** арт-направление, дизайн-маршрут без ИИ, API-генерация, локальный ComfyUI, провенанс, лицензии, QA. ИИ-картинка не выдаётся за документальное фото.
- **`tools/visual-studio.mjs`:** обложки/карточки editorial/dark/quote/stat, HTML → PNG через Chrome, `visual.json` (маршрут, лицензия, стоимость, AI=false), без сети.
- **Контент-гейты:** `fact-ledger`, `style`, `gov-public`, `delivery`; 118н/152-ФЗ/38-ФЗ, запрет выдуманных отзывов, ПДн и политической агитации.
- **Визуал-гейты:** 300px-читаемость, контраст, alt, форматы, провенанс, подпись ИИ.
- **Тесты:** `tools/editorial-tests.mjs` (навыки, manifest, HTML-обложка) добавлен в runner; 44 шага.
- **Hero 2.35:** `docs/images/hero-2.35.png`, 2400×1260, editorial-стиль.
- **Версия 2.35.0**, 37 навыков; `docs/analysis` по-прежнему исключён из npm.

## 2.34.1 (2026-12-02)

**Карточка плагина больше не показывает старую версию.**

- `package.json.description` очищен от semver: «DeepSeek Harness desktop kit» без «2.31.0». Версия берётся из `version`; описание в UI DSH и npm обновится после публикации 2.34.1.
- `check-release-consistency` теперь падает, если в `description` снова появится semver-строка — это ловит именно этот класс дрейфа.
- README hero пересобран как `docs/images/hero-2.34.1.png` (2400×1260, overflow 0, console 0), alt/H1/ссылки синхронизированы.
- Пакет: 545 файлов, tarball 2.34.1, `docs/analysis` исключён.

## 2.34.0 (2026-12-02)

**Надёжность: locks без гонки, test runner, release polling, atomic checkpoints, UI coverage.**

- **Locks:** атомарный захват `wx`, heartbeat 30 с, проверка PID, stale-lock takeover; release останавливает heartbeat. Тест: чужой owner, истёкший lock, повторный захват.
- **Test runner:** `npm test` → `node tools/run-tests.mjs`; шаги из `test:steps` запускаются напрямую через Node, без PowerShell-обёртки; точный failing step и exit code.
- **Release:** `tools/release.mjs --publish` ждёт появления версии в registry до 10 минут (`--wait-seconds`), различает published/still processing/staged; `verify-release` больше не запускается в окно асинхронной публикации.
- **Checkpoints:** snapshot в `<id>.tmp-*` → `rename`; скан файлов до 512 КБ через guardrails secret scanner, секретные файлы пропускаются; retention 20.
- **UI coverage:** `.dsh/quality/ui.json` со списком критических сценариев; strict-гейт требует отдельный passing `interact` на каждый сценарий, а не один любой.
- **Runtime:** снапшот ask/deny сохраняется в `~/.dsh/agent-extensions/runtime.json` (bounded, без текста команд); `loaded/persisted` в ответе.
- **Роли:** `max_turns`/`skills` уходят в prompt роли как advisory-бюджет; `isolation: worktree` автоматически создаёт worktree для одиночного запуска; контрактный тест парсинга/промпта.
- **Instruction validator:** сверка навыков с `skills/manifest.json` + пользовательские навыки из `DSH_HOME`; тест stale/valid.
- **Release consistency:** `skills/manifest.json` версия теперь проверяется вместе с package/README/CHANGELOG/measured.
- **Проверки:** полный набор 43 шага; guardrails 44 теста; UI gate, agent extensions, instructions, memory, quality, smoke.

## 2.33.0 (2026-12-02)

**Approval runtime, валидатор инструкций, health проекта и writer locks.**

- **`guardrails action=runtime`.** Consequence-классификатор (`read/write/external/destructive/credential`) и in-memory snapshot последних ask/deny: уровень риска, irreversible/external, режим, правило и fingerprint. Текст команды не хранится; DSH остаётся владельцем approval-карточки. Новые тесты: классификация, запись ask/deny, отсутствие команды в snapshot, runtime action.
- **Валидатор инструкций.** `validateProjectInstructions` находит битые `@import`, устаревшие навыки, дубли `AGENTS.md`/`CLAUDE.md` в корне и превышение размера; `<instructions-warning>` добавляется в проектный prompt; команда `/instructions` показывает отчёт. Тест на stale-skill/import-missing/valid-skill.
- **`project_memory action=health`.** Проверяет корень, git, `.dsh`, `.dsh/PROJECT.md`, AGENTS/CLAUDE, предупреждения автоскана и возраст скана. Результат — findings с уровнями; тест в memory suite.
- **Writer locks.** `lib/locks.js`: lock в `~/.dsh/agent-extensions/locks` с TTL 15 минут, owner/pid/heartbeat; второй writer получает отказ, чужой owner не снимает. `runProjectAgent` берёт lock для не-read-only роли и отпускает на success/failure/foreground-finally. Тесты конфликта/освобождения/списка.
- **Project OS dashboard.** `/doctor` и `/project health` показывают агентов, инструкции и их предупреждения, locks, quality-миссию, hooks и checkpoints; `/project health` — алиас.
- **Проверки:** `guardrails` 43 теста, `agent-extensions`, `instructions`, `memory`, `quality-pipeline`, `smoke` 3/3; полный набор — 43 шага, failed=0.
- **Не входит:** карты/OCR-toolchain; npm publish и GitHub release — отдельным шагом в конце.

## 2.32.0 (2026-12-02)

**Роли перестают падать на allowlist, UI-гейт проверяет поведение, checkpoint работает без git.**

- **Все 14 ролей получают `skill`.** Добавлены `read_image`, `web_fetch`, `list_agents` там, где они нужны; `disallowed_tools` проверяется в `checkChildTool` и запрещает инструмент даже при разрешающем allowlist. Это закрывает 107 ошибок `tool … не входит в allowlist` из аудита чатов.
- **UI-гейт v2.** В strict-профиле (`standard`/`turnkey`) недостаточно чистого `audit matrix=full`: обязательны `a11y` с `serious 0` и проходящий `interact`. Если сценария нет — гейт просит его; если сценарий упал — держит ход. Это закрывает дыру «зелёный audit, мёртвое меню».
- **Checkpoint без git.** `createCheckpoint` определяет git-репозиторий; для папки без git пишет файловый snapshot в `~/.dsh/agent-extensions/file-checkpoints`, `restoreCheckpoint` возвращает файлы и **не удаляет** созданные позже. Git-режим по-прежнему не двигает HEAD и пользовательский индекс.
- **`/quality start`.** Миссия качества создаётся вручную (`/quality start [задача]`), без миссии команда объясняет следующий шаг. Auto-start для веб-проектов сохранён.
- **Intake-first-pass.** Добавлена спецификация незнакомых задач (PDF/DOCX/фото/карты, «перечерти по образцу»): триаж, один раунд вопросов, brief freeze, source↔output verify, toolchain с установкой по необходимости. В релиз **не** входят OCR/PDF-библиотеки и картографический конвейер — это отдельная задача.
- **Тесты:** контракт 14 ролей (`skill` у всех, `read_image` у визуальных, `list_agents` у координатора), `disallowed_tools`, обязательный `interact` в UI-гейте, файловый checkpoint, восстановление без удаления новых файлов. Все шаги test-цепочки — OK; `npm run check:release` — OK.

## 2.31.0 (2026-12-01)

**Диагностика до изменений, измерения в доках.**

- **`/kit doctor`** — read-only диагностика: dsh/Node/git/gh, Chrome/Edge, диск, версия пакета и источник (link/npm), конфликты навыков, MCP без доверия, pinned `@deepseek-ai/*`; домашние пути в выводе заменяются на `%DSH_HOME%`.
- **`/kit plan`** — план установки/обновления до изменений: шаги, команды, что останется как есть; `--json` для машин; ничего не пишет. Отдельно помечает блокеры окружения.
- **`/kit tune`** — замеры: стоимость каталога навыков и самое тяжёлое ядро, загрузки skills за 30 дней из `.dsh/quality/skill-usage.jsonl`, MCP и диск. Пишет `~/.dsh/kit-tune.json`; `--apply` фиксирует замеры в `kit.settings.json` после бэкапа (поведение не меняется).
- **Интерактивная установка.** `install.ps1` без параметров (и `01-INSTALL.cmd`) показывает окружение и план и задаёт один вопрос; `-Plan` — только план, `-Plan -Json` — машинно-читаемо, `-Yes` — прежний неинтерактивный режим. `doctor.ps1 -Json` отдаёт те же данные для скриптов. Общий детект — `tools/kit-env.ps1`.
- **Измеряемые доки.** `npm run measure` пишет `docs/measured.json` и таблицу `docs/MEASURED.md` (плагины, навыки, токены каталога, самое тяжёлое ядро, docs, README, tarball, машина, дата). `npm run measure -- --check` проверяет актуальность.
- **Гейт консистентности версий.** `npm run check:release` сверяет `package.json`, H1 и hero-тег README.md/README.en.md, `docs/measured.json` и `CHANGELOG.md`; входит в `npm test`, поэтому `release` не соберёт артефакт с дрейфом версий. `verify-release.mjs` больше не хардкодит `2.23.17` — все проверки выводятся из аргумента версии.
- **English README.** `README.en.md` — компактная сводка для npm/GitHub; русский README остаётся каноничным, в шапке обоих — переключатель языков.
- **Windows PowerShell 5.1.** Все `.ps1` с кириллицей сохранены в UTF-8 с BOM, а `onboarding-tests.mjs` запускает их с `-ExecutionPolicy Bypass`: `install.ps1 -Plan -Json` и `doctor.ps1 -Json` работают на стандартной Windows 11 без изменения политики машины. Hero README обновлён на 2.31.
- **Тесты:** `tools/kit-diagnostics-tests.mjs` (окружение, план, tune, бэкап настроек), `tools/onboarding-tests.mjs` (`install.ps1 -Plan -Json` на временном `DSH_HOME`, проверка «ничего не записано»), `tools/check-release-consistency.mjs`.

## 2.30.0 (2026-11-29)

- **G1 требует «что берём».** Карточка референса без `take` не закрывает гейт: числа без решения — не исследование. Новое действие `browser_qa action=reference url=… take="…"` дописывает вывод в карточку и в миссию.
- **`quality_gate action=blockers`.** Кит сам сканирует проект и находит механические блокеры: нет `.dsh/hosts.json` (доступы), нет `docs/ia.md` (состав страниц), демо-текст/TODO в файлах, отсутствие политики обработки данных. Блокеры попадают в план с id, закрываются `action=blockers close=b1`; открытый P0 держит G2.
- **Старые навыки удалены из профиля** (`ui-craft`, `ui-design-system`, `visual-qa`) — каталог 35 навыков, манифест — источник истины.
- **README-витрина.** Новые hero, карта всех 21 плагина и схема миссии качества; 14 ролей, 7 пресетов, 18 действий `browser_qa`, реальные экраны MCP и прав; счётчики синхронизированы с манифестом.

## 2.29.0 (2026-11-29)

**Пре-ворк стал проверяемым, каталог навыков — короче.**

- **Продуктовый бриф (G0).** `quality_gate action=product` хранит в миссии пользователей и их задачи, список страниц, метрики успеха, ограничения и «вне рамок». G0 в профилях `standard`/`turnkey` без него не закрывается.
- **Карточки референсов с измерениями (G1).** `browser_qa action=benchmark urls=[…]` открывает референс, измеряет контейнер, h1/h2, паддинги, FCP/TTFB, делает PNG и пишет `.dsh/design/references.json` + карточки в миссию. G1 принимает только карточки с `metrics`.
- **Карта сайта и контента (G0).** `quality_gate action=ia pages=[{url,template,sections,content}]` пишет `docs/ia.md` и создаёт единицы работы с DoD из статуса контента (`ready|todo|move|photo`).
- **План как DAG (G2).** `quality_gate action=plan plan={steps:[{title,dependsOn,size}], risks:[…], blockers:[…]}`: G2 требует зависимости, 3+ риска с мерой и закрытые блокеры P0. Открытый P0 — стоп для сборки.
- **DoD единицы (G4).** Работу нельзя закрыть без собственных критериев проверки у единицы.
- **Лог решений.** `quality_gate action=decision decision="…"` дописывает ADR-lite в `.dsh/design/decisions.md` и в миссию.
- **Навыки: 38 → 35.** `ui-craft` и `ui-design-system` стали references навыка `design-system`, `visual-qa` — references `ui-batch`; роутер больше не предлагает удалённые имена.
- **Телеметрия навыков.** Загрузки `skill` пишутся в `.dsh/quality/skill-usage.jsonl`, решения роутера — в `route.jsonl`: видно, что советуется и что реально грузится.
- **Тесты:** pipeline 27 групп (продуктовый бриф, план/DAG/P0-блокер, IA→единицы, решения), extras 21 группа (benchmark).

## 2.27.0 (2026-11-29)

**Первый проход без «не того дизайна».** Направление и палитра теперь фиксируются до кода и проверяются до появления на страницах.

- **Арт-бриф и варианты направления.** `quality_gate action=brief` хранит палитру, шрифты, шкалу, ритм, радиусы, движение, тон и референсы в миссии. Гейт G3 для профилей `standard`/`turnkey` не закрывается без брифа; при триггере (профиль `turnkey`, задача про премиум/редизайн, первая страница в фазе `system`/`build`) нужны **2–3 варианта и явный выбор** — `action=brief choose=v2`. Мелкие правки остаются без вариантов.
- **`browser_qa action=tokens`.** Матрица контраста палитры по ролям имён (`--text`, `--bg`, `--surface`, `--accent`, `--border`, `--focus`) до вёрстки: пары ниже 4.5:1 для текста и 3:1 для крупного/границ валят проверку; отдельно предупреждение, если статусные цвета неразличимы при дейтеранопии. Норма — WCAG 2.2, APCA — черновик WCAG 3 (справочно).
- **`browser_qa action=consistency urls=[…]`.** Одна таблица по нескольким страницам: ширина контейнера, h1/h2, паддинги секций; выброс >15 % от медианы — FAIL. Закрывает «сделай по ширине как главная».
- **`browser_qa action=content`.** Демо-текст («Пример отзыва», lorem, TODO), пустые секции, дубли заголовков, изображения-заглушки, разброс пропорций фото, отсутствие `width/height` и `loading=lazy`.
- **`browser_qa action=states`.** Проверка, что hover/focus/disabled **реально меняют** стиль (включая outline), и что переход не длиннее 250 мс; «рябь» и мёртвые состояния видны как числа.
- **Типографика в `design`.** Длина строки в `ch` (норма 45–75), отношение line-height (1.4–1.7), число семейств (≤2) и весов.
- **`browser_qa action=rule`.** Правка владельца одной командой дописывается в `.dsh/rules/design.md` (с дедупликацией) и попадает в промпт как `always: true`.
- **`browser_qa action=report`.** Собирает audit matrix=full, a11y, design, content и tokens в `docs/design-qa.md`: таблица вердиктов, скриншоты по вьюпортам, список «что чинить».
- **Тесты:** `browser-qa-extras-tests` 20 групп (tokens, content, states, consistency, rule, report на локальном HTTP-фикстуре) и `quality-pipeline-tests` 25 групп (бриф, триггер вариантов, G3-гейт).

## 2.26.0 (2026-11-29)

**Релизы, удалённые хосты и переводы — по разбору 92 чатов NEXUM-CORE** (173 МБ логов, 881 ход человека, 2 539 вызовов `ssh`/`scp`, 53 чата переводов; отчёт — `docs/PROPOSAL-NEXUM-FINDINGS.md`).

- **`remote_ops` (новый плагин, 20-й).** Типизированные `ssh`/`scp`: профили в `.dsh/hosts.json` (host/user/key/root, без паролей), `run` по argv без shell, `dry-run`, обязательный `confirm` для деструктивных команд, `sync` по sha256 (копирует только изменённое), `state`/`diff` — сверка версий, git HEAD, ключей `.env` и канала обновлений между локалью, демо и продом (класс «предпросмотр ВАУ / прод ФУ»), `logs` — journalctl. Каждый вызов пишется в evidence и годится для гейта G13.
- **`i18n_sync` (новый плагин, 21-й).** `coverage` — ключи, используемые в Blade/PHP/JS, но отсутствующие в словаре, и «сироты»; `diff` — missing/extra/untranslated/placeholder-mismatch по нескольким локалям; `plan` — порции по 120 ключей и JSON для перевода; `apply` — запись с проверкой плейсхолдеров (`:count`, `{name}`, `%s`), отказом от пустых и неизвестных ключей и `.bak`-копией; `check` — проверка локали и RTL-эвристика для арабского.
- **`browser_qa` +2 действия.** `locate` — по видимому тексту находит элемент: селектор, rect, computed padding/margin/шрифт, расстояния до соседей и PNG-кроп (закрывает «вот этот блок» и «убрал не ту линию»). `compare` — baseline-скриншот и пиксельный дифф с картой изменений (`diff-*.png`), порог 0.2 %, ловит регрессию в соседнем блоке.
- **Гейт G13 «Релиз».** Шаги релиза — данные миссии (`release=[{title,command}] `), `quality_gate action=release run=true` прогоняет их без shell и закрывает G13 только при всех PASS. Профиль `turnkey` без релиза в `handoff` не пускает. Навык `release-pipeline` — 10 шагов CMS с подписанными пакетами и ловушками.
- **Стоп-условие после двух неудач.** `failGate` считает попытки; на второй возвращает `escalate` и требование сменить подход вместо третьего круга.
- **Роли и пресеты.** `release-ops` (сборка/подпись/выкатка/откат) и `demo-watch` (демо-стенд, следы демо на проде) — теперь 14 ролей; пресет `ops` (`release-ops` + `demo-watch` + `cms-ops` + `verifier`). Скаффолд пишет `.dsh/rules/design.md` (правила отступов, ширины, плиток и иконок) как `always: true`.
- **Рецепты приёмки** в навыке `web-build`: форма с заявкой, отзывы, оплата — DoD-шкала «капча → серверная валидация → БД → админка → модерация → пустое состояние → согласие 152-ФЗ».
- **Подсказка раскладки.** Если в сообщении нет кириллицы, а QWERTY→ЙЦУКЕН даёт осмысленный русский текст, автопилот добавляет `<layout-hint>` с расшифровкой и не выполняет вслепую.
- **Тесты.** `tools/remote-ops-tests.mjs` (9 групп), `tools/i18n-tests.mjs` (12), обновлены pipeline (22 группы, включая G13 и эскалацию), browser-qa (14) и agent-extensions (14 ролей, `ops`, `design.md`).

## 2.25.0 (2026-11-29)

> Версии 2.24.0 и 2.24.1 уже опубликованы в npm из другой копии репозитория, поэтому релиз с конвейером качества получил номер 2.25.0: публикация 2.24.0 невозможна (immutable), а номер должен соответствовать содержимому. Перед публикацией сверьте 2.24.x из другой копии с этим деревом.

**Конвейер качества вместо набора подсказок.** Релиз собран по разбору реальной сессии, где премиальный сайт делался 156 ходов и 5 часов: `skill` вызывался 2 раза, рой — 1 раз, «готово» звучало раньше доказательств, а зелёный `browser_qa` совпал с неработающим меню. Подробности и план — `docs/PROPOSAL-2.25-quality-pipeline.md`.

- **Новый плагин `dsh-quality-pipeline` (19-й).** `quality_gate` + `.dsh/quality/mission.json`: тип работы, профиль (`fast` | `standard` | `turnkey`), фазы `research → plan → system → build → verify → fix → handoff`, гейты G0..G12, единицы работы, `acceptance` с командами и evidence-лог (`evidence.jsonl`). Гейт проходит только с доказательством ≥12 символов; переход фазы закрыт, пока не зелёные обязательные гейты; `handoff` дополнительно требует PASS приёмки; `unit ... done` — только когда его unit-scoped гейты (G4/G5/G6) закрыты. Команды `/quality status|next|accept`. Двухстрочный `<quality-state>` в промпте заменяет повторное чтение плана.
- **`browser_qa` 2.24 — четыре новых действия.** `interact`: сценарий `click/fill/press/wait/expect/eval/shot/reload` в одном вьюпорте; клик падает, если элемент перекрыт (`elementFromPoint`), выключен или невидим — это закрывает класс «зелёный аудит при мёртвом меню». `a11y`: доступные имена, label у полей, порядок заголовков, дубли `id`, `aria-hidden` с фокусируемым, зум-лок, контраст по вычисленным стилям, тап-таргеты (24 px AA, 44 px — advisory), видимость фокуса и его перекрытие (`:focus-visible` + `elementFromPoint`). `perf`: TTFB/FCP/LCP/CLS/INP, запросы, байты и вердикт против бюджета web.dev (2500 мс / 200 мс / 0.1). `probe`: обход same-origin ссылок (404/410, пустые `href`, разделы без ссылок). Всё по-прежнему без Playwright и без npm-зависимостей.
- **Строгий UI-гейт.** При миссии `standard`/`turnkey` чистого `audit matrix=full` уже недостаточно: нужен свежий `a11y` без serious, а любой упавший `interact` после правки держит ход открытым. Новая UI-правка инвалидирует предыдущие доказательства (`clean=false`), поэтому «старый зелёный отчёт» больше не закрывает ход.
- **Роли и рой.** Новые роли `ui-critic`, `a11y`, `cms-ops` (read-only) и `builder` (workspace-write, worktree). Read-only роли получили `browser_qa` — координатор роя больше не просит прогоны у родителя. Пресеты `web-accept` (визуал + a11y + CMS + верификатор + ревью) и `web-build` (писатель + критик + a11y + верификатор). Авто-рой предпочитает `web-accept` для UI-задач и `ui-critic`/`a11y` первыми в списке кандидатов. Роли дописываются в существующие проекты; opt-out — `.dsh/kit.json` → `disabledAgents`.
- **Фазовый роутер навыков.** `routeMessage` принимает миссию и стек: навыки фазы идут первыми, ключевые слова только дополняют; набор стабилен между ходами (регрессия `autopilot-route-tests`). Бюджет 6 000 токенов на ход, при этом главное ядро не выкидывается; стек определяется по файлам (`wp-config.php`, `composer.json`, `artisan`, `package.json`); выбранный набор пишется в `.dsh/quality/route.jsonl`. Без миссии поведение 2.23 сохраняется.
- **Пять новых навыков (36 всего).** `web-build` (hub-конвейер: миссия → референсы → два плана → система → сборка → проверки → приёмка), `design-system` (токены, шкала 4/8, ритм секций, слои z-index, состояния, диагностика отступов), `a11y-audit` (WCAG 2.2 AA: 2.5.8 = 24 px, 2.4.11, что не берёт axe), `cms-ops` (checksums, обновление по одному, почта/CF7/Flamingo, карта владения админкой), `legal-ru-web` (152-ФЗ, приказ Минздрава № 118н от 13.03.2025, 38-ФЗ ст. 24, приказ Минцифры № 953, ГОСТ Р 52872-2019). Все ядра в бюджете 6 000 токенов (`tools/skill-cost.mjs --check`).
- **Скаффолд проекта.** `PROJECT.md` теперь содержит «Инварианты» (один слой стилей на компонент, токены как единственный источник, штатные пункты админки не удаляются, форма не считается рабочей без проверки доставки) и «Карту владения» (что на сайте → файл → где правится в админке). Это прямой ответ на «где это правится» ×6 и троекратную перестройку меню из разобранной сессии.
- **Нулевая настройка.** Ничего не нужно включать руками: навыки копируются при установке, роли и пресеты создаются в первом проекте, а веб-проект получает миссию качества автоматически на первом ходе (`quality.autoStart`, профиль `standard`, acceptance собирается из `npm test` и `qa.mjs`, если они есть). Строгий UI-гейт включён по умолчанию и без миссии — через `quality.profile`, а не только через `mission.json`. Отключение: `quality: { "enabled": false }` или `"profile": "fast"` в `~/.dsh/kit.settings.json`. Автостарт не срабатывает в библиотеках, бэкенд-сервисах, домашней папке и в самом репозитории kit.
- **Тесты и CI.** Новые `tools/quality-pipeline-tests.mjs` (17 групп), `tools/autopilot-route-tests.mjs` (11), `tools/browser-qa-extras-tests.mjs` (8, с локальным HTTP-fixture и реальным Chrome). `ui-gate-tests` проверяет строгий режим и инвалидацию доказательств, `browser-qa-tests` — новый контракт `browser_qa`. Guardrails-тесты стали герметичными: живая политика `~/.dsh/guardrails.json` больше не меняет результат (на машине с `env-file: enabled=false` два теста падали). `kit-upgrade-tests` не хардкодит число плагинов. Полный `npm test` — зелёный.

## 2.24.1 (2026-11-23)

- **Пресет «Веб-разработчик» удалён** (публиковался из другой копии репозитория). `cordis.patch.yml` снова содержит только host-строку `dsh-desktop-kit`, `preset-webdev` не объявляется, `tools/preset-tests.mjs` и `docs/TEST-2.24.0.md` удалены, README/архитектура пресет не обещают. Сессии, сохранённые с пресетом `webdev`, переключите на `standard` или `cordis`; в профиле `desktop` `selectedDefault` возвращён на `cordis`.
- **Сохранено из 2.24.0:** глобальный web-quality контракт (2.23.28), `browser_qa audit matrix=full`, UI-гейт 4/4 ориентаций, навык `web-quality`, board lock 2.23.29. Отчёт — `docs/TEST-2.24.1.md`.

## 2.24.0 (2026-11-23)

- **Агент-пресет «Веб-разработчик»** (второй ряд `cordis.patch.yml`, `config.id: webdev`) с промптом-контрактом ~3,2 КБ: разведка до правок, ресёрч с источниками, 2–3 варианта, план с откатом, проверка скриншотами, финальная сводка с доказательствами.
- **Планка в промпте:** премиальный UI, overflow 0 на каждом вьюпорте, WCAG 2.2 AA, Core Web Vitals (LCP ≤2,5 с, INP ≤200 мс, CLS ≤0,1), SEO, безопасность.
- **Облегчённый набор инструментов пресета:** 17 дочерних плагинов без DSH-авторинга, plugin-manager, schedule и office; host-инструменты кита (`browser_qa`, `repo_map`, `project_memory`, `guardrails`, `checkpoint`, `research_ledger`) остаются.
- Пресет отменён в 2.24.1; идея «промпт как контракт» реализована в 2.25.0 через миссию и гейты.

## 2.23.29 (2026-11-22)

- **Board lock на Windows.** `withLock` считает конкуренцией не только `EEXIST`, но и `EPERM`/`EACCES`/`EBUSY` — windows-раннер отдаёт их, пока хендл ещё открыт, из-за чего `team-board-tests` изредка падал с `EPERM ... board.lock`. Добавлен джиттер 20–50 мс против синхронных ретраев всех воркеров и регрессионный тест с инъекцией `EPERM`.

## 2.23.28 (2026-11-22)

- **Web-quality contract (global).** Семь всегда-включённых правил в каждом промпте любого пресета и проекта: референс из реальных продуктов (2+ примера с датой и ссылкой), премиальная планка UI, адаптив во всех ориентациях (телефон и планшет, портрет и ландшафт), отдельная проверка overflow на каждом вьюпорте, типографика и подсказки, цикл тест → фикс → тест.
- **`browser_qa` matrix.** `audit matrix=full` проверяет 390×844, 844×390, 768×1024, 1024×768, 1440×900; `viewports` задаёт свои пары; в отчёте метка устройства у каждого вьюпорта, строка `Покрытие:` и `matrix: полная / НЕ ПОЛНАЯ`; 320 px зафиксирован как пол WCAG 1.4.10.
- **UI gate.** После правок UI-файлов `agent/turn-stopping` не закрывает ход без чистого `browser_qa audit` (до 4 напоминаний); чистый, но «десктопный» аудит тоже не закрывает — нужны 4/4 ориентации, иначе steer с `matrix=full`.
- **Новый навык `web-quality`** (31 навык), автопилот направляет к нему запросы про адаптив и overflow.
- **CI green.** `kit-upgrade-tests` читает число навыков из `skills/manifest.json`; `worktrees-tests` сравнивает realpath, чтобы 8.3-путь `RUNNER~1` не ломал прогон на windows-раннере.

## 2.23.27 (2026-11-13)

- **DSH 0.2.2-rc.3 compatibility.** `ctx.subagents` no longer exposes `list()`, and `startActivation()` now takes a flat spec (`parent`, `prompt`, `signal`, `cwd`, `agentOptions`) instead of the nested `request` object. On rc.3 every `project_agent` call failed with `no subagent provider is registered`, and the project-memory curator failed silently. Both call sites now probe `getProvider("spawn"|"fork"|"subagent-spawn-in-process")` and build either spec shape, so rc.1/rc.2 compositions keep working.
- **Tests:** `tools/rc3-compat-tests.mjs` mounts `runProjectAgent` against a mocked rc.3 service (no `list()`, flat activation spec, `agentOptions.model` forwarded) and `tools/team-messages-tests.mjs` now also exercises the registered `team_message` tool through `apply(ctx)` (regression for the 2.23.24 `ctx` fix).
- **Background transcripts on rc.3.** The live child session is captured before settlement, so a completed background run writes `.dsh/agents/transcripts/<run>.json`; rc.3 disposes the session before the result settles, which previously left completed runs without a transcript (canceled runs worked).
- **Auto-swarm precision.** A bare Russian "и" no longer counts as "several areas": a short one-metric request stays a single agent instead of paying for a team; explicit "плюс/также" still counts. Covered by `tools/swarm-tests.mjs`.
- **Docs:** compatibility matrix and report `docs/TEST-2.23.27.md`; the `2.23.24–2.23.26` sources (previously only on npm) are now in this repository: MCP auto-start, MCP/integrations output contracts, team_message `ctx` fix and board relay, scaffolded tester `pwsh`, `findDshDir` hardening.

## 2.23.26 (2026-11-13)

- **Scaffolded tester role:** the kit template now includes `pwsh` (and grep/glob), so new projects get a Windows-capable tester instead of the stale `bash`-only list.
- **`findDshDir` hardened:** `~/.dsh` is never treated as a project root, so a session whose cwd sits inside the user profile no longer scaffolds agents/board into the DSH home.
- **team_message relay hardening:** a live-delivered message whose board copy fails is reported as live with a note (no duplicate relay); relay text is capped at the board limit; a failed board relay surfaces both errors.
- **Tests:** scaffolded tester `pwsh`, `findDshDir` DSH_HOME, relay length cap, integrations output contract.

## 2.23.25 (2026-11-13)

- **team_message board relay:** when DSH cannot address the target live (siblings a lead cannot message, unknown parent, unavailable subagents service), the message is written to the shared board and the tool returns `via: "board"` with the reason instead of failing the turn.
- **Tests:** relay fallback for a missing run, self-target, missing service and DSH "not found".

## 2.23.24 (2026-11-13)

- **MCP auto-start fixed:** `~/.dsh` is no longer mistaken for a project when the app cwd sits inside the user profile, so global servers keep `scope=global, trusted=true`.
- **MCP tools register:** dynamic `mcp__*` definitions now declare the `output` contract, so connected servers appear in the tool list.
- **Integrations tools register:** `integration_status` and `sandbox_run` declare `output` too.
- **team_message fixed:** the tool receives the plugin `ctx` and no longer fails with `ctx is not defined`.
- **Tester role:** `.dsh/agents/tester.md` allowlist includes `pwsh` on Windows.
- **Tests:** MCP profile-cwd regression, output-contract assertions, team_message regression, current peak-guard smoke assertion.

## 2.23.21 (2026-11-13)

- **Critical fix:** восстановлен `const background = new Map()` в `agents.js`; auto-рой снова запускает фоновых агентов, а не падает с `background is not defined`.
- **Peak Guard:** один composer-card, без дублирующего overlay.
- **Routing:** flash по умолчанию, pro только вручную.

## 2.23.20 (2026-11-13)

- **Peak Guard:** убран дублирующий `shell.overlay` toast; остаётся один премиальный composer-card с schedule/dismiss. Header badge остаётся компактным статусом.
- **Причина:** PeakCard и PeakToast регистрировались одновременно, поэтому появлялись два окна.
- **Quality config:** в рабочем проекте threshold 2, maxAgents 6; flash по умолчанию, pro вручную.

## 2.23.19 (2026-11-13)

- **Flash по умолчанию.** Все роли стартуют на `deepseek-flash` с high effort; pro не подставляется автоматически.
- **Pro только вручную.** `model: deepseek-v4-pro` в роли или `project_agent ... model=deepseek-v4-pro`; если провайдер отклоняет pro, запуск повторяется на flash.
- **Reason.** DSH-аккаунт с одним flash не мог запускать дочерних агентов с pro-default.
- **Tests.** default flash, explicit pro, fallback classifier.

## 2.23.18 (2026-11-13)

- **Russian routing:** чистые regex для research/critical/simple в `swarm.js`; русские задачи снова попадают в auto-swarm и effort routing.
- **Auto-swarm:** lead исключается до `maxAgents`; preset выбирается по research/audit, fallback не оставляет одного участника.
- **SSRF:** research-ledger блокирует private IPv6, CGNAT, IPv4-mapped и redirect на приватный адрес; DNS-проверка перед fetch.
- **MCP defaults:** `mcpBootstrap.trusted` по умолчанию `false`; trust только явно.
- **Tests:** русский routing, research preset, SSRF ranges, MCP default.

- **2.23.17 (2026-11-12):** MCP trust UI now updates optimistically; button becomes «Доверено» when trusted, and `kit.settings.json` mcpBootstrap is kept in sync with the host bootstrap state. README полностью переписан и приведён к 2.23.17.
- **2.23.16 (2026-11-12):** fix Settings → Agents save path — `settings.update` now has its own RPC route (HTTP 404 resolved); toggles in Kit controls persist.
- **2.23.15 (2026-11-12):** Worktrees UI no longer shows a red error for non-git workspaces; it explains that agents/swarm work without worktrees and suggests opening a specific git repository for worktree mode.
- **2.23.14 (2026-11-12):** premium `Kit · global controls` panel in Settings → Agents: research-first, auto-scaffold, auto-swarm threshold/maxAgents, MCP bootstrap/trust with hints; persisted at `~/.dsh/kit.settings.json` and wired into autopilot/scaffold/swarm.
- **2.23.13 (2026-11-12):** global research-first policy (every task starts with best-practice web research, 2+ sources, 2–3 references/options) and explicit `/mcp bootstrap trust|untrust` bulk switch that starts trusted catalog servers; trust remains opt-in.
- **2.23.12 (2026-11-12):** opt-in MCP bootstrap — `/mcp bootstrap on` auto-installs memory, sequential-thinking and github with `trusted:false`; runs idempotently on startup, never starts processes or auto-trusts; filesystem stays manual because it needs an explicit workspace path.
- **2.23.11 (2026-11-12):** auto project bootstrap — first session fills `PROJECT.md` with package/stack/git/verify commands and seeds `verify.json` from test/lint/typecheck/build scripts; no `/init` needed for defaults.
- **2.23.10 (2026-11-12):** fix agent-extensions tool registration — all four tools (project_agent, project_worktree, team_board, team_message) now declare output.schema/render; without it DSH rejected registration while system prompts still worked.
- **2.23.9 (2026-11-12):** role/task model routing — pro/high for coordinator/reviewer/researcher/verifier/security, flash/low for tester, critical tasks promote to pro/high, max quality/override supported; tool accepts model/effort overrides.
- **2.23.8 (2026-11-12):** local MCP marketplace with four pinned servers (filesystem, memory, sequential-thinking, github), /mcp catalog and /mcp install <id> [--force]; installs are trusted=false until explicitly enabled in Settings.
- **2.23.7 (2026-11-12):** file-aware project rules (`paths:` globs load only when the user message mentions a matching file; `**`, `*`, basename), with smoke coverage for matching and non-leaking rules.
- **2.23.6 (2026-11-12):** research DAG (plan nodes q1…/verify/synthesize) with progress, board evidence gate for acceptance tasks, security/performance specialist agents, and citation accuracy eval (offline + optional --live).
- **2.23.5 (2026-11-12):** search planner (
esearch_ledger action=plan), freshness/TTL for link verification, and deterministic research/swarm eval (planner queries, ledger warnings, findings contract, read-only auto-swarm).
- **2.23.4 (2026-11-12):** new dsh-research-ledger (claims, sources, dates, link verification, stale/single-source/contested warnings), structured findings contract, verifier and synthesizer agents plus read-only udit team; auto-swarm remains read-only.
- **2.23.3 (2026-11-12):** fix stale client smoke assertion (dsh-project-agents settings id), plugin count 17/17; auto-swarm is read-only even when a team preset includes a writer; agent/team prompts require evidence, acceptance criteria and PASS/FAIL synthesis.
# Changelog

## 2.23.2 (2026-11-12)

- **Agents dashboard hardening.** Защита от `null` в workspaces и не-массивов в `board.messages/tasks/agents/runs/worktrees`; id секции `dsh-project-agents`.
- **Tests.** build/check, npm test.

## 2.23.1 (2026-11-12)

- **README приведён к 2.23.** Убраны «локальный marketplace без URL», «sandbox только аудит», «расширение — отдельный проект», PostgreSQL preset; добавлены trust-flow, remote `.tgz`, VS Code extension, Job Objects и команды проверок.
- **17 плагинов** во всех упоминаниях; установка `dsh-desktop-kit@2.23.1`.
- **QA-раздел** с E2E HTTP, marketplace, sandbox и verify-release.

## 2.23.0 (2026-11-12)

- **Fixed live 404.** Integration routes now register through `ctx.connection.fetch.register` with top-level `inject:["tools","connection"]`; verified by a real DSH web profile, auth cookie and POST.
- **HTTP E2E.** `tools/e2e-http.mjs`: isolated DSH_HOME → install → real web → token cookie → `/api/dsh-integrations/status` → 200.
- **Trust button.** «Проверить и доверять» с подтверждением команды/URL; пресеты untrusted.
- **Remote artifact install.** HTTPS `.tgz`, SHA-256, 5 MB limit, path traversal check, backup.
- **Job Object sandbox.** `sandbox_run` (2.21).

## 2.22.0 (2026-11-12)

- **MCP trust button.** «Проверить и доверять» с подтверждением; пресеты больше не trusted по умолчанию; клиентские пресеты GitHub/Filesystem обновлены.
- **Remote artifact install.** `installFromCatalog` скачивает `.tgz` по HTTPS, проверяет SHA-256, отклоняет path traversal, ограничивает 5 MB, извлекает и ставит в `~/.dsh/skills`.
- **Tests.** remote tgz install, local HTTP loopback, 5 routes.

## 2.21.0 (2026-11-12)

- **Windows Job Objects.** `sandbox_run`: memory/process/timeout limits, kill-on-close, cwd внутри проекта; не файловая/сетевая изоляция.
- **MCP presets.** GitHub — official remote `https://api.githubcopilot.com/mcp/`; archived github/postgres presets удалены; trust только вручную.
- **Tests.** sandbox simple/timeout, integrations routes.

## 2.20.0 (2026-11-12)

- **VS Code extension.** `integrations/vscode`: `/health`, `/context`, bearer, loopback-only URL; packaging через `vsce`.
- **Remote marketplace sync.** HTTPS + обязательный SHA-256, атомарная запись `~/.dsh/marketplace/remote.json`, backup; API `/api/dsh-integrations/sync`.
- **Tests.** Remote catalog sync/mismatch, 5 API routes, extension syntax/JSON.
- **Files.** `integrations/**` в npm tarball.

## 2.19.0 (2026-11-12)

- **Deprecated MCP не предлагаются.** Вместо `@modelcontextprotocol/server-github` и archived `server-postgres` создаётся `mcp.suggestions.json` только с поддерживаемыми ссылками, причиной и заметкой; команды и trust не автоматизируются.
- **Opt-out.** `.dsh/kit.json` → `{ "provision": false }` полностью отключает авто-настройку.
- **Cache.** Повторный `ensureProjectScaffold` в течение 30 с не трогает диск.
- **Swarm budget.** `swarm.json.maxAgents` (2–6), лимит применяется к preset и списку участников.
- **Tests.** suggestions/opt-out/cache/budget.

## 2.18.1 (2026-11-12)

- **Existing sessions provision too.** `ensureProjectScaffold(cwd)` вызывается из system-prompt контекста, поэтому проект получает роли/team/swarm/MCP-предложения даже без создания нового агента.
- **Tests.** Полный набор; повторная идемпотентность сохранена.

## 2.18.0 (2026-11-12)

- **Zero-config project provisioning.** При первом открытии проекта создаются 4 роли (reviewer/researcher/tester/coordinator), team-presets review/research, `swarm.json enabled:true threshold:3`.
- **MCP suggestions.** GitHub при remote github.com; PostgreSQL при `pg`/`postgres`/`DATABASE_URL` в `.env.example`. Только `enabled:false`, `trusted:false` — запуск после явного trust.
- **Без перезаписи.** Если в `.dsh/agents` уже есть `.md`, авто-роли не добавляются. Существующие команды/файлы не трогаются.
- **Тесты.** `agent-extensions-tests`: 4 роли, presets, swarm, GitHub/Postgres suggestions, disabled/not trusted.

## 2.17.0 (2026-11-12)

**Одна консолидированная версия.** Включает всё, что было выпущено по частям в 2.16.x, плюс исправления и защиту от потери данных.

- **17-й плагин `dsh-integrations`:** локальный marketplace с SHA-256/backup, localhost IDE bridge (`/health`, `/context`, bearer), sandbox audit (`enforcement:false`).
- **API fix:** `/api/dsh-integrations/*` регистрируется напрямую через `connection`; `/integrations` команда удалена.
- **Board lock:** `.dsh/agents/board.lock`, stale 30 с, timeout 5 с; конкурентные 4×10 сообщений не теряются.
- **MCP HTTP server requests:** sampling/elicitation/roots в streamable HTTP SSR, не только stdio.
- **Team:** board UI, live messages, task dependencies, worktree merge, lead, presets, auto-swarm, research policy.
- **Transcript:** live + persisted redacted snapshots.
- **Release:** provenance workflow в GitHub Actions; `npm run verify:release` проверяет version/latest/README.
- **README:** 17 плагинов, интеграции, новые скриншоты 1440/390.

## 2.16.2 (2026-11-12)

- **Board lock.** `.dsh/agents/board.lock` (`wx`, 30s stale, 5s timeout) вокруг post/add/claim/done; параллельные агенты больше не теряют сообщения.
- **Concurrency test.** 4 процесса × 10 сообщений → ровно 40 в board.
- **Release workflow.** `.github/workflows/publish.yml` с `id-token: write` и `npm publish --provenance`; секрет только `NPM_TOKEN`.

## 2.16.1 (2026-11-12)

- **Fix `/api/dsh-integrations/*` 404.** Host plugin now registers routes directly through `connection`, with `ctx.inject` only as fallback; removed the optional `/integrations` command that could abort the injection.
- **Tests.** Fake host mount asserts all four routes are registered.
- **UI.** No visual changes; 2.16.0 screenshot remains valid.

## 2.16.0 (2026-11-12)

- **`dsh-integrations`.** 17-й плагин: Marketplace, IDE bridge, sandbox audit.
- **Marketplace MVP.** Локальный каталог, SHA-256 `SKILL.md`, backup существующего навыка, установка только из локальной папки.
- **IDE bridge.** Localhost HTTP `/health` и `/context`, bearer-токен на запуск, запуск/остановка из Settings.
- **Sandbox audit.** Явно `enforcement:false`: политика DSH + kit guardrails, не OS-sandbox; документировано, что нужно для AppContainer/Job Objects.
- **UI.** Новый экран «Интеграции», скриншоты 1440/390, аудит без overflow.
- **Тесты.** `integrations-tests`: checksum, backup, mismatch, bridge auth/context.

## 2.15.11 (2026-11-12)

- **Auto-swarm.** `project_agent action=auto` оценивает задачу (broad/security/architecture/audit/research, длина, несколько направлений) и сам запускает read-only рой или отказывается.
- **Research-aware.** Если задача требует внешних фактов, auto добавляет требование `web_search/web_fetch` + 2 источника с датами.
- **Конфиг.** `.dsh/swarm.json` → `{enabled, threshold}`.
- **Политика.** System prompt требует интернет-проверку для внешних фактов/версий/цен/референсов.
- **Тесты.** `swarm-tests`: narrow skip, broad swarm, RU-кейс, disabled.

## 2.15.10 (2026-11-12)

- **Team presets.** `.dsh/teams/<id>.json` с `members` и `lead`; `project_agent action=team preset=review task=...`.
- **UI.** В «Параллельной команде» показываются доступные preset-составы.
- **API.** `/list` возвращает `teams`.
- **Тесты.** `team-presets-tests`: dedupe, malformed/invalid skip, find.

## 2.15.9 (2026-11-12)

- **Транскрипт после restart.** При завершении/отмене run сохраняется redacted-снимок в `.dsh/agents/transcripts/<run>.json` (0600, 80 записей).
- **API.** Живая сессия — источник истины; если её нет, читается снимок; иначе честная ошибка.
- **Тесты.** `transcripts-tests`: extract, redaction, save/load, missing.

## 2.15.8 (2026-11-12)

- **Транскрипт агента.** Кнопка «Транскрипт» у фонового run открывает чтение сессии ребёнка через `ctx.sessions`: user/assistant, tool calls, tool results, errors.
- **API.** `dsh-agent-extensions/transcript`; live child only, иначе честная ошибка.
- **UI.** Модалка на 390/768/1440, overflow 0; новые screenshot `transcript-1440/390` в README.
- **Ограничение.** После restart/удаления сессии транскрипт недоступен — остаётся preview.

## 2.15.7 (2026-11-12)

- **Новые скриншоты.** Board UI: сообщения, лид, задачи и зависимости на 1440 и 390.
- **README.** Секция агентов теперь показывает board-1440 и board-390 вместо старого team-снимка.
- **Пакет.** Новые PNG включены в tarball и доступны через unpkg.

## 2.15.6 (2026-11-12)

- **Team lead.** `project_agent action=team lead=<name>` запускает read-only координатора после участников; он получает `member=run-id`, читает board, назначает задачи и пишет участникам через `team_message`.
- **Лид не может быть участником** и должен быть read-only.
- **Тесты.** Полный набор; lead-путь использует существующий background runner.

## 2.15.5 (2026-11-12)

- **Worktree merge.** `project_worktree action=merge` вливает чистую ветку `dsh/<slug>` в main через `--no-ff`; грязный main/worktree отклоняется, конфликт автоматически отменяется (`merge --abort`), ветка сохраняется.
- **Тесты.** merge-сценарий в `worktrees-tests`.
- **UI.** Подсказка Worktrees обновлена.

## 2.15.4 (2026-11-12)

- **Зависимости задач.** `team_board add-task dependsOn=[...]`; `read` показывает `blockedBy` и `ready`.
- **Атомарный claim.** Задачу нельзя взять дважды разными владельцами и нельзя закрыть до выполнения зависимостей.
- **UI.** Заблокированная задача помечается `⊘`, готовые — `○`.
- **Тесты.** `team-board-tests`: blocked claim/done, claim conflict, dependency completion.

## 2.15.3 (2026-11-12)

- **Live team messages.** `team_message` — лид пишет любому участнику по run id, участник — лиду через `to="parent"`; сообщение идёт через `subagents.sendMessage` и дублируется в board.
- **Звезда, не mesh.** DSH разрешает только parent ⇄ direct child; sibling-сообщения остаются через board.
- **Тесты.** `team-messages-tests`: child→parent, lead→child, unknown/self/empty.

## 2.15.2 (2026-11-12)

- **Board UI.** В Агентах появилась секция «Доска команды»: последние сообщения, направления и задачи со статусами.
- **API.** Снимок `/api/dsh-agent-extensions/list` теперь возвращает `board`.
- **Аудит.** 390/768/1440: overflow 0, console 0, markup 0.

## 2.15.1 (2026-11-12)

- **npm description.** Обновлено описание пакета: MCP OAuth/sampling/elicitation, worktrees, фон и рой с общей доской.
- **Keywords.** Добавлены `mcp`, `oauth`, `sampling`, `elicitation`, `agents`, `worktrees`, `swarm`, `team-board`.
- **README images.** Ссылки на картинки переведены на `@2.15.1`.

## 2.15.0 (2026-11-12)

- **README/npm page overhaul.** Заголовок 2.15, актуальное описание MCP OAuth/sampling/elicitation, новая секция «Агенты, worktrees и рой», скриншоты team/sampling/elicitation, честный список 2.8–2.14.
- **Fixed stale docs.** Удалено «OAuth, prompts и sampling пока не реализованы»; версия картинок и footer — 2.15.0.
- **Без изменений кода.** Docs-only release, чтобы обновить страницу npm без перезаписи 2.14.0.

## 2.14.0 (2026-11-12)

- **Team board / swarm.** `team_board` — durable `.dsh/agents/board.json` (0600) с сообщениями и задачами; `post`, `read`, `add-task`, `claim-task`, `done-task`.
- **Обмен информацией.** Team-промпт каждой роли содержит `teamId` и инструкцию писать findings в board; board — общий канал для sibling-агентов.
- **Безопасность.** Redaction `sk-*`, GitHub tokens, Bearer, password/token; лимиты 200 сообщений/100 задач/4 КБ; атомарная запись.
- **Тесты.** `team-board-tests`: post/read, task lifecycle, redaction.

## 2.13.0 (2026-11-12)

- **Team с пишущими агентами.** `worktrees=true` выдаёт каждому участнику отдельную ветку `dsh/<name>-…` и рабочую копию; без флага team остаётся read-only.
- **Изоляция.** Пишущие агенты никогда не делят cwd; результат каждого — отдельный run и ветка, merge остаётся за пользователем.
- **UI.** Подсказка про `worktrees=true` в секции «Параллельная команда».
- **Тесты.** Полный набор зелёный; read-only team и worktree-тесты без изменений.

## 2.12.0 (2026-11-12)

- **Параллельная команда.** `project_agent action=team names=[...] task=...` запускает 2–6 **read-only** ролей на одной задаче; каждая получает свой контекст и отдельный run.
- **Безопасность.** Team отклоняет пишущих агентов, дубликаты и размеры вне 2–6; общий cwd только для read-only.
- **UI.** Секция «Параллельная команда» в Агентах: подсказка и доступные read-only роли.
- **Тесты.** `team-agents-tests`; UI 390/768/1440 без overflow.

## 2.11.0 (2026-11-12)

- **MCP elicitation.** Opt-in `elicitation: true`; `elicitation/create` открывает глобальную форму DSH с Accept/Decline/Cancel, валидацией плоской JSON-схемы и таймаутом.
- **UI.** Глобальный overlay `shell.overlay` (не только Settings), поля string/number/integer/boolean/enum, очередь и счётчик запросов.
- **Безопасность.** Неизвестные поля отклоняются, required/min/max проверяются на хосте, лимиты 4 КБ и 5 запросов, decline/cancel не отправляют content.
- **Тесты.** `mcp-elicitation-tests`: accept/decline/cancel, required, unknown field, max, timeout queue limits.
- **Elicitation UI.** 390/768/1440: overflow 0, console 0, markup 0; исправлены CSS-переменные overlay.

## 2.10.0 (2026-11-12)

- **MCP sampling.** Opt-in `sampling: true`; серверный `sampling/createMessage` идёт через DSH approval-карточку с preview, затем в модель текущей сессии.
- **Безопасность.** Tools в sampling запрещены, лимит 1024 токена, approval fail-closed, сервер без opt-in получает `-32601`.
- **UI.** Галочка sampling в форме сервера и понятное предупреждение о рисках.
- **Тесты.** `mcp-sampling-tests`: allow/reject/disabled/tools, лимит токенов, preview.

## 2.9.0 (2026-11-12)

- **Project instructions.** `AGENTS.md` и `CLAUDE.md` читаются иерархически: root → вложенные папки до cwd → `.dsh/AGENTS.md`; поддержан `@import`, лимиты глубины/размера/файлов, защита от выхода за проект и symlink-escape.
- **MCP roots.** HTTP/stdio MCP-сервер получает capability `roots` и ответ `roots/list` с корнем проекта; `ping` поддержан. Sampling/elicitation возвращают явный `-32601`, а не тихо игнорируются.
- **Тесты.** `instructions-tests`, обновлённый `mcp-manager-tests` (roots request/response).
- **Ограничение.** Sampling, elicitation, agent teams, marketplace, IDE bridge и OS sandbox в этот релиз не входят.

## 2.8.0 (2026-11-12)

- **MCP OAuth 2.1.** HTTP-серверы: protected-resource discovery (RFC 9728), AS metadata (RFC 8414/OIDC), dynamic client registration (RFC 7591), authorization code + PKCE S256, `state`, loopback callback, `resource`/audience binding, refresh, logout.
- **Token storage.** `~/.dsh/mcp.oauth.json` (0600), отдельно от `mcp.json`; токены не логируются; HTTPS обязателен вне localhost.
- **UI.** Кнопка «Войти»/«OAuth» у HTTP-сервера, статус OAuth в карточке, повторный consent; `oauth-start`, `oauth-status`, `oauth-logout`.
- **HTTP transport.** Автоматический `Authorization: Bearer` из token store с refresh за 60 секунд до истечения.
- **Тесты.** `mcp-oauth-tests`: discovery, DCR, PKCE, callback, token store, refresh, audience.

## 2.7.10 (2026-11-12)

- **Worktree hardening.** Managed worktrees всегда привязаны к главному worktree: запуск из вложенного worktree больше не создаёт nested `.dsh/worktrees`. Пути нормализуются, фильтрация идёт через `path.relative`.
- **Redaction фоновых запусков.** `task` и `result` в `.dsh/agents/runs.json` очищаются от `sk-*`, GitHub-токенов, Bearer и `password/token=...` до записи.
- **Корректные ошибки background.** Если старт фонового агента не удался, tool возвращает `ok:false`, а не успех с текстом ошибки.
- **Doctor.** Показывает real directory vs junction, stale `dsh-desktop-kit_tmp_*` (EPERM), отдельно `Dependency` и `Package`.
- **Тесты.** Worktree edge cases (bad slug/base, duplicate, linked worktree), redaction, cancel race.

## 2.7.9 (2026-11-12)

- **Worktrees.** `project_worktree` (`list|create|remove`) создаёт `.dsh/worktrees/<slug>` на ветке `dsh/<slug>`, пишет путь в `.git/info/exclude`, отказывает в удалении грязного worktree без `force`.
- **Фоновые агенты.** `project_agent` получил `background=true`, `worktree=auto|<slug>`, `status` и `cancel`; реестр `.dsh/agents/runs.json` хранит id, ветку, статус и короткий результат.
- **Agents UI.** Секции Worktrees и «Фоновые запуски», кнопки «Обновить» и «Остановить»; адаптив 390/768/1440 без overflow/markup.
- **Тесты.** `worktrees-tests`, `background-agents-tests`, полный `npm test`.

## 2.7.8 (2026-11-12)

- **Permissions UI.** Настройки → **Права**: эффективный preset DSH (`current`), sandbox/approval, каталог пресетов, жёсткие правила kit и защищённые пути. Страница read-only, без второго picker и без хранения approvals.
- **Guardrails RPC.** `/api/dsh-guardrails/permissions`: `catalog/current/resolve/optionOf` + снимок политики; привязка к сессии и workspace.
- **UI.** 390/768/1440: overflow 0, console 0, markup 0; скриншоты 1440/390.
- **2.7.7** (staged) содержала MCP prompts; 2.7.8 включает и prompts, и Permissions UI.

## 2.7.7 (2026-11-12)

- **MCP prompts.** Settings → MCP → **Prompts**: список промптов сервера, аргументы, запуск, результат и копирование. Новые RPC `prompts`/`prompt`; клиент поддерживает `prompts/list` и `prompts/get` с пагинацией.
- **`/mcp prompts` и `/mcp prompt`.** Промпты доступны и из командной строки, включая JSON-аргументы.
- **UI.** Модалка prompts проверена на 390/768/1440: overflow 0, console 0, markup 0.
- **README.** Скриншоты prompts 1440/390 и описание.

## 2.7.6 (2026-11-11)

- **README images через unpkg.** Npm-страница не разрешает относительные пути, а GitHub raw и jsDelivr в этой сети не открываются. Все 15 изображений переведены на `https://unpkg.com/dsh-desktop-kit@2.7.4/...`; загрузка проверена в headless Chrome.
- 2.7.5 staged со старыми URL, поэтому исправление выпущено как 2.7.6.

## 2.7.5 (2026-11-11)

- **README images on npm.** Все 14 изображений переведены на абсолютные jsDelivr URL с веткой `main`; относительные пути на npm не разрешаются и показывали битые картинки.
- **Agents UI preview.** В README добавлен скриншот экрана «Агенты».
- HTML `<img>` заменены на Markdown-изображения — npm-рендерер их не ломает.

## 2.7.4 (2026-11-11)

- **Agents project detection.** Settings → Агенты берёт `path` текущего workspace через `useWorkspaces` и передаёт `cwd`; хост предпочитает `cwd → sessionId → живая сессия`. Исправлен показ `C:\Users\bulav` вместо папки проекта.
- **Agents API fallback.** Если sessionId не пришёл, используется cwd последней живой сессии, а не `process.cwd()`.

## 2.7.3 (2026-11-11)

- **Agents UI.** Настройки → **Агенты**: карточки `.dsh/agents/*.md`, enforced `permission`, tools и модель; 1440/390 скриншоты, аудит без overflow/markup.
- **Agents RPC.** `/api/dsh-agent-extensions/list` с привязкой к текущей сессии; `sessionId` → `cwd` → `.dsh/agents`.
- **Docs.** `docs/TEST-2.7.3.md`, README/plugin README со скриншотами.

## Unreleased

- **Permission bridge.** Guardrails читает effective `permissionPresets` и применяет Read Only / Workspace Write / Full к tools; kit-запреты (`rm -rf /`, prod DB, secrets) остаются в любом режиме. Approval — штатная DSH-карточка, без второго picker.
- **Subagent enforcement.** `.dsh/agents/*.md` реально ограничивает `tools` и `permission` ребёнка; `model` прокидывается. Проверка идёт через pre-execute gate по reserved child id.
- **Auto-bootstrap.** При первом запуске создаются `~/.dsh/mcp.json`, `~/.dsh/mcp.README.md` и проектный `.dsh/`-каркас (agents, commands, rules, hooks, verify, mcp, PROJECT.md). Существующие файлы не перезаписываются; trust-маркеры не создаются.
- **MCP manager (16-й плагин).** `~/.dsh/mcp.json` и `.dsh/mcp.json`, stdio/HTTP, trust-гейт, tools `mcp__server__tool`, resources и `/mcp list|tools|call|read|reload`.
- **MCP Settings UI.** Настройки → MCP: карточки серверов, health, tools, пресеты GitHub/PostgreSQL/Filesystem, форма добавления, секреты в `~/.dsh/mcp.secrets.json` (0600); 390/768/1440 без overflow и markup-ошибок.
- **Agent extensions (15-й плагин).** `.dsh/hooks.json` с trust-гейтом, `.dsh/agents/*.md` через инструмент `project_agent`, `.dsh/commands/*.md` через `/project`, `/init`, `/doctor`, `/verify`, `/checkpoint` и `/rewind`.
- **Безопасные чекпоинты.** Временный git index, HEAD и staged changes не двигаются; auto-checkpoint перед первой записью, не чаще раза в 10 минут.
- **Agent loop.** `<quality-contract>` теперь требует источники/2–3 референса до рекомендаций, а для UI — `browser_qa audit` 390/768/1440 с исправлением найденного.
- **Markup QA.** `browser_qa audit` проверяет `alt`, `label`, доступные имена ссылок/кнопок, дубли `id`, порядок заголовков, `lang`/`title`/viewport и `tabindex`; отчёт содержит селектор и правило.
- **Autopilot.** Запросы про разметку/доступность маршрутизируются в `ui-craft`/`visual-qa`.
- Dev: `npm run release` — проверки, сборка, tarball и SHA-256 одной командой; `--bump`, `--dry-run`, `--skip-tests`, `--publish`.
- CI: `.github/workflows/release.yml` собирает артефакт по тегу `v*` или вручную.
- Dev: опциональный pre-commit hook `.githooks/pre-commit` (см. `docs/DEVELOPMENT.md`).

## 2.7.2 — 2026-11-10

- Документация и метаданные приведены к фактической версии: README 2.7, 14 плагинов и 30 навыков, описание пакета, CHANGELOG 2.4–2.7.
- Картинки README переведены с npm CDN на относительные пути: пакеты 2.3+ ещё не опубликованы, ссылки `@2.3.0` вели в 404.
- Проверки: полный `npm test`, `build-client`/`check-client`, `validate-skills`, `skill-cost --check`, `npm pack` и установка из tarball.

## 2.7.1 — 2026-11-09

- Навыки ссылаются на новые инструменты Agent Harness: `repo_map`, `checkpoint`, `plan`, browser QA, `github_review`, `guardrails`.
- `docs/LAPTOP-INSTALL.md` — установка kit на вторую машину/ноутбук; baseline навыков 2.7.0 и 2.7.1.

## 2.7.0 — 2026-11-09

- **Agent Harness:** `dsh-guardrails` (политика `deny`/`ask`, хуки `tools/pre-execute` и `fs/*-intent`, скан секретов и рабочего дерева), `dsh-browser-qa` (Chrome/CDP, скриншоты, overflow, консоль), `dsh-github-review` (`gh`: PR, CI, треды, diff), `dsh-plan-mode` (`PLAN.md`, `draft → approved`, блок правок), eval-гейт.
- 6 новых host-плагинов, всего 14; тесты guardrails (39), browser QA и GitHub review.

## 2.6.0 — 2026-11-09

- `dsh-repo-map` — `repo_map`: файлы, символы, импорты и ранжирование; 5–15 релевантных файлов вместо чтения всего репозитория.
- `dsh-checkpoints` — `checkpoint`: git-снимки (включая untracked), `create/list/restore/delete`, страховочный снимок перед откатом.
- Project rules и авто-загрузка компактных ядер навыков.

## 2.5.1 — 2026-11-09

- Авто-загрузка компактных skill cores и workflow orchestration: меньше контекста на типовой задаче, субагенты получают маршрут.

## 2.5.0 — 2026-11-09

- **Quality-контур:** пять навыков — `research-first`, `ui-craft`, `visual-qa`, `subagent-playbook`, `delivery-gate`; всего 30 навыков.
- Автопилот добавляет короткий quality-контракт перед задачей; адаптивные строки переноса профиля.

## 2.4.4 — 2026-11-09

- `dsh-profile-transfer` 1.3.3: режимы переноса «профиль / окружение», скан USB-архива с размером и датой, без дублирования группы «Память проектов»; переименование full mode.
- Мобильные строки проектов и переноса без сжатого текста.

## 2.4.3 — 2026-11-09

- `dsh-profile-transfer` 1.3.2: пресет «Проекты и код» (рабочие области, папки исходников, память проектов) и USB-пресет.

## 2.4.2 — 2026-11-09

- `dsh-profile-transfer` 1.3.1: пояснение группы «Память проектов», исправления дублей и мерцания.

## 2.4.1 — 2026-11-09

- `dsh-peak-guard` 1.3.0: угловое уведомление о тарифе ×2 с живым отсчётом, прогрессом и «Подробнее»; государственные праздники Китая 2026–2027 считаются off-peak; тесты расписания.

## 2.4.0 — 2026-11-09

- `dsh-memory-bridge` 2.3.0: память на USB — `dsh-memory-portable/`, манифест с SHA-256, сканирование и импорт с бэкапом, без GitHub/`gh`/сети.
- `dsh-profile-transfer` 1.3.1: USB-пресеты и режимы переноса; kit 2.4.0.

## 2.3.0 — 2026-11-09

Память проектов теперь переносится между машинами без ручных команд и без потери досье.

- **Восьмой плагин `dsh-memory-bridge` 2.2.1.** Настройки → «Память проектов»: подключение своего приватного GitHub-репозитория, трёхстороннее слияние `local/base/GitHub`, конфликты с выбором версии, история и откат, проверка приватности перед каждой синхронизацией. В пакет входят `client.js`, `lib/**`, локали, иконка и скриншоты.
- **Без дублей досье.** `dsh-project-memory` подхватывает готовую папку досье, приехавшую с другой машины (GitHub-обмен или архив профиля), и переселяет проектный реестр на актуальный локальный путь. Раньше создавался `<slug>-2`, а синхронизированное досье оставалось осиротевшим.
- **Импорт не затирает локальную память.** `dsh-profile-transfer` сливает `projects-memory/registry.json` с локальным: проекты принимающей машины остаются, пути из архива пересчитываются на новый home. Для этого же исправлена синхронизация `path` у рабочих областей.
- **Тесты:** 49 проверок `dsh-profile-transfer`, 35 проверок `dsh-memory-bridge` (включая per-user GitHub и приватность), обновлённые kit-тесты, `node tools/check-client.mjs`, `npm pack`.
- **Совместимость:** DSH 0.2.1-rc.5 / 0.2.2-rc.1, Node.js ≥ 20, Windows 10/11.

## 2.2.1 — 2026-11-06

- В npm-пакет добавлены `install.ps1`, `uninstall.ps1` и `doctor.ps1` — документация ссылается на них, но в 2.2.0 их не было в tarball.
- Манифест навыков пересобран под 2.2.1; хэши не изменились.
- Проверка: 25 навыков, тесты, `/kit` на 0.2.2.

## 2.2.0 — 2026-11-06

Безопасные обновления: пакет больше не оставляет старые навыки «навсегда» и не затирает правки пользователя.

- **Манифест и состояние навыков.** `skills/manifest.json` хранит SHA-256 каждого навыка; `~/.dsh/skills/.dsh-kit-skills.json` — что установлено и когда. При обновлении неизменённые навыки обновляются, изменённые пользователем — сохраняются и попадают в конфликты.
- **Бэкап перед заменой.** Старая версия навыка уходит в `~/.dsh/skills/.dsh-kit-backups/skills/<name>-<дата>`.
- **Команда `/kit`:** `status`, `sync`, `conflicts`, `force` (принудительно, с бэкапом).
- **Изоляция клиентских частей.** Ошибка одного клиентского плагина не снимает остальные; версия и ошибки видны в `window.__DSH_DESKTOP_KIT__`.
- **Диагностика установки:** `doctor.ps1` показывает версию пакета, состояние синхронизации и конфликты.
- **0.2.2-rc.1:** исправлен разбор `user/message` для автопилота; добавлен отчёт [docs/TEST-0.2.2.md](docs/TEST-0.2.2.md).

## 2.1.4 — 2026-11-06

- Автопилот читает оба формата `user/message` (0.2.1 и 0.2.2) + fallback на `session.snapshotEvents()`.
- Отчёт тестирования на DSH 0.2.2-rc.1 win-x64.

## 2.1.3 — 2026-11-06

- Исправлены машинные переводы RU-словаря и добавлен живой DOM-fixer (retry/stream/cache/queue).

## 2.1.2 — 2026-11-06

- Убрана дублирующая строка стека в дайджесте памяти.

## 2.1.1 — 2026-11-06

- Стек `Node.js` для проектов без фреймворков; паспорт проекта заполняется из автоскана.

## 2.1.0 — 2026-11-06

- Память проектов 2.1: авто-распознавание, локальный автоскан, `brief`/`scan`, auto-recall, redaction, `/memory`.
- Раздел «Окно-напоминание» и hero 2.1.

## 2.0.1 — 2026-11-06

- Исправлены ссылки на изображения и документация.

## 2.0.0 — 2026-11-06

- 25 компактных навыков, автопилот, Token Lab, Skills Studio, адаптивный сайдбар.

## 1.0.0 — 2026-11-06

- Первый публичный выпуск: русский UI, пиковый тариф, память, перенос чатов и профиля.















