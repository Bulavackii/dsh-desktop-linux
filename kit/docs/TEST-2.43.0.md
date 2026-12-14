# DSH Desktop Kit 2.43.0 — проверка

**Дата:** 2026-12-14 · **Node:** v24.16.0 · **DSH:** 0.3.0-rc.1 и 0.3.0-rc.2 (Windows, Electron Desktop) · **Платформа:** Windows 11.
**Предмет:** Aurora Shell (новый плагин `dsh-aurora-shell`), 25 плагинов, 38 навыков.

## Что проверено

| Проверка | Команда | Результат |
|---|---|---|
| Синтаксис клиента и хоста | `node --check plugins/dsh-aurora-shell/client.js`, `index.js` | OK |
| Юнит-тесты Aurora Shell (пакет, хост, монтаж, сборка, словари, команды, доступность, escape-hatch) | `node tools/aurora-shell-tests.mjs` | **241 проверка, OK** |
| Сборка и проверка клиентского бандла | `npm run build:client && npm run check:client` | 13 частей, `inject: slots, locale, connection, remote, remote.account, remote.fileReferences`, OK |
| Полный набор кита | `npm test` | **56/56 шагов, 64 с, OK** (parallel) |
| Версии и доки | `npm run check:release` | OK для 2.43.0 |
| Замеры | `npm run measure` | 25 плагинов, 38 навыков, 61 611 токенов каталога |
| Живой UI-прогон | CDP-стенд на DSH 0.3.0-rc.1 (`ui.mjs`, headless Chrome 158) и повторно на 0.3.0-rc.2 | см. ниже |

## Живой UI-прогон

Стенд: изолированный `DSH_HOME` с копией профиля `desktop` (без `dsh-desktop-host`), тот же DSH 0.3.0-rc.1, те же 13 плагинов в `client.js`, тот же набор сессий; кит 2.43.0 установлен в `node_modules/dsh-desktop-kit`. Запуск — `dsh --profile uitest --no-open --port 63999`, вход headless Chrome по launch-URL из лога.

### Состояния и поведение

| Проверка | Результат |
|---|---|
| Нет правого дока | `[data-rightbar-col]`, `[data-sidebar-right-panel]`, `[data-sidebar-right-expand]` → `display:none`, сетка `280px 1160px 0px`, `data-rightbar-collapsed` |
| Нет плавающей панели сеанса | `[data-session-panel]`, `[data-session-panel-toggle]`, `[data-chat-aside]` → `display:none`; `dsh.sessionPanel.pinned=false` |
| Шорткат дока подавлен | `Ctrl+Alt+B` → док остаётся свёрнутым, атрибуты `data-aurora-rightbar="off"` |
| Палитра `Ctrl+K` | `role=dialog`, `aria-modal=true`, фокус в поле; 10 действий; `combobox` + `listbox` + `option`, `aria-activedescendant` |
| Клавиатура палитры | `Tab` → кнопка «Закрыть» → `Tab` → поле (ловушка); `ArrowUp` с первого пункта → последний; `Esc` закрывает, фокус возвращается в композер |
| Поиск сеансов | «BIOS» → 2 сеанса из каталога (`ctx.sessions.list`), `ArrowDown` + `Enter` открыл «BIOS 4004, EXPO и разгон ПК»; при выключенном FTS показывается честная подсказка вместо пустоты |
| Действия палитры | «Новая сессия» → выбран новый сеанс; «Инструменты» → хаб kit; «Навыки» → каталог; «Файлы» → пикер `@`-ссылок; «Настройки» → окно настроек; тема «тёмная»/«светлая» → `color-scheme` и `data-aurora-theme` меняются |
| Kill switch | `localStorage["dsh-aurora:off"]="1"` + reload → атрибуты сняты, правый док и кнопка раскрытия снова видны; снятие ключа возвращает Aurora |
| Тема | светлая и тёмная (`prefers-color-scheme`), акценты `#0b6b5c` / `#4fd1b5` |
| Ошибки консоли | нет ошибок регистрации; `window.__DSH_DESKTOP_KIT__.errors` пуст |

### Адаптив и overflow

Проверено на 1440×900, 1024×768, 768×1024, 844×390, 390×844 (главная, чат, палитра):

| Ширина | `scrollWidth / clientWidth` | Overflow | Примечание |
|---|---|---|---|
| 1440×900 | 1440 / 1440 | 0 | сайдбар 280, чат 1160, правого трека нет |
| 1024×768 | 1024 / 1024 | 0 | сайдбар 280, палитра 682 |
| 768×1024 | 768 / 768 | 0 | рельс 56, плитки и подпись «Инструменты» скрыты, палитра 682 |
| 844×390 | 844 / 844 | 0 | рельс 56, палитра 682×283 |
| 390×844 | 390 / 390 | 0 | drawer закрыт, палитра — нижний лист на всю ширину, тапы 48 px |

Элементы вне вьюпорта на 390/768 — только скрытые содержимым сайдбара (`tl-tile-*`, меню аккаунта), не создают прокрутки.

### Скриншоты

