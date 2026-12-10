---
name: service-desk-ui
description: "UI Service Desk: где править вёрстку и темы, дизайн-токены, состояния и адаптив, сборка, скриншоты и визуальная проверка."
whenToUse: "Любая правка интерфейса, тем, вёрстки, SCSS/JS или UX-текстов Service Desk; визуальный баг и проверка перед сдачей."
user-invocable: true
---

# UI/UX Service Desk

## 0. Когда применять
- Любая правка интерфейса, тем, вёрстки, SCSS/JS или UX-текстов.
- Новая страница, форма, таблица, дашборд; визуальный баг.
- Перед сдачей UI нужны скриншоты и проверка тем.

## 1. Главное

**Где править**
- Каркас (меню/шапка/футер): `themes/default/views/layouts/app.blade.php` (темы — только палитры; отдельных папок тем нет).
- Страницы: `themes/default/views/*` (dashboard, news, reminders, users, access), `resources/views/*` (auth/login, errors/403, phonebook, partials, pagination), `modules/*/resources/views/*` (namespace `tickets::`).
- Стили: `resources/scss/app.scss` — вход; `_tokens.scss` — токены, `_ui-refresh.scss` — новые правила, `_legacy.scss` — только база.
- JS: `resources/js/app.js` (+ Bootstrap, React-виджеты); сборка `npm run build` — без неё production 500 и тесты падают.
- Иконки: `public/themes/default/icons/*.svg`; шрифты: `public/fonts`.

**Дизайн-правила**
- Прямые углы (radius 0), спокойная медицинская палитра; 4 палитры: light/dark/contrast/modern.
- Состояния: hover, focus-visible, active, disabled, loading, empty, error.
- Адаптив: ≤560px — одна колонка; ≤960px — меню сверху; >960px — сайдбар; широкие таблицы — `.table-wrap`.
- Под полем — `.field-help` (одно предложение, без терминов); ошибки — `.field-error`; обязательные — `label-required`.
- Не `{!! !!}` для пользовательского контента — только `@html` (HtmlSanitizer).
- Тексты по-русски, коротко; кнопки — глаголом («Создать заявку», «Сохранить»).
- Контраст AA, клавиатура и focus-visible; иконки — SVG, не эмодзи; без horizontal scroll на 390.

**Проверка UI**
1. `php artisan serve --port=8125`; вход `admin@example.com/admin` / `user@example.com/user`.
2. Playwright: `...\default-workspace\tools\e2e` → `npx.cmd playwright test`.
3. Скриншоты desktop 1440 и mobile (Pixel 7 / 390), светлая и тёмная темы; смотреть через `read_image`.
4. Проверить пустые состояния, длинные тексты, кириллицу, ошибки форм, фокус.
5. «До/после» — в `...\default-workspace\audit\screenshots`.

**Полезное**
- Прошлые скриншоты: `%USERPROFILE%\.dsh\memory\projects\service-desk\screenshots\`.
- Валидация: `lang/ru/validation.php` (`resources/lang` нет).

## 2. Куда грузить дальше
`wow-design` — арт-направление/токены; `design-critique` — аудит UI; `service-desk-testing` — E2E; `service-desk-conventions` — инварианты.

## 3. Гейт перед сдачей
- [ ] Правка в правильном слое; `npm run build` выполнен.
- [ ] 4 палитры/темы, состояния, адаптив 1440/390 проверены.
- [ ] `.table-wrap`, `.field-help`, `.field-error`, `label-required` на месте.
- [ ] `@html` вместо `{!! !!}`; тексты по-русски, кнопки-глаголы.
- [ ] Скриншоты light/dark 1440/390 сняты и просмотрены; overflow нет.
