# AURORA — дизайн-кит для WOW-UI

Дизайн-система для интерфейсов, которые должны выглядеть дорого и уместно **с первого раза**.
Пять пресетов, две темы, типографика Lora + Golos Text + Unbounded, полный набор компонентов
и три эталонные страницы. Чистый HTML5 + CSS + vanilla JS: **без сборки, CDN и внешних запросов**.

```
projects/design-kit/
├── showcase.html              # витрина дизайн-системы (главный артефакт)
├── pages/
│   ├── hospital.html          # эталон: премиальный лендинг клиники (aurora)
│   └── dashboard.html         # эталон: Service Desk, product UI (graphite, light/dark)
├── assets/
│   ├── css/
│   │   ├── tokens.css         # токены: цвет/типографика/отступы/эффекты (Lead, не менять)
│   │   ├── fonts.css          # @font-face локальных шрифтов (Lead, не менять)
│   │   ├── base.css           # reset, сетка, типографика, утилиты (Lead, не менять)
│   │   ├── components.css     # все компоненты и состояния (этот кит)
│   │   └── pages.css          # стили эталонных страниц и витрины
│   ├── js/
│   │   └── kit.js             # тема/пресет, reveal, tabs, модалка, меню, toast, демо-состояния
│   └── fonts/*.woff2          # Golos Text, Lora, Unbounded (OFL)
├── screenshots/               # скриншоты 1440/390, light/dark + full-page
└── README.md
```

## Быстрый старт

1. Откройте **`showcase.html` двойным кликом** — всё работает по `file://`, без сервера.
2. Оттуда — ссылки на `pages/hospital.html` и `pages/dashboard.html`.
3. Тема переключается кнопкой-«луной/солнцем» в шапке (запоминается в `localStorage`).
   Пресеты на витрине — сегментированный переключатель `Aurora · Graphite · Editorial · Warm · Swiss`.
4. На эталонных страницах пресет закреплён: клиника — `aurora`, дашборд — `graphite`.

## Пресеты и темы

Пресет — атрибут `<html data-preset="...">`, тема — `<html data-theme="light|dark">`.
Все цвета/шрифты/радиусы/тени берутся из `tokens.css`.

| Пресет | Когда | Настроение | Display | Акцент |
|---|---|---|---|---|
| `aurora` | клиника, культура, премиум-сервис | тихая роскошь, тепло, доверие | Lora | изумруд `#0E6E5E` + медь |
| `graphite` | продукт, SaaS, дашборды | точность, плотность, контроль | Unbounded | мята/изумруд |
| `editorial` | медиа, истории, лендинги | журнал, характер | Lora | вермильон |
| `warm` | сервис для людей, забота | человечность, крем | Lora | терракота |
| `swiss` | строгий корпоративный, B2B | сетка, контраст | Golos 700 | красный |

Под бренд меняются **только** переменные акцента (см. `tokens.css`):
`--accent`, `--accent-hover`, `--accent-press`, `--accent-soft`, `--accent-ink`, `--accent-contrast`.
Правило: контраст `--accent` ↔ `--accent-contrast` ≥ 4.5:1; `--accent-ink` — текст на `*-soft`.

## Как переиспользовать

### 1. Подключите базовые файлы (в этом порядке)

```html
<link rel="stylesheet" href="assets/css/tokens.css">
<link rel="stylesheet" href="assets/css/fonts.css">
<link rel="stylesheet" href="assets/css/base.css">
<link rel="stylesheet" href="assets/css/components.css">
<!-- pages.css — только если нужны паттерны эталонных страниц -->
```

### 2. Размечайте компонентами

```html
<button class="btn btn--primary">Записаться</button>
<button class="btn btn--secondary btn--sm">Отмена</button>

<div class="field">
  <label class="label" for="phone">Телефон</label>
  <input class="input" id="phone" type="tel" placeholder="+7 (___) ___-__-__">
  <span class="field__hint">Напомним за день до приёма.</span>
</div>

<span class="badge badge--success badge--dot">Решена</span>
<div class="card"><div class="card__body">…</div></div>
<div class="table-wrap"><table class="table">…</table></div>
```

Полный каталог классов — в оглавлении `components.css` (18 секций): кнопки, поля и формы,
бейджи/статусы, карточки/frame, таблицы, tabs, алерты, toast, модалка, меню/dropdown/tooltip,
крошки/пагинация/segmented, аватары/progress/skeleton/empty/timeline, KPI+sparkline,
каркас приложения (sidebar/topbar), hero-паттерны, списки и утилиты.

### 3. JS (только если нужны интерактивные состояния)

```html
<script src="assets/js/kit.js" defer></script>
```

Разметка «включает» поведение через data-атрибуты:

| Атрибут | Что делает |
|---|---|
| `data-theme-toggle` | переключатель светлой/тёмной темы |
| `data-preset-set="graphite"` | кнопка выбора пресета (на витрине) |
| `.reveal` + `data-delay="1..5"` | появление при скролле (stagger 60 ms) |
| `data-tabs` + `role="tab"/"tabpanel"` | tabs с клавиатурой (← → Home End) |
| `data-modal-open="#id"`, `data-modal-close` | модалка: Escape, focus trap, возврат фокуса |
| `data-nav-toggle="#nav"` + `.nav-scrim` | мобильное меню/drawer |
| `data-dropdown` + `data-dropdown-toggle` | dropdown-меню |
| `data-demo-loading`, `data-demo-toast` | демонстрация loading/toast (витрина) |
| `data-copy="значение"` | копирование значения в буфер + toast |

> **Почему не `<script type="module">`?** `kit.js` написан как ES2022-модуль (без импортов/экспортов),
> но подключается обычным `defer`-скриптом: Chrome блокирует внешние module-скрипты на `file://`,
> а страницы кита обязаны открываться двойным кликом. В ESM-проекте достаточно заменить тег на
> `type="module"` — код менять не нужно.