В `plugins/dsh-aurora-shell/docs/images/`:

![Aurora Shell: экран новой сессии](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/home-1440.png)

![Aurora Shell: командная палитра Ctrl+K](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-1440.png)

| Палитра, тёмная тема | Палитра, 390 |
|---|---|
| ![Палитра в тёмной теме](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-dark-1440.png) | ![Палитра на телефоне](https://cdn.jsdelivr.net/gh/Bulavackii/dsh-desktop-linux@kit-v2.43.0/kit/plugins/dsh-aurora-shell/docs/images/palette-390.png) |

- `home-1440.png` — новый экран сессии (список сеансов в сайдбаре размыт для публикации);
- `palette-1440.png`, `palette-dark-1440.png`, `palette-390.png` — командная палитра;
- рабочие скриншоты стенда (вне пакета): `.dsh/live-ui/` — `after-chat-1440.png`, `after-chat-dark-1440.png`, `after-tools-hub-1440.png`, `after-settings-1440.png`, `m2-768-chat.png`, `m2-390-chat.png`, `final-off-1440.png`, `final-new-session-1440.png`.

### Hero-баннер (`assets/hero-2.43.html`)

Исходник обложки 2400×1260 — адаптивная страница (двухколоночная на ≥1100 px, одноколоночная на телефоне/планшете), из неё рендерится `docs/images/hero-2.43.png`.

| Проверка | Результат |
|---|---|
| `browser_qa action=audit matrix=full` | 390×844, 844×390, 768×1024, 1024×768, 1440×900: **overflow 0/5, console errors 0, markup 0**, покрытие matrix 4/4 |
| `browser_qa action=a11y` | PASS: serious 0, moderate 0, minor 0, фокус виден |
| `browser_qa action=interact` | PASS: 4/4 шага (h1, изображение, данные страницы, скриншот) |

Скриншоты аудита: `.dsh/live-ui/audit-hero/`.

## Полный набор

### Повторная проверка на DSH 0.3.0-rc.2

После обновления DSH до `0.3.0-rc.2` кит 2.43.0 установлен в живой профиль (`dsh plugin --profile desktop add dsh-desktop-kit@2.43.0`)
и проверен на изолированном стенде с тем же рантаймом:

| Проверка | Результат |
|---|---|
| Бандл и регистрация | `__DSH_DESKTOP_KIT__` v2.43.0, 13 частей, `errors=[]`; `data-aurora="on"` |
| Правый док и панель сеанса | `none` / `none` / `none`; сетка `280px 1160px 0px`; `[data-session-panel]` отсутствует |
| Палитра | `Ctrl+K` → 10 действий, фокус в поле; ввод «BIOS» → 2 сеанса (`СЕАНСЫ`), `↓`+`Enter` открыл «BIOS 4004, EXPO и разгон ПК» |
| 390×844 | `scrollWidth = clientWidth = 390`; палитра 374×690; FAB навыков `top=632` (над композером) |
| Действия и kill switch | без изменений: палитра, тема, настройки, новая сессия; `localStorage["dsh-aurora:off"]="1"` снимает слой |

Скриншоты rc.2: `.dsh/live-ui/rc2-home-1440.png`, `rc2-palette-search-1440.png`, `rc2-chat-1440.png`, `rc2-home-390.png`, `rc2-palette-390.png`.

`npm test` (parallel, 56 шагов) — **56/56 passed in 64s** (2026-12-14, Node v24.16.0, Windows 11),
включая `tools/aurora-shell-tests.mjs` (241 проверка), `tools/smoke-tests.mjs` (13 частей бандла,
слоты Aurora и версия 2.43.0) и `tools/check-release-consistency.mjs` (OK для 2.43.0).

## Ограничения и риски

- **Полнотекстовый поиск сеансов в DSH 0.3.0-rc.1 выключен по умолчанию** (`session-query-sqlite openAt: never` в `dsh-base`). Палитра всегда ищет по названию через `ctx.sessions.list`; `ctx.sessions.search` подключается автоматически, если индекс включён в профиле. В интерфейсе это честно подписано.
- **Селекторы Aurora привязаны к DSH 0.3.0-rc.1/rc.2**: `data-*`-атрибуты DSH и CSS-модули этих версий (на rc.2 проверено — работают без изменений). При обновлении DSH проверьте правый док, панель сеанса и шапку; при расхождении — временно `localStorage["dsh-aurora:off"]="1"`.
- **Протестировано только на Windows 11 / Electron Desktop.** Linux/macOS для Aurora не проверялись.
- **Удаление дока — осознанный выбор пользователя.** Если нужны «Файлы рабочей области», терминал или журнал сеанса, верните док через `localStorage["dsh-aurora:rightbar"]="on"`; вложения из рабочей области при этом доступны и без дока (кнопка в композере и палитра).
- **CSS-модули** в DSH генерируют хешированные имена; стили Aurora используют их вместе с `data-*`-атрибутами и ARIA-селекторами. Это тот же приём, что уже применяет `dsh-gkb-ru-ui` с 2.2.
