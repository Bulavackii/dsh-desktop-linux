# Совместимость

## Матрица

| ОС | Установка | Диагностика | browser_qa | Проверено |
|---|---|---|---|---|
| Windows 10/11 | `install.ps1`, `01-INSTALL.cmd` | `doctor.ps1` | Chrome/Edge из `Program Files` | да (2.39–2.40) |
| Ubuntu 22.04/24.04, Debian 12+ | `./install.sh` | `./doctor.sh` | snap-Chromium (`~/Snap/chromium`), deb-Chromium, Chrome | да (2.40.1) |
| macOS 13+ | `./install.sh` | `./doctor.sh` | Google Chrome / Chromium из `/Applications` | статически (нет macOS-хоста) |
| Fedora/RHEL-совместимые | `./install.sh` | `./doctor.sh` | `chromium`, `/usr/bin/google-chrome` | не проверялось |

Общее: Node.js ≥ 22 (встроенный Node клиента DSH подходит), `node --test tools/kit-crossplatform-tests.mjs`.
Ограничения: управление профилем требует закрытого DSH; на Linux/macOS в PowerShell-версиях команд
`/kit doctor` внутри DSH используются те же POSIX-пути, что и в `doctor.sh`.


| DSH | Состояние | Что проверено |
|---|---|---|
| `0.3.0-rc.2` | поддерживается (2.43.0) | **2026-12-14**: DSH 0.3.0-rc.2 (Windows, Electron Desktop), профиль `uitest` с копией данных desktop, кит 2.43.0 из npm-артефакта. Повторный живой CDP-прогон: 13 частей бандла, `errors=[]`, `data-aurora="on"`, правый док `none` (сетка `280px 1160px 0px`), панель сеанса отсутствует, `Ctrl+K` — 10 действий, поиск «BIOS» → 2 сеанса из каталога, `↓`+`Enter` открывает «BIOS 4004, EXPO и разгон ПК»; 390×844 — `scrollWidth=clientWidth=390`, палитра 374×690, FAB навыков над композером. Отчёт: [TEST-2.43.0.md](TEST-2.43.0.md) |
| `0.3.0-rc.1` | поддерживается (2.43.0) | **2026-12-14**: DSH Desktop 0.3.0-rc.1, профиль `desktop`, 25 плагинов (13 клиентских частей в `client.js`), 38 навыков. Aurora Shell: правая панель и панель сеанса убраны, `Ctrl+K`-палитра, редизайн; живой CDP-прогон 1440/1024×768/768×1024/844×390/390×844, light/dark, 0 горизонтального скролла; действия палитры (сессия, инструменты, навыки, вложения, настройки, тема, новая сессия) и `localStorage["dsh-aurora:off"]="1"` проверены. Ограничение: полнотекстовый `ctx.sessions.search` в штатной сборке выключен (`session-query-sqlite openAt: never`) — палитра ищет по названию из `ctx.sessions.list`. Отчёт: [TEST-2.43.0.md](TEST-2.43.0.md) |
| `0.2.2-rc.3` | поддерживается (2.23.27–2.24.1) | **2026-11-13**: установка kit 2.23.26 из npm в web-профиль, bundle applied; в rc.3 `ctx.subagents` лишился `list()`, а `startActivation()` принимает плоский spec — 2.23.27 поддерживает обе формы (mock-регрессия `tools/rc3-compat-tests.mjs`); полный живой прогон — см. [TEST-2.23.27.md](TEST-2.23.27.md). **2.24.1** вбирает 2.23.28/2.23.29 (глобальный web-quality контракт, `browser_qa matrix=full`, board lock) и удаляет пресет «Веб-разработчик», добавленный в 2.24.0; отчёт — [TEST-2.24.1.md](TEST-2.24.1.md) |
| `0.2.2-rc.1` | работает (2.31.0) | **проверено 2026-12-01**: 21 плагин, 35 навыков, `/kit status` — 21/21; новые `/kit doctor`, `/kit plan`, `/kit tune`; интерактивный `install.ps1 -Plan -Json` проверен на временном `DSH_HOME` (ничего не пишет); `npm run measure` и гейт версий `npm run check:release`; полный `npm test` — зелёный. Отчёт: [TEST-2.31.0.md](TEST-2.31.0.md) |
| `0.2.1-rc.5` | работает | **2.2 проверена вживую**: память проектов (авто-распознавание, автоскан, `brief`/`scan`, `/memory`, redaction), Skills Studio, Token Lab, автопилот, 25 навыков, синхронизация навыков с бэкапом |
| `0.2.2-rc.1` | работает (2.2.1+) | **проверено 2026-11-06**: установка из репозитория, 4 плитки, 25 навыков, редактор с бэкапом, Token Lab (27 217 токенов / 24 узла), Peak Guard (карточка + бейдж), Session Move, Profile Transfer, память проектов (`/memory`, `scan.json`, дайджест), автопилот после фикса формата `user/message`, обновление 2.2.0 с сохранением правки навыка и `/kit status` (7/7). Отчёт: [TEST-0.2.2.md](TEST-0.2.2.md) |
| `0.2.2-rc.1` | работает (2.7.2) | **проверено 2026-11-10**: 14 плагинов, 6 клиентских частей, 30 навыков, `/kit status` (14/14), полный `npm test` (включая 39 guardrails, browser QA, GitHub review, repo map, checkpoints, plan mode), 49 тестов переноса профиля, 35 тестов GitHub-моста, сборка и проверка клиента, `npm pack` и установка из tarball |
| `0.2.2-rc.1` | работала (2.3.0) | **проверено 2026-11-09**: 8 плагинов, 6 клиентских частей, 25 навыков, `/kit status` (8/8), 49 тестов переноса профиля, 35 тестов GitHub-моста; досье с другой машины подхватывается без дубля |
| новее `0.2.2-rc.3` | `0.3.0-rc.1` и `0.3.0-rc.2` проверены (2.43.0); остальные 0.3.x — не проверялись | API плагинов меняется; см. «Если сломалось» и строки `0.3.0-rc.1`/`0.3.0-rc.2` |

