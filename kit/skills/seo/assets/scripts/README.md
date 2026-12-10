# seo-audit — технический SEO-аудитор страницы

CLI-инструмент для проверки технического SEO, структурированных данных и Core Web Vitals одной страницы.
Работает через уже запущенный headless Chrome по CDP (`http://127.0.0.1:9333`) и общую инфраструктуру
`tools/design-qa/lib` (fallback-запуск браузера там же).

| | |
|---|---|
| Вход | локальный HTML-файл (`file://`) или URL (`http://`/`https://`) |
| Выход | `seo-audit.json` + `seo-audit.md` (или `<name>-seo-audit.*`) в `--out` (по умолчанию `tmp/qa-artifacts/`) |
| Коды выхода | `0` — нет critical/serious; `2` — есть critical/serious; `1` — сбой инструмента |

## Требования

- Node.js 24.
- Chrome с `--remote-debugging-port=9333` (уже запущен в окружении). Если CDP недоступен — auditor
  поднимет браузер из `ms-playwright` (Windows) или системный Chrome/Chromium (Linux/macOS).
- `playwright-core` нужно поставить самостоятельно: `npm install playwright-core` рядом со скриптами.
  В npm-пакете kit зависимостей нет. Альтернатива без установки — кроссплатформенный `browser_qa`.
- Переопределения: `--cdp <url>` / env `CDP_URL`, путь к браузеру — env `CHROME_PATH`.

## Быстрый старт

```powershell
cd %USERPROFILE%\Documents\deepseek-harness\default-workspace

# Локальная страница
node tools/seo-audit/seo-audit.mjs projects/design-kit/pages/hospital.html --name seo-hospital

# Реальный сайт (read-only, 1 страница)
node tools/seo-audit/seo-audit.mjs https://example.org/ --name seo-service-desk --max-links 80

# JSON в stdout (для автоматизации), логи — в stderr
node tools/seo-audit/seo-audit.mjs https://example.org/ --json > seo.json
```

## Опции

| Опция | Описание |
|---|---|
| `--out <dir>` | Каталог отчётов (по умолчанию `tmp/qa-artifacts`) |
| `--name <name>` | Имена файлов `<name>-seo-audit.json` / `<name>-seo-audit.md`; без `--name` — `seo-audit.json` / `seo-audit.md` |
| `--viewports <list>` | `desktop` (по умолчанию), `mobile`, или `1440x900,390x844` |
| `--max-links <n>` | Сколько same-origin ссылок проверить на битость (по умолчанию 80, максимум 400) |
| `--no-links` | Не проверять битые ссылки (быстрее) |
| `--no-robots` | Не запрашивать `robots.txt` / `sitemap.xml` |
| `--serve` | Отдать локальную страницу локальным HTTP-сервером (для `<script type="module">`/fetch) |
| `--cdp <url>` | CDP-эндпоинт (по умолчанию env `CDP_URL` или `http://127.0.0.1:9333`) |
| `--timeout <ms>` | Таймаут загрузки страницы (по умолчанию 30000) |
| `--json` | Полный JSON в stdout (логи — в stderr) |
| `-h, --help` | Справка |

## Что проверяется

### Meta и индексируемость
- `title`: наличие, длина 30–65 символов, отсутствие дублей `<title>` на странице;
- `meta description`: наличие, длина 70–160 символов, дубли;
- `html lang`: наличие и формат;
- `meta charset` / кодировка;
- `meta viewport`: наличие `width=device-width`, не блокируется ли зум;
- `robots` meta и `X-Robots-Tag`: `noindex` → **critical**, `nofollow` → moderate;
- `link rel="canonical"`: наличие, ровно один, абсолютный, self-referencing;
- `robots.txt`, `sitemap.xml` (только для http/https): доступность, `Disallow: /` для `*`,
  наличие URL страницы в sitemap (поддерживается sitemap-index + первый дочерний sitemap).

### Заголовки
- ровно один непустой `h1` (0 или >1 → serious);
- порядок `h1 → h2 → h3` без пропуска уровней.

### Open Graph / Twitter
- `og:title`, `og:description`, `og:image`, `og:url` (отсутствие → moderate);
- `og:image` абсолютный и не SVG (SVG соцсети не отображают);
- `twitter:card` (minor).

### JSON-LD schema.org
- валидность JSON (**critical** при ошибке парсинга), `@context`, `@type`;
- обязательные поля для типов: `Organization`, `MedicalClinic`/`MedicalOrganization`/`Hospital`/
  `LocalBusiness` (name + address), `MedicalWebPage`, `WebPage`, `WebSite`, `Physician`, `Article`/
  `NewsArticle`/`BlogPosting` (headline + author + datePublished), `FAQPage` (mainEntity → Question →
  acceptedAnswer.text), `BreadcrumbList` (itemListElement → position + name/item), `Product`;
- поддержка `@graph` и массивов.

### Изображения
- отсутствие `alt` (важно также для доступности);
- отсутствие `width`/`height` (риск CLS);
- `loading="lazy"` ниже первого экрана;
- доля устаревших форматов (PNG/JPEG/GIF) — рекомендация WebP/AVIF.

### Ссылки
- пустые анкоры без текста/`aria-label` (moderate);
- `href="#"`, пустой `href=""`, `javascript:` (moderate/minor);
- `target="_blank"` без `rel="noopener"` (minor);
- битые **same-origin** ссылки: HEAD-запрос (при 403/405/501 — GET), `4xx/5xx` и сетевые ошибки →
  **serious**; внешние ссылки не хаммерятся (только считаются);
- якоря `#id` без цели на странице (moderate);
- ссылки на `http://` (minor), mixed content на https (serious).

