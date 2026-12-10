# dsh-browser-qa

Headless-проверка вёрстки для DSH-агента: скриншоты и адаптивный аудит
горизонтального переполнения и ошибок консоли через протокол Chrome DevTools.
Без Playwright и без внешних зависимостей — только встроенные модули Node.js.

## Зачем

Агент может сам проверить страницу перед сдачей: «нет ли горизонтального
скролла на 390/768/1440», «какие элементы вылезают», «что пишет консоль»,
«как это выглядит». Работает и с локальными HTML-файлами, и с http(s)-страницами.

## Требования

- **Chrome или Chromium-браузер**. На Windows плагин ищет:
  `CHROME_PATH` → `%ProgramFiles%\Google\Chrome\Application\chrome.exe` →
  `%ProgramFiles(x86)%\...` → `%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe` →
  Chrome Canary → Edge (`msedge.exe`) как Chromium-запасной вариант.
  Путь можно задать явно: `CHROME_PATH=C:\путь\chrome.exe` (переменная окружения
  процесса DSH).
- **Node 22+** — нужен встроенный `WebSocket` (в Node 24 он стабилен). DSH
  Desktop на Electron 44 запускает Node 24, отдельная установка Node не нужна.
  Если WebSocket недоступен, `browser_qa action=status` честно сообщит об этом.
- Работает и на macOS/Linux (стандартные пути Chrome/Chromium), но основные
  пути и проверки — под Windows.

## Инструмент `browser_qa`

Регистрируется один инструмент с тремя действиями. Параметры:

| Параметр | Тип | По умолчанию | Назначение |
|---|---|---|---|
| `action` | `"shot"` \| `"audit"` \| `"status"` | — (обязателен) | Что сделать |
| `url` | string | — | `http(s)`-адрес, `file://` или путь к локальному HTML (относительный — от cwd сессии) |
| `width` | integer | `1440` | Ширина viewport для `shot`, CSS px (200..3840) |
| `height` | integer | `900` | Высота viewport, CSS px (200..2160) |
| `widths` | integer[] | `[390, 768, 1440]` | Ширины для `audit`, CSS px (до 6 значений) |
| `outDir` | string | `<cwd>/.dsh/browser-qa` | Куда писать PNG; для `audit` — включает скриншоты |
| `fullPage` | boolean | `false` | Снимать всю страницу, а не viewport (высота обрезается на 16384 px) |
| `timeoutMs` | integer | `30000` | Таймаут загрузки страницы на одну ширину (3000..120000) |

### `status`

Находит браузер и возвращает путь, тип (Chrome/Edge), версию (через
`/json/version`), версию Node и наличие WebSocket. Ничего не сохраняет.
Пробный запуск Chrome занимает ~1–2 с и кэшируется на 5 минут.

### `shot`

Открывает страницу, выставляет viewport, сохраняет PNG и возвращает
`output.path`, `output.width`, `output.height`, `output.bytes`, а также
краткую сводку overflow и ошибок консоли. По умолчанию PNG кладётся в
`<cwd>/.dsh/browser-qa/`.

### `audit`

Для каждой ширины из `widths` заново открывает страницу (так корректно
срабатывают media queries и JS-перестройка), затем измеряет:

- `document.documentElement.scrollWidth` против `clientWidth` (допуск 1 px) —
  `horizontalOverflow.hasOverflow`, `overflowPx`;
- элементы, чей `getBoundingClientRect().right` выходит за viewport
  (`overflowingElements`: селектор, тег, id, классы, rect, насколько вылез,
  текст); максимум 25 в отчёте, всего просмотрено до 5000 элементов;
- ошибки консоли: `Runtime.consoleAPICalled` с `type=error/assert`,
  `Runtime.exceptionThrown` и `Log.entryAdded` уровня `error` (включая
  CSP-нарушения и сетевые ошибки); дедупликация, максимум 30;