## Политика обновлений

- **Нет жёстких версий DSH.** Пакет не объявляет `engines.dsh` и не тянет `@deepseek-ai/*`: диапазон сам стал бы причиной «плагины несовместимы» после обновления клиента.
- **Нет потери правок.** Навыки обновляются по SHA-256-манифесту; изменённые пользователем остаются нетронутыми, перед заменой — бэкап. Состояние: `~/.dsh/skills/.dsh-kit-skills.json`; команда `/kit conflicts`.
- **Изоляция.** Каждый дочерний хост-плагин монтируется отдельно; каждая клиентская часть набора изолирована — ошибка одной не снимает остальные. Диагностика: `window.__DSH_DESKTOP_KIT__`, `doctor.ps1`.
- **Проверка перед релизом.** Матрица выше обновляется отчётом `docs/TEST-<версия>.md`; для нового DSH прогоняются установка из репозитория, все 21 плагин и `/kit status`.
- **Откат.** Предыдущая версия ставится поверх; навыки возвращаются из `.dsh-kit-backups/skills/`. Полный протокол — [UPGRADING.md](UPGRADING.md).

### 0.2.2-rc.1: что отличается

- `user/message` storing: Message лежит в `event.data`, а не в `event.data.message`; автопилот теперь читает оба формата и дополнительно смотрит `session.snapshotEvents()`.
- Путь рабочей области по умолчанию на русской Windows создаётся с битой кодировкой (`Р”РѕРєСѓРјРµРЅС‚С‹`) и не существует — это дефект 0.2.2, не пакета; для теста путь заменён.
- Headless-профиль по умолчанию использует `deepseek-official` API-key route; без `DEEPSEEK_API_KEY` ход падает `MISSING_CREDENTIAL`. Web-профиль с `deepseek-account` работает.

### 0.2.2-rc.3: что отличается

- `ctx.subagents` больше не отдаёт `list()`: провайдер ищется через `getProvider("spawn"|"fork")`. Нельзя строить работу на перечислении провайдеров.
- `subagents.startActivation()` принимает плоский spec (`provider`, `parent`, `prompt`, `signal`, `cwd`, `agentOptions`, `childId`, `delivery`); вложенный `request` больше не читается. 2.23.27 определяет форму по наличию `list()` и поддерживает обе.
- `subagents.interrupt(targetSessionId, { kind: "user" })` — authority без `parentSessionId`; лишнее поле игнорируется, откат не требуется.

## Что использует 2.x

