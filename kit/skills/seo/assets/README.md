# assets — что здесь лежит и как пользоваться

## Структура

```
assets/
  snippets/
    meta.blade.php                 — Blade-компонент <x-seo.meta> целиком (title/desc/canonical/robots/OG/Twitter/JSON-LD)
    jsonld-organization.json       — Organization + MedicalClinic (граф сайта, @id организации)
    jsonld-medical-clinic.json     — филиал/главный корпус (локальное SEO: адрес, geo, часы)
    jsonld-medical-webpage.json    — MedicalWebPage (услуга/статья: аудитория, специальность, рецензент, даты)
    jsonld-physician.json          — Physician + Person (профиль врача)
    jsonld-faq.json                — FAQPage (валидно, но rich results в Google отключены с 07.05.2026)
    jsonld-breadcrumb.json         — BreadcrumbList (совпадает с видимыми крошками)
    robots.txt                     — эталон robots.txt для Битрикс-сайта + частые ошибки
    sitemap.xml                    — sitemap-индекс (по разделам)
    sitemap-urlset-example.xml     — пример одного urlset с правилами
  scripts/
    README.md                      — контракт интерфейса для seo-audit.mjs (делает qa-toolsmith, task-5)
```

## Правила использования

1. **Всё в snippets — эталоны, не «заливать как есть».** Везде плейсхолдеры: телефон `+7-495-000-00-00`,
   адрес «ул. Новая, д. 12», лицензия `ЛО-77-01-000000`, geo, sameAs. Замените на реальные данные из
   карточки организации/Яндекс Бизнеса — **один формат NAP по всему сайту**.
2. **JSON-файлы — чистый JSON** (без комментариев и висящих запятых), чтобы можно было сразу вставить
   в `<script type="application/ld+json">` или прогнать валидатором. Пояснения — в `references/structured-data.md`
   и в этом README.
3. **Один Organization на сайт.** Узел ставится на главной, на остальных страницах используется ссылка
   `{"@id": "https://example.org/#organization"}`. Не дублируйте организацию с разными телефонами.
4. **Разметка = видимый контент.** Даты, цены, рейтинги, ФИО — только то, что есть на странице.
5. **Проверять после вставки:** https://search.google.com/test/rich-results и https://validator.schema.org.
6. **`medicalSpecialty`** — значения enum `MedicalSpecialty`: `Oncologic` (не `Oncology`), `Neurologic`,
   `Cardiovascular`, `PrimaryCare`, `Radiography`, `Surgical`… Полный список — https://schema.org/MedicalSpecialty.
7. **Даты** — ISO 8601 (`2026-10-20`), время события — с часовым поясом (`2026-04-12T09:00:00+03:00`).
8. **URL** — абсолютные, https, тот же хост, что canonical/sitemap.

## Статусы разметки в Google на 2026

| Тип | Что даёт сейчас |
|---|---|
| `BreadcrumbList` | крошки в сниппете на **десктопе** (на мобильных не показываются с 01.2025) |
| `Organization` / `MedicalOrganization` | данные организации для знания/логотипа, доверие |
| `MedicalClinic` / `LocalBusiness` | локальные данные; `aggregateRating` собственных отзывов в rich results не показывается |
| `Physician` | связывание сущности врач↔организация, данные для ИИ-ответов |
| `MedicalWebPage` | аудитория/специальность/рецензент/даты — сигналы E-E-A-T |
| `Article` / `NewsArticle` | расширенный сниппет статьи (дата, автор, изображение) |
| `FAQPage` | **rich results отключены 07.05.2026**; разметка валидна, помогает пониманию |
| `Event` | rich results для офлайн-событий (онлайн больше не поддерживается) |
| `HowTo`, `SpecialAnnouncement` | не использовать (удалены) |

## Битрикс/Aspro: как вставлять

- `meta.blade.php` — пример для Laravel; в Битриксе логика та же, но через
  `$APPLICATION->SetPageProperty('title'|'description'|'canonical')` и `AddHeadString(...)`.
- JSON-LD вставляйте в `header.php` шаблона `local/templates/aspro-allcorp3medc/` (через `AddHeadString`)
  или в шаблон компонента; данные берите из свойств инфоблока (`SEO_TITLE`, `SEO_DESCRIPTION`, `ADDRESS`,
  `PHONE`, `LICENSE`), а не хардкодьте.
- `robots.txt` и `sitemap.xml` в Битриксе **генерируются модулем «Поисковая оптимизация»** — файлы здесь
  нужны как эталон для сверки, а не для копирования поверх автогенерации.

## Скрипты

`scripts/` — место для инструмента `seo-audit.mjs` (делает qa-toolsmith, task-5). Контракт — в
`scripts/README.md`. Пока файла нет, проверяйте страницу вручную по `references/audit-checklist.md`.