- **разметка и доступность** (`markup`): дубли `id`, `<img>` без `alt`,
  поля без `label`/`aria-*`, ссылки и кнопки без доступного имени,
  пропуски уровней заголовков, несколько `h1`, отсутствие `lang`/`title`/
  `meta viewport`, положительный `tabindex`; до 60 issues на ширину;
- дополнительно: viewport, title, финальный URL, `loadTimedOut`, время загрузки.

Сводка: `summary.widthsChecked`, `widthsWithOverflow`, `overflowingElements`,
`consoleErrors`, `markupIssues`, `widthsWithMarkupIssues`, `failedWidths`,
`screenshots`.

**Скриншоты в audit — опционально:** они сохраняются по одной штуке на ширину
только если передан `outDir`. Без `outDir` audit работает быстрее и не пишет
файлов. `fullPage` действует и на audit, и на shot.

## UI gate

Плагин также ставит жёсткий gate на хуках:

- `fs/write-intent` / `fs/edit-intent` запоминают правки `.html`, `.css`,
  `.scss`, `.jsx`, `.tsx`, `.vue`, `.svelte`, `.astro`, `.mdx`;
- `tools/result` читает итог `browser_qa audit` (`overflow`, console, markup);
- на `agent/turn-stopping` грязная сессия получает `agent.steer(...)`:
  «запусти `browser_qa audit` на 390/768/1440, исправь overflow/console/markup
  и проверь снова»;
- ход закрывается только после **чистого** audit (0 overflow, 0 console,
  0 markup) или после 4 напоминаний — предохранитель от бесконечного цикла.

Это не запрет записи: агент может править, но не может молча завершить ход
после UI-правки без проверки.

## Примеры вызовов

```json
{ "action": "status" }
```

```json
{ "action": "shot", "url": "C:\\project\\dist\\index.html", "width": 390, "height": 844 }
```

```json
{
  "action": "audit",
  "url": "https://example.com/pricing",
  "widths": [390, 768, 1440],
  "outDir": "qa/browser",
  "timeoutMs": 45000
}
```

```json
{ "action": "audit", "url": "C:\\project\\index.html", "widths": [390, 1440], "fullPage": true, "outDir": "qa/browser" }
```

## Куда сохраняются PNG

- `shot` без `outDir`: `<cwd-сессии>/.dsh/browser-qa/`.
- `audit` без `outDir`: ничего не сохраняется (только отчёт).
- `audit` с `outDir` (или `shot` с `outDir`): указанный каталог, абсолютный или
  относительно cwd сессии; создаётся при необходимости.
- Имя файла: `<slug>-<ширина>x<высота>[-full]-<YYYYMMDD-HHmmss>-<hex>.png`,
  например `localhost-390x844-20261109-205501-a1b2c3.png`. `slug` берётся из
  хоста и пути URL или из имени локального файла.
- Размеры PNG — ровно CSS-пиксели viewport (`deviceScaleFactor=1`), поэтому
  390-px скриншот получается 390 px шириной (а не 500, как при
  `chrome --screenshot` на Windows).

## Ограничения

- **CSP.** Плагин не обходит Content-Security-Policy страницы: если CSP
  запрещает собственные inline-скрипты/шрифты/картинки сайта, в отчёте будут
  соответствующие console errors. Сам замер выполняется через
  `Runtime.evaluate` DevTools и CSP страницы не блокируется.
- **Авторизация.** Профиль браузера временный, cookies нет. Приватные
  страницы, за логином или с SSO, вернут редирект на страницу входа — это
  ожидаемо. Для проверки таких страниц нужен публичный staging/preview URL.
- **`file://`.** Локальные HTML открываются (флаг
  `--allow-file-access-from-files` включён), но Chrome ограничивает часть
  возможностей file-страниц: ES-модули и `fetch` к локальным файлам могут
  блокироваться CORS, часть API недоступна. Относительные `src`/`href`
  обычно работают — `file://`, `../../`, внешние CDN подключаются.
- **SPA и асинхронность.** Плагин ждёт `load`, `document.readyState=complete`
  и шрифты (`document.fonts.ready`, не дольше ~1.75 с), затем снимает замер.
  Бесконечные таймеры, ленивые секции и контент, появляющийся через 5+ секунд
  после load, могут не попасть в кадр — это не полноценный E2E-раннер.