### hreflang
- формат (`ru`, `en-US`, `x-default`), абсолютность, дубли, наличие `x-default` (minor).

### Производительность / Core Web Vitals
- **LCP** через PerformanceObserver: >4 c → critical, >2.5 c → serious;
- **CLS** через PerformanceObserver: >0.25 → serious, >0.1 → moderate;
- TTFB, число длинных задач, размер HTML (150 КБ / 600 КБ), число запросов (100),
  суммарный вес (3 / 6 МБ), размер DOM (800 / 1500 элементов);
- render-blocking CSS (>4 в `<head>`) и синхронные скрипты в `<head>`;
- отсутствие gzip/brotli для HTML (только http/https);
- **INP** в headless-браузере не измеряется (нет взаимодействий) — отчёт явно это указывает;
  для INP использовать PageSpeed Insights / поле.

Severity: `critical` и `serious` влияют на код выхода (2), `moderate`/`minor` — нет.

## Как читать отчёт

`seo-audit.md` содержит:

1. **Вердикт** и метрики (LCP, CLS, TTFB, HTML, запросов, вес, DOM, HTTP-статус, код выхода).
2. **Что чинить в первую очередь** — топ-10 с готовыми рекомендациями.
3. **Сводка по категориям** (critical/serious/moderate/minor по meta, indexing, headings, schema, images, links, performance…).
4. Разделы: Meta и индексируемость, Заголовки, JSON-LD, Open Graph/Twitter, Изображения, Ссылки,
   hreflang, Производительность/CWV, Mixed content, robots.txt/sitemap.xml.
5. Таблица всех замечаний `severity | id | что не так`.

`seo-audit.json` — машиночитаемо: `summary` (counts, verdict, exitCode, metrics),
`issues[]` (`id`, `severity`, `category`, `help`, `fix`, `nodes`), `pages[]` (сырые данные по каждому
viewport: meta, headings, images, links, resources, perf), `schema`, `hreflang`, `robots`, `sitemap`,
`performance`, `meta`, `http`.

## Проверка инструмента на фикстуре

`fixtures/bad-seo.html` — намеренно проблемная страница: нет canonical/OG/JSON-LD, два H1, пропуск h2,
битый JSON-LD, noindex, картинки без alt, битые/пустые ссылки, http-ссылки, дубли title/description,
5 render-blocking CSS, блокирующий скрипт.

```powershell
node tools/seo-audit/seo-audit.mjs tools/seo-audit/fixtures/bad-seo.html --name seo-bad --max-links 20
# ожидается FAIL (exit 2): ≈2 critical, ≈9–10 serious, ≈10 moderate, ≈5 minor
```

## Результаты реальных прогонов (2026-11-04)

| страница | вердикт | critical | serious | moderate | minor | LCP | CLS |
|---|---|---:|---:|---:|---:|---|---|
| `projects/design-kit/pages/hospital.html` | FAIL | 0 | 1 (canonical) | 2 (OG, JSON-LD) | 2 | 924 мс | 0.003 |
| `projects/design-kit/pages/dashboard.html` | FAIL | 0 | 1 (canonical) | 2 (OG, JSON-LD) | 2 | 136 мс | 0.001 |
| `projects/design-kit/showcase.html` | FAIL | 0 | 1 (canonical) | 2 (OG, JSON-LD) | 4 | 984 мс | 0.000 |
| `https://example.org/` | FAIL | 0 | 3 (canonical, H1 нет, alt у 8 img) | 10 | 6 | 540 мс | 0.004 |

Демо-страницы дизайн-кита на `file://` не имеют canonical/OG/JSON-LD и не являются индексируемыми
продакшн-страницами — для них это ожидаемые замечания, инструмент показывает их корректно.
Для example.org найдено: нет `<h1>` на главной, нет canonical и JSON-LD, 8 изображений без alt,
25 без width/height, 22 ссылки с пустым href, 8 блокирующих скриптов в `<head>`, тяжёлый DOM (3426),
description 181 символ, `maximum-scale=1` блокирует зум, `og:image` — SVG, sitemap — индекс из 13 файлов.

## Ограничения

- Проверяется **одна страница**, это не краулер: не проверяются дубли между страницами, битые ссылки
  на другие страницы (только same-origin HEAD по ссылкам текущей страницы), вложенность.
- Внешние ссылки не запрашиваются (HEAD только same-origin) — чтобы не создавать нагрузку чужим сайтам.
- LCP/CLS зависят от окружения (headless + CDP, без троттлинга сети/CPU): сравнивать между итерациями
  в одном окружении, не как абсолютные полевые значения.
- INP не измеряется (нет пользовательских взаимодействий в headless).
- `robots.txt`/`sitemap.xml` проверяются только для `http(s)://` (для `file://` — раздел отчёта пуст).
- Sitemap-index забирает только первый дочерний sitemap (1 доп. запрос), наличие URL в остальных не проверяется.
- JSON-LD-валидация структурная (поля/типы), без полного schema.org-валидатора и без проверки E-E-A-T/YMYL
  контента; медицинская тематика требует отдельной экспертной проверки (см. скилл `seo`).
- Инструмент не заменяет PageSpeed Insights / Search Console (полевые данные, реальные пользователи).

## Состав каталога

```
tools/seo-audit/
  seo-audit.mjs            # аудитор
  fixtures/bad-seo.html    # фикстура с нарушениями
  README.md                # этот файл
```

Зависимость: `tools/design-qa/lib/{args,browser}.mjs` и `tools/design-qa/node_modules/playwright-core`
(единая QA-инфраструктура; при переносе инструмента в другой профиль — переносить вместе с `tools/design-qa`).