### 4. Иконки

Иконки — inline SVG-спрайт в начале `<body>` (stroke 1.6, 24×24), использование:
`<svg class="icon icon--sm" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-search"/></svg>`.
Скопируйте нужные `<symbol>` в свою страницу. Никаких эмодзи и внешних иконочных шрифтов.

### 5. Токены, а не магические числа

Отступы — `--sp-1…--sp-14`, кегли — `--text-*`/`--display-*`, контейнер — `--container*`,
радиусы — `--radius-*`, тени — `--shadow-*`, движение — `--dur*`/`--ease*`.
Новые значения добавляйте в `tokens.css` своего проекта, а не в компоненты.

## Эталонные страницы

### `pages/hospital.html` — aurora
Utility-бар → sticky-навигация → асимметричный hero 7/5 (serif-H1, «печать» с лицензией,
proof-строка) → редакционный нумерованный список направлений 01–08 с hover-подсветкой →
«Путь пациента» (4 шага) → 3 карточки врачей с монограммами → доверие (лицензии/оборудование/
страховки) → новости → CTA-полоса → футер с юр. информацией. Без фото — только типографика, SVG и монограммы.

### `pages/dashboard.html` — graphite
Тёмный сайдбар 248 px → топбар (крошки, поиск с ⌘K, уведомления, профиль) → 4 KPI со sparkline
и дельтой → SVG area-график SLA + донат «SLA 94,2 %» → таблица заявок (sticky-заголовок,
tabular-nums, SLA-таймеры, hover-действия, скролл на мобильном) → лента активности → загрузка смены → пагинация.
Полноценная светлая и тёмная тема.

## Качество и проверки

- **axe critical/serious = 0** на всех трёх страницах (WCAG AA по контрасту текста; интерактив ≥ 24 px,
  иконочные кнопки 44 px, focus-visible, aria, reduced-motion).
- **Нет горизонтального overflow** на 390 px; таблица скроллится внутри контейнера.
- Шрифты локальные, `document.fonts.status = loaded`; внешних запросов нет.
- Скриншоты снимаются готовыми инструментами из корня workspace:

```bash
node tools/design-qa/capture.mjs projects/design-kit/showcase.html  --name showcase  --out projects/design-kit/screenshots
node tools/design-qa/audit.mjs   projects/design-kit/showcase.html  --name showcase
```

`capture` даёт 6 кадров: desktop 1440×900, tablet 768×1024, mobile 390×844 × light/dark
(full-page); `--no-full` — только первый экран. `audit` — axe + overflow + тапы + шрифты + консоль.

### Скриншоты в `screenshots/`
- `showcase-1440-light.png`, `showcase-1440-dark.png`, `showcase-390-light.png` — first impression
- `hospital-1440-light.png`, `hospital-1440-dark.png`, `hospital-390-light.png`
- `dashboard-1440-light.png`, `dashboard-1440-dark.png`, `dashboard-390-light.png`, `dashboard-390-dark.png`
- `<page>-desktop|tablet|mobile-light|dark.png` — full-page для каждой страницы (18 файлов)

### Самооценка по рубрике (`tmp/design-research/04-critique-rubric.md`)

| # | Критерий | Showcase | Hospital | Dashboard |
|---|---|---|---|---|
| К1 | Первое впечатление / концепция | 5 | 5 | 5 |
| К2 | Иерархия и маршрут взгляда | 4 | 5 | 5 |
| К3 | Типографика | 5 | 5 | 4 |
| К4 | Цвет и контраст | 4 | 5 | 5 |
| К5 | Сетка и ритм | 5 | 5 | 5 |
| К6 | Воздух и плотность | 5 | 5 | 4 |
| К7 | Компоненты и состояния | 5 | 4 | 5 |
| К8 | Консистентность | 5 | 5 | 5 |
| К9 | Детали и полировка | 4 | 4 | 4 |
| К10 | Адаптив и мобильный | 4 | 4 | 4 |
| К11 | Доступность | 5 | 5 | 5 |
| К12 | Оригинальность vs польза | 5 | 4 | 5 |
| | **Средневзвешенный балл** | **4.67** | **4.78** | **4.69** |

Порог DoD (≥ 4.4, ни один критерий < 4) выполнен; axe critical/serious = 0; overflow 390 = 0.

## Принципы (не нарушать)

- **Типографика — герой.** Display ↔ body ↔ служебный текст: контраст масштабов, строка 60–72 ch,
  табличные цифры, капс-лейблы с трекингом.
- **Воздух — материал.** Секции 96–128 px, волосяные линии вместо рамок, асимметрия 7/5 и 8/4.
- **Один акцент.** Цвет работает на иерархию, а не на эффект; семантика статусов дублируется текстом.
- **Тени слоистые, радиусы по пресету**, не «всё rounded-3xl»; никакого стекла на каждом блоке.
- **Иконки — только inline SVG 1.5–1.6 px**, без эмодзи; фото и стоки не используются.
- **Motion 160–260 ms**, один easing, reveal 700 ms; `prefers-reduced-motion` уважается.
- **Копирайт — живой русский:** глаголы, конкретика, числа. Никаких «Инновационных решений» и Lorem ipsum.
- **Доступность:** контраст AA, focus-visible, aria, модалка с focus trap, тап-цели ≥ 24 px (иконочные — 44).

## Лицензии

Шрифты Golos Text, Lora, Unbounded — SIL Open Font License, файлы локальные
(`assets/fonts/LICENSE-*.txt`). Код кита можно свободно переиспользовать внутри проектов DSH.
Данные на эталонных страницах — вымышленные (демонстрационные), совпадения случайны.
