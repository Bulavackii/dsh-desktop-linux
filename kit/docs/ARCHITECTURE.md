# Архитектура

## Состав репозитория

```
dsh-desktop-kit/
├─ package.json          пакет-«зонтик», который ставится через «Add plugin»
├─ index.js              host-половина: монтирует двадцать один плагин дочерними
├─ client.js             сгенерированная браузерная половина (10 плагинов)
├─ cordis.patch.yml      одна bundle-строка кита
├─ plugins/
│  ├─ dsh-gkb-ru-ui/     русский UI, плитки, Skills Studio
│  ├─ dsh-skill-autopilot/  маршрут навыков по сообщению
│  ├─ dsh-token-lab/     замер контекста и панель
│  ├─ dsh-peak-guard/    предупреждение о пиковом тарифе
│  ├─ dsh-project-memory/  локальные досье и автожурнал
│  ├─ dsh-memory-bridge/   обмен досье: GitHub и USB
│  ├─ dsh-repo-map/        карта репозитория и поиск файлов
│  ├─ dsh-checkpoints/     git-снимки и безопасный откат
│  ├─ dsh-plan-mode/       PLAN.md и запрет правок до подтверждения
│  ├─ dsh-quality-pipeline/ миссия, гейты G0–G13, evidence
│  ├─ dsh-remote-ops/      typed ssh/scp и state diff
│  ├─ dsh-i18n/            coverage/diff/plan/apply словарей
│  ├─ dsh-browser-qa/      скриншоты, audit, interact, a11y, perf
│  ├─ dsh-github-review/   PR, CI и комментарии через gh
│  ├─ dsh-guardrails/      политика опасных команд и защищённых путей
│  ├─ dsh-session-move/
│  └─ dsh-profile-transfer/
├─ skills/               35 навыков (ядро + references)
├─ tools/                сборка, smoke, проверка бюджета навыков
├─ docs/                 документация и hero-картинка
└─ assets/               исходник hero.html (в npm не входит)
```

## Почему один пакет, а не двадцать одна зависимость

DSH ставит плагин как пакет профиля и загружает его клиентскую половину по имени пакета. Пакет-«зонтик» с зависимостями на подпакеты не годится: pnpm кладёт их в `node_modules/.pnpm`, а загрузчик ищет `dsh.client` у пакета, который указан в строке bundle. Поэтому зонтик **вендорит** исходники и объединяет половины сам.

## Host-половина

`index.js` импортирует двадцать один host-модуль и монтирует каждый через `ctx.plugin(plugin)`:

- у каждого дочернего плагина свой `inject`, поэтому отсутствующий сервис оставляет pending только этот плагин, а не весь набор;
- отключение `dsh-desktop-kit` в списке плагинов снимает все двадцать один;
- ошибка монтирования одного плагина логируется и не мешает остальным.

При старте `installSkills()` вызывает `syncSkills()` из `lib/skills-sync.js`. Манифест `skills/manifest.json` хранит SHA-256 каждого навыка, состояние `~/.dsh/skills/.dsh-kit-skills.json` — что установлено. Неизменённые навыки обновляются с бэкапом в `.dsh-kit-backups/skills/`, изменённые пользователем не перезаписываются и попадают в `/kit conflicts`.

Происхождение копии доказывает маркер `~/.dsh/skills/<навык>/.dsh-kit-skill.json`: SHA-256, версия kit и дата установки, записанные самим kit и исключённые из хеша каталога. Навык обновляется, если содержимое совпадает с маркером (kit поставил — никто не трогал), с последним state-хэшем или с хэшем **любой выпущенной версии** из `skills-baseline.json`. Только содержимое, не совпавшее ни с одним из них, считается правкой пользователя. База версий пересобирается командой `npm run build:baseline` (git-теги + опубликованные версии npm); stale-записи конфликтов для навыков, которых больше нет в пакете, удаляются на следующем sync — иначе профиль оставался бы «конфликтным» навсегда.

## Автопилот навыков

`dsh-skill-autopilot` регистрирует `ctx.systemPrompt.context({ name: "dsh-desktop-kit:skill-autopilot", order: 132 })`:

1. при сборке промпта берёт живую сессию из `assemblyContext.agent.session`;
2. читает последний `user/message` из `session.surface.nodes` (кэш по `seq`);
3. прогоняет текст по 21 правилу (`RULES`), фильтрует имена по реально существующим `~/.dsh/skills/*/SKILL.md`;
4. возвращает блок `<skill-autopilot>` с ядрами и их ценой либо пустую строку.

RPC `/api/dsh-skill-autopilot/state|set|route` отдаёт состояние, меняет режим и позволяет прогнать текст через маршрутизатор. Режим хранится в `~/.dsh/dsh-autopilot.json`.

## Token Lab

`dsh-token-lab` — два RPC:

- `report` — `ctx.tokenMeter.measure(session)`, группировка узлов по типу события, топ-6, серия роста, стоимость библиотеки навыков;
- `ping` — health-check.

Подписи tool-результатов берутся из `tool/call` (`callId → name + hint`), поэтому в панели видно `Результат · read · src/app.ts`, а не сырой JSON. Клиент — плитка в общем стеке сайдбара и оверлей-панель.

## Память проектов

`dsh-project-memory` — два слоя:

1. **Хост-плагин** (`index.js`): определяет проект по `workingDirectory` (вверх до маркера, с guard от home/drive), регистрирует и склеивает по git-remote, ведёт `registry.json`, досье и журнал, отдаёт `systemPrompt.context` с дайджестом и инструмент `project_memory` (`status/brief/read/search/scan/append_journal/update_section/register`), команды `/remember` и `/memory`.
2. **Сканер** (`scan.js`): чистые функции `detectProject`, `scanProject`, `redactText`, `renderAutoSections`, `mergeAutoBlock`, `scanSummary`, `renderBrief`. Читает только allowlist манифестов/README, не открывает `.env`/ключи, ограничен 1500 файлами и глубиной 3.

Дайджест кэшируется по mtime секций, `scan.json`, git-head и хэшу последнего сообщения; auto-recall ищет до трёх релевантных строк досье по ключевым словам запроса. Блоки `AUTO-SCAN` обновляются заменой между маркерами, поэтому ручной текст секций не теряется. Записи проходят `redactText`; на POSIX каталог и файлы получают `0700/0600`.

## Мост памяти между машинами

`dsh-memory-bridge` — часть, которая синхронизирует досье между машинами через GitHub.

- **Host** (`index.js`): фоновые синхронизации (старт, таймер 60 с, запись досье, конец хода), RPC `/api/dsh-memory-bridge/{status|configure|create-repo|set-enabled|set-options|sync-now|resolve-conflict|history|restore-version}`, скрытая команда `/sync` для восстановления.
- **Состояние** — только в `~/.dsh/memory-sync/`: `config.json`, `machine.json`, локальный клон `github/<repo>`, снимки `base/<проект>`, `conflicts/`, `backups/`. В `projects-memory/` мост не пишет ничего, кроме самих досье.
- **Цикл**: `fetch → reset к origin → 3-way merge (local/base/origin) → локальные файлы + файлы репозитория → commit → push`. Отклонённый push не форсируется: цикл повторяет fetch и слияние, поэтому параллельные правки двух машин объединяются.
- **Конфликты**: неаддитивные правки одной строки дают карточку с выбором; файл не перезаписывается, пока пользователь не решил.
- **Приватность**: `gh repo view --json visibility` перед clone/fetch; публичный или непроверяемый репозиторий останавливает синхронизацию.
- **Клиент**: `settings.section` id `memory-bridge`, order 35; мастер подключения, статус, конфликты, история и откат — мышкой.

`dsh-project-memory` при старте подхватывает уже существующую папку досье (пришла из обмена или архива) и переселяет реестр на локальный корень; `dsh-profile-transfer` сливает `projects-memory/registry.json` с локальным и пересчитывает пути с машины-источника.

## Agent Harness (2.6–2.7)

Шесть host-плагинов добавляют инструменты и хуки, не раздувая системный промпт:

