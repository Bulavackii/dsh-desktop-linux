# Stack Recipes — как встраивать AURORA в реальные проекты

> Часть навыка wow-design. ≈2.3k токенов. Читать, когда: встраиваешь кит в React/Laravel/Bitrix
> или статический HTML.

> Принцип: **не переписывай проект, а перенеси токены и компоненты**. Сначала посмотри, что уже есть
> (тема, переменные, UI-кит), и замапь новое на существующее. Ничего не ломать — часть дизайна.

## Универсальный перенос (любой стек)
1. Скопируй из `assets/kit/assets/css/`: `tokens.css`, `base.css`, `fonts.css` (и при необходимости `components.css`).
2. Подключи первыми в каскаде: `tokens → base → components → styles проекта`.
3. Если в проекте уже есть CSS-переменные — замапь:
   ```css
   :root{
     --brand-accent: var(--accent);
     --surface-page: var(--bg);
     --text-primary: var(--ink);
     --radius-md: var(--radius-card);
   }
   ```
4. Проверь, что ни один компонент проекта не использует «магические» цвета — замени на токены постепенно.
5. Тёмная тема: переключай `data-theme` на `<html>`; в проекте может быть свой механизм (class/`prefers-color-scheme`) —
   адаптируй, а не дублируй две системы.

## React + Vite (+ Tailwind, если есть)
- **Токены:** `src/styles/tokens.css` + `base.css` импортируются в `main.tsx`/`index.css`.
- **Tailwind v4:** в CSS вместо `tailwind.config`:
  ```css
  @import "tailwindcss";
  @theme {
    --color-bg: var(--bg);
    --color-surface: var(--surface);
    --color-ink: var(--ink);
    --color-accent: var(--accent);
    --color-line: var(--line);
    --font-display: var(--font-display);
    --font-sans: var(--font-body);
    --radius-card: var(--radius-card);
  }
  ```
  Тогда работают классы `bg-surface`, `text-ink`, `border-line`, `font-display`, `rounded-card`.
- **Компоненты:** один каталог `src/components/ui` (Button, Input, Select, Badge, Card, Table, Modal, Tabs,
  Toast, EmptyState). Варианты — через пропсы/`data-variant`, состояния — `data-state`, не через десятки классов.
- **Тёмная тема:** `useEffect` ставит `data-theme` на `document.documentElement`, значение в `localStorage`,
  первый рендер — из `prefers-color-scheme`.
- **Проверка:** `npm run dev` → `capture.mjs http://localhost:5173` (или нужный роут) + `audit.mjs`.
- **Тесты:** RTL — проверка доступных имён кнопок/полей, axe в Playwright/`vitest-axe`; скриншоты —
  `toHaveScreenshot` для ключевых экранов (опционально, если проект уже на Playwright).
- **Не тащи** тяжёлые UI-библиотеки ради дизайна: сначала токены и свои 8–12 компонентов.

## Laravel + Blade
- **Стили:** `resources/css/tokens.css`, `base.css`, `fonts.css`; `resources/css/app.css` импортирует их;
  `vite.config.js` уже собирает `app.css`. Шрифты — `resources/fonts/`, пути в `@font-face` относительные.
- **Layout:** `resources/views/layouts/app.blade.php` — `<html lang="ru" data-theme="{{ $theme ?? 'light' }}">`,
  `@vite(['resources/css/app.css','resources/js/app.js'])`, skip-link, header/footer partials.
- **Blade-компоненты:** `resources/views/components/ui/button.blade.php`:
  ```blade
  @props(['variant' => 'primary', 'size' => 'md', 'type' => 'button'])
  <button type="{{ $type }}" {{ $attributes->class(['btn', "btn--$variant", "btn--$size"]) }}>
    {{ $slot }}
  </button>
  ```
  Аналогично input/select/badge/card/table/empty/modal. Никаких inline-стилей.
- **Существующая вёрстка:** не заменяй весь шаблон. Добавь `resources/css/redesign.css` **после** старых стилей,
  переопределяй только проблемные компоненты; проверь все основные страницы.
- **Проверка:** `npm run build`, `php artisan serve`, скриншоты ключевых страниц (логин, список, карточка,
  формы, ошибки), обе темы. PHPUnit/фича-тесты не должны упасть — дизайн не меняет логику.
- **Blade-подводные камни:** экранирование в атрибутах, `@class([...])`, не ломать `old()`/`@error` в формах,
  CSRF остаётся, не переносить формы на JS без причины.

## Bitrix / Aspro («Медицинский центр 3.0» и др.)
- **Где править:** только `local/` (свой шаблон/компоненты) или кастомные файлы шаблона сайта;
  **не** трогать `/bitrix/` ядро и файлы маркетплейс-шаблона, которые перезапишутся обновлением.
- **CSS:** обычно `.../local/templates/<template>/styles/custom.css` или `template_styles.css`;
  подключай токены через `init.php`/`<link>`; селекторы скоупи под контейнер страницы
  (`.page-<name> .btn { ... }`), чтобы не сломать другие разделы и админку.
- **Шрифты:** положи в `local/templates/<template>/fonts/` и подключи `@font-face` с относительными путями;
  не тяни с CDN, если сайт работает в закрытом контуре.
- **Кэш:** после правок CSS/шаблонов чистить кэш (`Настройки → Очистить кэш` или удалить
  `/bitrix/cache/css/s1/<template>/`), иначе увидишь старое.
- **Проверка:** открыть живую страницу в браузере (desktop/mobile), проверить другие разделы (шапка/футер общие),
  админку не задеть. Для локальных наработок — статический HTML-снимок страницы.
- **Аспро-подводные камни:** свои классы `.btn`, `.card`, `--palette-*`, вложенные `.wrapper`/`.maxwidth`;
  проверяй каскад и `!important` (лучше без него), не ломай мобильное меню и попапы.
- **Контент:** заголовки h3 в анкетах/статьях не менять на h2 без необходимости — SEO-структура важна.

## Статический HTML (лендинг/прототип)
- Скопируй папку `assets/kit` → в проект; замени контент и бренд-акцент; оставь структуру и токены.
- Проверь `file://` (нет сборки): относительные пути, шрифты локально, никаких fetch/CDN.
- Дальше — `capture.mjs`/`audit.mjs`, скриншоты, правки по рубрике.

## Что считать «интеграцией» в отчёте
- Какие файлы добавлены/изменены (точные пути).
- Какие токены/переменные замаплены на существующую тему.
- Какие экраны проверены скриншотами (desktop/mobile, light/dark).
- Что не тронуто (логика, БД, роуты, чужие компоненты).
