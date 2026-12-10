---
name: wow-design
description: "Дизайн-директор: арт-направление, токены AURORA, композиция, типографика, петля скриншот-критики. Загружать до вёрстки."
whenToUse: "Любой новый или изменяемый UI: страница, лендинг, дашборд, форма, компоненты, темы, адаптив, «сделай красиво»."
user-invocable: true
---

# WOW-DESIGN — дизайн-директор

> Дорого и уместно с первого раза. Красота = ясность, иерархия, доверие; ВАУ без потери удобства.

## Контракт
1. **Арт-бриф до кода** (5–10 мин): аудитория, задача, 3 слова, 1–2 референса, анти-референс, пресет,
   signature-деталь. Шаблон — `references/design-brief-template.md`.
2. **Кит AURORA**, не палитра с нуля: 5 пресетов, локальные Golos Text / Lora / Unbounded,
   `assets/kit/assets/css/tokens.css`, `base.css`, `fonts.css`, `components.css`; бренд — только
   `--accent*` и шрифт;
   без CDN и внешних картинок.
3. **Только токены**, без 13/17/22px.
4. **Петля:** capture → `read_image` → рубрика → 5–10 правок с числами → capture;
   **≥2 итерации, первый вариант не сдаётся**.
5. **Гейт:** рубрика ≥4.4/5 и все ≥4; axe 0 critical/serious; 390 без overflow; light/dark; клавиатура.
6. **Отчёт:** скриншоты + rationale.

## Бриф и пресет
`aurora` клиника/премиум — Lora, изумруд+медь · `graphite` SaaS/дашборд — Unbounded, мята ·
`editorial` медиа — Lora, вермильон · `warm` забота — Lora, терракота · `swiss` B2B — Golos 700, красный.
Signature — ровно одна: цифры, номерные секции, монограмма, вертикальный лейбл, необычный
разделитель, зерно.
Палитры и do/don't — `references/quick-presets.md`.

## Процесс
1. Бриф.
2. Токены; в чужой теме замапь переменные и добавь недостающие, не перекрашивай всё;
   контраст 4.5:1 (крупный 3:1), фокус видим.
3. Сетка 12, контейнер 1200–1360; hero 7/5–8/4: kicker (капс 11–12px) → H1 `clamp(3rem,7vw,6rem)` →
   lead ≤52ch → 2 CTA → 3–4 факта → типографический якорь (типографика/SVG, не сток-фото);
   секции `clamp(64px,8vw,128px)`, hairline; карточки — только для равнозначных; данные —
   tabular-nums, правые числа.
4. Семантика, один `h1`, `lang="ru"`; 7 состояний, формы с error + help; иконки SVG 1.5–1.6,
   у кнопок-иконок `aria-label`; без эмодзи и Lorem.
5. Проверка через встроенный кроссплатформенный `browser_qa` (работает на Windows, Linux и macOS):
   `browser_qa action=shot` для скриншотов 1440/768/390, `action=audit matrix=full` для overflow и
   консоли, `action=a11y` для контраста/имён/тап-таргетов. Правки — до гейта.
   (Скрипты `assets/scripts/*.mjs` оставлены как справка: они требуют внешний `node_modules`
   и не входят в поставку — в npm-пакете их зависимостей нет.)
6. 390: `.table-wrap`, тапы 40–44; Tab/Escape/focus, focus trap в модалках, alt; reduced-motion;
   dark — отдельная палитра, AA.
7. Сдача: 1440/768/390 light/dark + rationale.

Числа ремесла (шкала, строка, тени, радиусы, motion, состояния) — `references/principles.md`.

## Рычаги и антипаттерны
3–5 из 8: типоконтраст, редакционная сетка, одна смелая деталь, материальность, точные данные,
микродетали, движение, копирайт-результат; детали — `references/wow-levers.md`.
Запрещено: фиолетовые градиенты, 3 одинаковые карточки, glassmorphism, эмодзи, радиусы 24–32,
Bootstrap/Shadcn-дефолт, центрированный hero с блобами, gradient-text, контраст <4.5, стоковые фото,
карусели. Полные 42 — `references/anti-patterns.md`.

## Стеки
React+Tailwind: CSS-переменные, `@theme`, `data-state`. Laravel: `tokens.css`, не ломать `old()`.
Bitrix: только `local/`, чистка кэша. Рецепты — `references/stack-recipes.md`.

## Нужно → файл → ≈токенов
| Нужно | Файл | ≈токенов |
|---|---|---|
| Бриф | `design-brief-template.md` | 0.9k |
| Пресеты | `quick-presets.md` / `presets.md` | 1.6k / 2.7k |
| 76 правил | `principles.md` | 11.5k |
| Рубрика | `critique-rubric.md` | 7.4k |
| Антипаттерны | `anti-patterns.md` | 9k |
| Референсы | `inspiration.md` | 7.9k |
| Стеки | `stack-recipes.md` | 2.3k |
| Visual QA | `visual-qa.md` | 1.7k |
| Рычаги | `wow-levers.md` | 1k |
| Отчёт | `report-template.md` | 0.4k |

Кит — `assets/kit/` (`showcase.html`, `pages/hospital.html`, `pages/dashboard.html`); нет проекта —
начни с эталонной страницы.

## Гейт
- [ ] Бриф и signature.
- [ ] 5 секунд: что это и куда нажать; один акцент.
- [ ] Типографика 60–72ch, tabular-nums; состояния, формы, empty/loading.
- [ ] Скриншоты 1440/768/390, light/dark.
- [ ] 390: overflow 0, тапы 40–44, ничего не обрезано.
- [ ] Dark — отдельная палитра, AA.
- [ ] Axe 0 critical/serious; клавиатура.
- [ ] Рубрика ≥4.4, все ≥4; антипаттернов нет.

Правка чужого UI — сначала `design-critique`, «до», P0→P1, минимальные правки, «до/после».
Отчёт — `references/report-template.md`.
