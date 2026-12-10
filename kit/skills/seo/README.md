# SEO-скилл (`seo`) — установка и карта

Полноценный скилл «SEO-эксперт» для агента: техническое SEO, on-page, структурированные данные, E-E-A-T/YMYL
(медицина), контент, стек-рецепты (Laravel/Blade, Bitrix/Aspro, React/Vite, статика), аудит и измерение.
Правило скилла: **любой веб-артефакт (страница, шаблон, мета, URL, контент) пишется с SEO по умолчанию**.

Актуальность: **04.11.2026** (Google Search Central + Яндекс Вебмастер + schema.org + web.dev).
Спорные/меняющиеся места в текстах помечены «проверить на актуальной версии».

## Установка

1. Скопировать каталог в скиллы DSH:
   `projects/seo-skill/` → `%USERPROFILE%\.dsh\skills\seo\`
   (SKILL.md в корне, `references/`, `assets/` — рядом).
2. Проверить каталог скиллов: скилл должен появиться как `seo` (frontmatter: `name: seo`,
   `whenToUse`, `user-invocable: true`).
3. Агент загружает его через tool `skill` перед любой веб-задачей; глобальный контракт в `~/.dsh/AGENTS.md`
   §1b требует загружать `seo` для любого веб-артефакта.
4. Инструмент `assets/scripts/seo-audit.mjs` добавляет qa-toolsmith (task-5) — контракт интерфейса уже
   зафиксирован в `assets/scripts/README.md`.

## Что внутри

| Файл | Назначение |
|---|---|
| `SKILL.md` | контракт «SEO по умолчанию», процесс 8 шагов, матрица по типам страниц, SEO-GATE, антипаттерны, шаблоны title/description, Google vs Яндекс, lite-режим |
| `references/technical-seo.md` | краулинг/индексация, статусы, robots.txt, sitemap, canonical, дубли, пагинация, фасеты, hreflang, CWV, JS/SPA, лог-анализ, миграции URL, топ-20 ошибок |
| `references/on-page.md` | title/description/H1–H6, URL, структура страницы услуги, изображения, анкоры, OG/Twitter, крошки, сниппет, примеры «плохо→хорошо» |
| `references/structured-data.md` | JSON-LD: граф сайта, BreadcrumbList, MedicalWebPage, Physician, MedicalClinic, Service/MedicalProcedure, FAQPage, Article, Event, Product + что устарело в 2026 + валидация |
| `references/eeat-medical.md` | YMYL: авторство врачей, рецензент, даты, источники, дисклеймеры, лицензия, локальная клиника (NAP, Яндекс Бизнес, 2ГИС, GBP), 152-ФЗ/38-ФЗ, чек-лист YMYL-гейта |
| `references/stack-recipes.md` | Laravel/Blade (SeoData, meta-компонент, sitemap/robots-роуты, 301, кэш), Bitrix/Aspro (SEO-шаблоны инфоблоков, canonical, 404, редиректы, robots/sitemap, кэш), React/Vite (Astro/Next/SPA), статика, nginx/.htaccess, проверки |
| `references/content-seo.md` | SEO-бриф, интенты, семантика/кластеры (Вордстат, Москва), структура лендинга и статьи, перелинковка, CTA, freshness, локализация, ИИ-ответы, редакционный процесс |
| `references/audit-checklist.md` | 107 проверок P0/P1/P2 по 12 областям + **автоматизируемые проверки (seo-audit.mjs)** + шаблоны отчёта + приоритизация |
| `references/measurement.md` | GSC, Яндекс Вебмастер, GA4/Метрика, KPI, «до/после», UTM, мониторинг/алерты, шаблоны отчётов |
| `assets/snippets/` | `meta.blade.php`, JSON-LD (организация, клиника, врач, MedicalWebPage, FAQ, крошки), `robots.txt`, `sitemap.xml` + urlset |
| `assets/README.md` | как пользоваться сниппетами, статусы разметки в 2026, особенности Битрикса |
| `assets/scripts/README.md` | контракт `seo-audit.mjs`: интерфейс, выходные файлы, схема JSON, список проверок |

## Ключевые правила (краткая версия)

1. Каждая страница: `title`, `description`, `canonical`, `robots`, OG, **один H1**, семантика, JSON-LD, `alt`,
   внутренние ссылки, читаемый URL — иначе страница не готова.
2. Интент важнее ключевых слов; один интент = один URL, без каннибализации.
3. Медицина = YMYL: автор-врач, рецензент, даты, источники, дисклеймер, без обещаний излечения.
4. SEO-данные — в **исходном HTML** (SSR/SSG), а не после JS.
5. Любая смена URL — только с 301 + обновлением sitemap и внутренних ссылок.
6. **Google + Яндекс сразу**: ИКС, регион, Clean-param, Яндекс Бизнес; не оптимизируй под одного.
7. Проверяемо: Rich Results Test / Schema validator / GSC / Вебмастер / PSI — а не «я добавил meta».
8. 2026: FAQ rich results отключены (07.05.2026), HowTo удалён, llms.txt Google не использует,
   AI Overviews/AI Mode учитываются в общем трафике GSC.

## Проверка комплектности

- [x] SKILL.md с frontmatter (`name`, `description`, `whenToUse`, `user-invocable`), 8 шагов, гейт, антипаттерны.
- [x] 8 файлов в `references/` (technical, on-page, structured-data, eeat-medical, stack-recipes, content-seo,
      audit-checklist, measurement).
- [x] 107 проверок с P0/P1/P2 + порог сдачи + шаблон отчёта.
- [x] Готовые сниппеты и README для assets.
- [x] Русский рынок (Google + Яндекс) и медицинский YMYL учтены в каждом релевантном файле.
- [x] Ссылки на первоисточники; спорные данные помечены «проверить».