- **`dsh-repo-map`** — `repo_map`: файлы, языки, символы, импорты и ранжирование; отдаёт 5–15 релевантных файлов вместо чтения всего репозитория.
- **`dsh-checkpoints`** — `checkpoint`: снимок рабочего дерева (включая untracked) в `refs/dsh-checkpoints/<id>`; `create/list/restore/delete`, перед откатом — страховочный снимок. Метаданные в `~/.dsh/checkpoints/`.
- **`dsh-plan-mode`** — `plan`: `draft → approved` в `.dsh/PLAN.md`; правки кода блокируются, пока пользователь явно не подтвердит план (`plan action=approve confirm=true`).
- **`dsh-browser-qa`** — headless Chrome через CDP: скриншоты, адаптив 1440/768/390, горизонтальный overflow, ошибки консоли; без Playwright и внешних зависимостей.
- **`dsh-github-review`** — `github_review` поверх `gh`: `status`, `pr`, `checks`, `comments`, diff с жёсткими лимитами; read-only, комментарий — только по явному подтверждению.
- **`dsh-guardrails`** — `guardrails` (`status/check/policy`) + хуки `tools/pre-execute`, `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent`: `deny`/`ask` для опасных shell-команд, защищённые пути, скан секретов и рабочего дерева. Политика — инспектируемый JSON, отключается `DSH_GUARDRAILS=off`.

## Skills Studio

Хост-часть `dsh-gkb-ru-ui`:

- `lib/skills.js` читает `~/.dsh/skills`, считает usage по session-логам, стоимость ядра и references;
- RPC `skill`, `skill-save`, `skill-create`, `skill-duplicate`, `skill-delete`, `open-skill`;
- запись атомарная (tmp + rename), перед сохранением — копия в `.dsh-kit-backups`, удаление — перенос в `.dsh-kit-trash`;
- имена проверяются по kebab-case, `name` во frontmatter обязан совпадать с папкой.

Клиент — каталог с карточками, деталями и редактором; `Ctrl+S`, живой счётчик токенов, предупреждение при ядре > 6k.

## Клиентская половина

Каждый плагин поставляет самодостаточный `client.js`, который вызывает `window.__ModuleLoader__.load({ id, factory })`.

`tools/build-client.mjs`:

1. читает `exports["./client"]` каждого плагина;
2. вырезает тело `factory` (до `return module.exports;`);
3. оборачивает каждое тело в IIFE — переменные плагинов не пересекаются;
4. собирает один модуль `dsh-desktop-kit`:
   - `inject` — объединение `inject` всех частей;
   - `apply` — вызывает `apply` каждой части в try/catch.

Пересобрать и проверить:

```powershell
node tools/build-client.mjs
node tools/check-client.mjs client.js
node tools/smoke-tests.mjs
```

`smoke-tests.mjs` поднимает фейковый Cordis-контекст и фейковый `__ModuleLoader__`: проверяет регистрацию слотов, RPC, автопилот и редактирование навыков без браузера.

## Общий стек плиток

Плитка Token Lab не регистрирует второй `sidebar.footer.action` (иначе слот раскладывает её в строку с плиткой навыков). Token Lab кладёт компонент в `window.__DSH_TOKEN_TILE__`, а `SidebarTiles` в `dsh-gkb-ru-ui` рендерит его четвёртым элементом общей колонки. На узких экранах (`max-width: 760px`) стек скрыт, вместо него — мобильная кнопка «Навыки».

## Русская локаль

В 0.2.1 плагин `dsh-gkb-ru-ui` добавлял локаль `ru`. В 0.2.2 она уже встроена, и повторная регистрация перезаписывала штатные словари. Теперь блок локали:

- пытается добавить `ru` и ловит «already registered»;
- при уже существующей локали **не** регистрирует старые словари;
- продолжает регистрировать плитки и каталог навыков.

## Навыки

Навыки — обычные папки с `SKILL.md` (frontmatter `name`, `description`, `whenToUse`) и `references/`. DSH читает их из `~/.dsh/skills`; каталог в интерфейсе строит `dsh-gkb-ru-ui`.

Проверки перед релизом:

```powershell
node tools/skill-cost.mjs --check   # ядро не больше 6k токенов
node tools/validate-skills.mjs      # frontmatter и ссылки
```