| Возможность DSH | Где используется | Проверено |
|---|---|---|
| `sidebar.footer.action` | общий стек плиток | да |
| `shell.overlay` | каталог, Token Lab, мобильная кнопка | да |
| `ctx.tokenMeter.measure(session)` | точный замер контекста | да, 0.2.1-rc.5 |
| `ctx.systemPrompt.context()` + `assemblyContext.agent.session` | автопилот навыков | да |
| `ctx.sessions.get/list` | выбор живой сессии | да |
| `ctx.skills` / `~/.dsh/skills` | каталог и загрузка навыков | да |
| `ctx.workingDirectory.get(session)` | корень проекта для памяти | да |
| `ctx.systemPrompt.context()` (дайджест) | память проектов | да |
| `ctx.commands.register` | `/remember`, `/memory` | да |
| `session/event` (`user/message`, `turn/end`) | автожурнал и recall | да |
| `connection.rpc.call` + `connection.fetch.register` | RPC плагинов | да |
| `window.__ModuleLoader__.load({id, factory})` | клиентский бандл | да |

## Почему после обновления было «плагины несовместимы»

Старый профиль после импорта содержал:

- `dependencies` с точными версиями `@deepseek-ai/dsh-experimental-*` = `0.2.1-rc.5`;
- `dsh.profile.bundles` с теми же experimental-бандлами.

DSH 0.2.2 при старте проверяет `engines.dsh` и peer-диапазоны зависимостей профиля. Пакеты, собранные под `0.2.1-rc.5`, не проходят проверку — клиент отказывается их грузить и показывает «плагины несовместимы». Профиль при этом может быть пересоздан в минимальный (`dsh-base` + `dsh-web-app`), и все локальные плагины исчезают из списка.

В этом репозитории таких зависимостей нет: пакет не тянет `@deepseek-ai/*` и не фиксирует версии. Поэтому установка из «Плагинов» проходит проверку совместимости.

## Что изменилось в 0.2.2 и как учтено

| Изменение | Как учтено |
|---|---|
| Русская локаль `ru` встроена | плагин не регистрирует свою копию, если `ru` уже есть; иначе перезапись словарей ломала штатные экраны |
| Слоты сайдбара и настроек | проверено: `sidebar.footer.action`, `sidebar.workspaces.session.menu.item`, `shell.overlay`, `settings.section`, `conversation.composer.dock`, `conversation.session.header.utilities` существуют в 0.2.2 |
| Сервис аккаунта | `remote.account` присутствует в `dsh-client-ui-settings-account` 0.2.2 |
| Фасад `window.__ModuleLoader__.load({id, factory})` | сохранён в 0.2.2; рукописные бандлы грузятся наравне со сборкой tsdown |
| Проверка `engines.dsh` | поле не задаётся: без объявленного требования установка не блокируется |

## Как проверялось

1. Собран профиль `probe` из шаблона `web` в изолированном `DSH_HOME`.
2. `dsh plugin --profile probe add <репозиторий>` — установка прошла без `incompatible-version`.
3. В `package.json` добавлен bundle `dsh-desktop-kit`, `--dump-config` показал host-ряд.
4. Запущен `dsh --profile probe --no-open --port 58888`.
5. В HTML boot-графа присутствует `dsh-desktop-kit/client.js`.
6. Headless Chromium + CDP: `EXCEPTIONS []`, ни одной неактивированной записи, `window.__DSH_PEAK_GUARD__` и `window.__DSH_SESSION_MOVE__` — объекты, режим пика `peak` (09:0x МСК).
7. После старта хоста в `DSH_HOME/skills` появились все 30 навыков.
8. **2.0:** пакет поставлен в живой профиль `desktop` через Plugin Manager (локальная папка), хост применился без перезапуска; Skills Studio сохранила и откатила навык (бэкап в `.dsh-kit-backups`), Token Lab показал фактический замер 402k токенов, автопилот выдал маршрут по сообщению; `node tools/smoke-tests.mjs` — 2/2, `skill-cost --check` — все ядра в бюджете.
9. **2.1:** `node tools/memory-tests.mjs` — распознавание, скан, redaction, дайджест, `brief`/`scan`, авто-блок; живой профиль перезагружен, для проекта `dsh` создан `scan.json` и блоки `AUTO-SCAN`.

## Если сломалось на новой версии

1. Проверьте `doctor.ps1`: нет ли в профиле закреплённых `@deepseek-ai/*` версий.
2. Обновите пакет: `git pull`, затем в «Плагинах» удалите и поставьте заново.
3. Если DSH изменил имена слотов, плитки просто не отрисуются, а остальное продолжит работать: каждая часть изолирована.
4. Аварийный обход проверки совместимости (на свой риск): `dsh plugin --profile desktop allow-version <пакет@версия> --dsh-version <версия> --accept-risk`.
