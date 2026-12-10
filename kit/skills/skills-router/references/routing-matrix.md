# Триаж и матрица маршрутизации

> Часть навыка skills-router. ≈1 700 токенов. Читать, когда: нужно классифицировать задачу, выбрать скиллы по типу работы или по артефакту.
>
> Внешние навыки (`php-laravel`, `bitrix-aspro`, `css-scss`, `javascript-typescript`, `react`, `office`) вызывай только если они есть в каталоге навыков сессии; иначе применяй правила из профиля/памяти проекта.

## Триаж за 60 секунд
- **Что создаём/меняем?** Код, интерфейс, контент, данные, конфиг, документ, инфраструктура, плагин.
- **Какой стек?** PHP/Laravel, Bitrix/Aspro, JS/TS/React, Python, PowerShell, SQL, HTML/CSS.
- **Какие риски?** Данные/БД, безопасность/доступ, деньги, публичный контент, прод, необратимость.
- **Что пользователь увидит/измерит?** UI, SEO, скорость, отчёты, API.
- **Как проверим?** Тесты, скриншоты, аудит, ручной сценарий, бэкап/восстановление.
- **Какие артефакты на выходе?** Файлы, архив, релиз, документация, скриншоты.

## Полная матрица «тип задачи → скиллы»

| Тип задачи / триггер | Обязательные скиллы |
|---|---|
| **Любая задача** (старт и финал) | `skills-router`, `dev-workflow`; в конце — `code-review-checklist` |
| Планирование, ТЗ, анализ, декомпозиция, оценка, исследование | `requirements-and-planning` (+ `dev-workflow`) |
| Актуальные факты, новости, «что сейчас», цены, версии, законы, документация, конкуренты | `web-research` (+ профильный: `content-writing` / `seo` / `php-laravel` / `bitrix-aspro` по теме) |
| Любая вёрстка, UI, компонент, лендинг, дашборд, тема, адаптив | `wow-design`; ревью/апгрейд — `design-critique`; стили/каскад — `css-scss` |
| Любой веб-артефакт: страница, шаблон, URL, мета, контент, миграция сайта, лендинг, блог | `seo` (SEO по умолчанию) + `wow-design` (если UI) |
| Laravel / PHP / Blade / Eloquent / artisan | `php-laravel`; при UI — `wow-design`; при контенте — `seo` |
| Bitrix / Aspro / шаблоны сайта | `bitrix-aspro` + `seo` (+ `css-scss` при стилях) |
| React / JS / TS / Vite / Node / плагины DSH | `javascript-typescript` (+ `react` для React, `security-review` для плагинов) |
| БД, SQL, миграции, импорт/экспорт, восстановление | `database-safety` (+ проектный `service-desk-db-safety`); перед миграциями — бэкап |
| Тесты (unit/feature/E2E/визуальные), baseline | `testing-strategy` (+ `service-desk-testing` для Service Desk) |
| Баг, падение теста, «не работает» | `debugging-playbook`; тесты — `testing-strategy` |
| Аутентификация, авторизация, роли, загрузки, платежи, секреты | `security-review` (+ `code-review-checklist`) |
| Релиз, деплой, версия, архив, откат | `release-and-deploy` (+ `git-and-ci`, `service-desk-release` при необходимости) |
| Git, ветки, CI, теги, коммиты | `git-and-ci` |
| Документы Word/Excel/PowerPoint/PDF | `office` + соответствующий `office-*` |
| Изображения: обложки, иллюстрации, OG-карточки, генерация | `visual-studio` (MCP `imagegen`, локальный ComfyUI; текст/схемы — HTML-маршрут) |
| Проверка/аудит готового кода/UI | `code-review-checklist` + `design-critique` (UI) + `seo` (веб) |
| Анализ/исследование/сравнение вариантов | `requirements-and-planning` + `dev-workflow`; выводы фиксировать в память |

Несколько строк применимы одновременно — загрузи все: «новый лендинг на Laravel» → `php-laravel` + `wow-design` + `seo` + `testing-strategy` + `code-review-checklist`.

## Минимальный набор по артефактам

| Артефакт | Минимум |
|---|---|
| Новая страница/лендинг | `wow-design` + `seo` (+ `css-scss`, если правятся стили) |
| Новый компонент/UI-кит | `wow-design` (+ `react` / `javascript-typescript`) |
| Правка шаблона Bitrix | `bitrix-aspro` + `seo` (+ `wow-design` для UI) |
| Миграция/изменение схемы | `database-safety` + `php-laravel` (+ бэкап) |
| Новый API/форма/авторизация | `php-laravel` + `security-review` + `testing-strategy` |
| Плагин/скрипт автоматизации | `javascript-typescript` + `security-review` + `testing-strategy` |
| Релизный архив/выкатка | `release-and-deploy` + `git-and-ci` (+ `code-review-checklist`) |
| Тексты/статьи/анкеты для сайта | `seo` + `requirements-and-planning` (+ `wow-design`, если вёрстка) |
| Аудит существующего | `code-review-checklist` (+ `design-critique` / `seo` по объекту) |