- **Интерактивность.** Нет кликов, скроллинга, ввода и навигации по шагам.
  Только загрузка страницы и измерение.
- **Псевдоэлементы, `transform`, `position: fixed`.** Overflow считается по
  реальным DOM-элементам; `::before/::after` не перечисляются, а элементы
  внутри контейнеров с `overflow-x != visible` (карусели, таблицы со скроллом)
  считаются «содержимыми» и в список вылезающих не попадают.
- **`fullPage`.** Ограничен 16384 px по высоте и ширине (лимит поверхности
  Chrome); при превышении `output.clipped=true`. Full-page снимок включает и
  горизонтально переполненную область, поэтому может быть шире viewport.
- **Антибот/headless-детект.** Некоторые сайты (Cloudflare и т.п.) отдают
  headless-браузеру заглушку или блокируют его — аудит покажет то, что увидел.
- **Windows.** Определение путей и очистка процессов рассчитаны в первую
  очередь на Windows; на Linux/macOS поддерживаются базовые пути, но тесты
  прогонялись на Windows.

## Безопасность и уборка

- Каждый вызов запускает отдельный Chrome с временным `--user-data-dir` и
  случайным `--remote-debugging-port=0`; порт слушает только `127.0.0.1` и
  живёт внутри одного вызова.
- Профиль пользователя не затрагивается; cookies, история и расширения из
  обычного Chrome не используются.
- После каждого вызова (включая ошибку и отмену) браузер убивается
  (`taskkill /T /F` при необходимости), временный профиль удаляется с
  ретраями; на случай аварийного завершения DSH есть `exit`-guard.
- Внешних сетевых запросов, кроме самой проверяемой страницы, нет; телеметрии
  нет.

## Тесты

```bash
node tools/browser-qa-tests.mjs
```

- Чистые хелперы (всегда): параметры инструмента, viewport/widths/timeouts,
  нормализация URL и путей, имена файлов, PNG-заголовок, shaping overflow- и
  console-отчётов, summary и текст.
- Реальный Chrome smoke (если Chrome/Edge найден; иначе SKIP):
  временный HTML с намеренным overflow 1200 px и `console.error`; проверяются
  overflow на 390/768, отсутствие overflow на 1440, найденный элемент
  `#wide`, пойманная ошибка консоли, PNG на каждую ширину, точные размеры
  `shot`, fullPage выше viewport, `status` с путём/версией, вызов через
  зарегистрированный инструмент и отсутствие оставшихся временных профилей.

## Устройство

```
plugins/dsh-browser-qa/
  index.js          — регистрация инструмента browser_qa (inject: ["tools"])
  lib/qa.js         — чистые хелперы: URL/viewport/widths, overflow-probe,
                      console-события, отчёты, текст
  lib/cdp.js        — минимальный CDP-клиент на встроенном WebSocket
  lib/chrome.js     — поиск Chrome, запуск headless с temp-профилем,
                      /json/version|list, очистка процессов и профиля
  lib/pages.js      — shot/audit/status: навигация, viewport, скриншоты, сборка отчёта
  cordis.patch.yml  — host-патч для standalone-установки bundle
```

## Диагностика

- `Chrome/Edge not found` — установите Chrome или задайте `CHROME_PATH`
  (полный путь к `chrome.exe`); `status` покажет список проверенных путей.
- `has no built-in WebSocket` — Node в рантайме DSH старше 22; нужен Node 22+
  (в актуальном DSH Desktop уже Node 24).
- Таймауты на медленных страницах — увеличьте `timeoutMs` (до 120000).
- `loadTimedOut: true` в отчёте означает, что `load` не успел за таймаут, но
  замер всё равно сделан по текущему DOM.
- Если временный профиль не удалился (`warnings` в ответе), повторите позже:
  обычно антивирус/индексатор Windows держит файл не больше секунды.
