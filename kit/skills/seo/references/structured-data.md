> Часть навыка seo. ≈8 700 токенов. Читать, когда: добавляешь JSON-LD — шаблоны Organization, BreadcrumbList, MedicalWebPage, Physician, MedicalClinic, Service, FAQPage, Article; что не размечать; валидация.

# Структурированные данные (JSON-LD) — шаблоны и правила

> Разметка помогает поисковикам и ИИ-системам **понять сущности** страницы: кто вы, где вы, какие услуги, кто врач,
> что за статья. Она не «поднимает позиции», но улучшает понимание, сниппеты (где они ещё работают) и цитируемость
> в ИИ-ответах. Правило №1: **разметка = видимый контент**, слово в слово по смыслу.

## 0. Правила, которые важнее шаблонов

1. **JSON-LD**, а не микроразметка/RDFa: проще, не ломает вёрстку, рекомендован Google.
2. Один `<script type="application/ld+json">` на сущность или один `@graph` — оба варианта валидны.
3. `@context: "https://schema.org"` (https, не http); `@id` — абсолютный URL с `#`-фрагментом для связывания
   сущностей в граф (`#organization`, `#website`, `#webpage`, `#physician-ivanov`).
4. **Абсолютные URL** во всех `url/item/image/logo/sameAs/mainEntityOfPage`.
5. Даты — ISO 8601: `2026-11-04` или `2026-11-04T10:00:00+03:00`. Время события — с часовым поясом.
6. Цены — число + `priceCurrency: "RUB"`; не пиши «от 4500 ₽» в `price` (число `4500`, а «от» — в описании/Offer
   `priceSpecification` если нужно).
7. **Не размечай невидимое**: рейтинги, отзывы, цены, которые не показаны пользователю на странице.
8. Не дублируй сущность с разными данными на одной странице (два `Organization` с разными телефонами — ошибка).
9. Валидируй **после каждого изменения**: Rich Results Test + Schema Markup Validator. Ошибка в JSON = весь блок
   игнорируется.
10. Разметка **не заменяет** on-page: title/description/H1/текст остаются главными.

## 1. Схема «граф сайта» (главная + все страницы)

На каждой странице удобно отдавать `@graph` с тремя узлами — Organization, WebSite, WebPage — и связями.
Все остальные сущности (`Physician`, `Article`, `Service`) ссылаются на `#organization`/`#webpage`.

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["MedicalOrganization", "MedicalClinic"],
      "@id": "https://example.org/#organization",
      "name": "Городская клиническая больница №31",
      "alternateName": "организация",
      "url": "https://example.org/",
      "logo": {
        "@type": "ImageObject",
        "url": "https://example.org/upload/logo-512.png",
        "width": 512,
        "height": 512
      },
      "image": "https://example.org/upload/building-1200x630.jpg",
      "description": "Многопрофильная больница в Москве: консультации, диагностика, стационар.",
      "telephone": "+7-495-000-00-00",
      "email": "info@example.org",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "ул. Новая, 12",
        "addressLocality": "Москва",
        "addressRegion": "Москва",
        "postalCode": "105005",
        "addressCountry": "RU"
      },
      "geo": { "@type": "GeoCoordinates", "latitude": 55.7654, "longitude": 37.6543 },
      "openingHoursSpecification": [{
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Monday","Tuesday","Wednesday","Thursday","Friday"],
        "opens": "08:00",
        "closes": "20:00"
      }],
      "areaServed": { "@type": "City", "name": "Москва" },
      "medicalSpecialty": ["Cardiovascular", "Oncologic", "Neurologic", "PrimaryCare"],
      "isAcceptingNewPatients": true,
      "sameAs": [
        "https://vk.com/service-desk",
        "https://t.me/service-desk",
        "https://yandex.ru/maps/org/00000000000"
      ],
      "hasCredential": {
        "@type": "EducationalOccupationalCredential",
        "credentialCategory": "Лицензия на осуществление медицинской деятельности",
        "identifier": "ЛО-77-01-000000",
        "validFrom": "2024-01-15"
      }
    },
    {
      "@type": "WebSite",
      "@id": "https://example.org/#website",
      "url": "https://example.org/",
      "name": "организация — официальный сайт",
      "inLanguage": "ru-RU",
      "publisher": { "@id": "https://example.org/#organization" }
    },
    {
      "@type": "WebPage",
      "@id": "https://example.org/uslugi/mrt-golovy/#webpage",
      "url": "https://example.org/uslugi/mrt-golovy/",
      "name": "МРТ головного мозга в организация",
      "isPartOf": { "@id": "https://example.org/#website" },
      "about": { "@id": "https://example.org/#organization" },
      "inLanguage": "ru-RU",
      "breadcrumb": { "@id": "https://example.org/uslugi/mrt-golovy/#breadcrumb" }
    }
  ]
}
```

Примечание: `hasCredential` — schema.org-свойство `Organization` (используется и в `EducationalOccupationalProgram`);
для лицензии это самый «чистый» способ показать её не текстом. Если валидатор ругается — вынеси лицензию
в `identifier` или оставь видимым текстом (доверие важнее разметки).

## 2. `BreadcrumbList` — на всех внутренних страницах

```json
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "@id": "https://example.org/uslugi/mrt-golovy/#breadcrumb",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Главная", "item": "https://example.org/" },
    { "@type": "ListItem", "position": 2, "name": "Услуги", "item": "https://example.org/uslugi/" },
    { "@type": "ListItem", "position": 3, "name": "МРТ", "item": "https://example.org/uslugi/mrt/" },
    { "@type": "ListItem", "position": 4, "name": "МРТ головного мозга" }
  ]
}
```

- Обязательны `position`, `name`, `item`; последний элемент — без `item` (текущая страница).
- Совпадает с видимыми крошками и с URL-структурой.
- Google: крошки показываются **только на десктопе** (с 01.2025), на мобильных — нет.

## 3. `MedicalWebPage` — медицинский контент (услуга, статья, направление)

Рекомендуемый тип для страниц о здоровье: связывает контент с аудиторией, специализацией, рецензентом и датой
проверки — это сигналы E-E-A-T и данные для ИИ.

```json
{
  "@context": "https://schema.org",
  "@type": "MedicalWebPage",
  "@id": "https://example.org/uslugi/mrt-golovy/#webpage",
  "url": "https://example.org/uslugi/mrt-golovy/",
  "name": "МРТ головного мозга: показания, подготовка, цена",
  "description": "Как проходит МРТ головного мозга, кому показано, как подготовиться, сколько стоит в организация.",
  "inLanguage": "ru-RU",
  "isPartOf": { "@id": "https://example.org/#website" },
  "about": { "@type": "MedicalCondition", "name": "Заболевания головного мозга" },
  "mainContentOfPage": { "@type": "WebPageElement" },
  "audience": { "@type": "MedicalAudience", "audienceType": "Patient" },
  "medicalAudience": "https://schema.org/Patient",
  "specialty": "https://schema.org/Neurologic",
  "lastReviewed": "2026-10-20",
  "reviewedBy": {
    "@type": "Physician",
    "@id": "https://example.org/vrachi/petrov-sergey/#physician",
    "name": "Петров Сергей Николаевич",
    "jobTitle": "Врач-рентгенолог",
    "url": "https://example.org/vrachi/petrov-sergey/"
  },
  "datePublished": "2025-02-10",
  "dateModified": "2026-10-20",
  "breadcrumb": { "@id": "https://example.org/uslugi/mrt-golovy/#breadcrumb" },
  "potentialAction": {
    "@type": "ReserveAction",
    "target": "https://example.org/zapis/"
  }
}
```

Специальности (`specialty`) — из enum `MedicalSpecialty`: `Cardiovascular`, `Oncologic` (не «Oncology»!),
`Neurologic`, `Gastroenterologic`, `Endocrine`, `Gynecologic`, `Urologic`, `Otolaryngologic`, `Dermatology`,
`Pediatric`, `Psychiatric`, `PrimaryCare`, `Surgical`, `Rheumatologic`, `Hematologic`, `Pulmonologic`
(проверять точные URI в schema.org/MedicalSpecialty — список полный, не выдумывай кастомные URL).

## 4. `Physician` — профиль врача

```json
{
  "@context": "https://schema.org",
  "@type": ["Physician", "Person"],
  "@id": "https://example.org/vrachi/ivanov-ivan/#physician",
  "name": "Иванов Иван Иванович",
  "jobTitle": "Врач-кардиолог",
  "description": "Кардиолог с 18-летним стажем, кандидат медицинских наук.",
  "url": "https://example.org/vrachi/ivanov-ivan/",
  "image": "https://example.org/upload/vrachi/ivanov-ivan.jpg",
  "telephone": "+7-495-000-00-01",
  "medicalSpecialty": "https://schema.org/Cardiovascular",
  "availableService": [
    { "@type": "MedicalProcedure", "name": "ЭКГ" },
    { "@type": "MedicalProcedure", "name": "Эхокардиография" }
  ],
  "worksFor": { "@id": "https://example.org/#organization" },
  "hospitalAffiliation": { "@id": "https://example.org/#organization" },
  "alumniOf": {
    "@type": "CollegeOrUniversity",
    "name": "РНИМУ им. Н. И. Пирогова"
  },
  "memberOf": {
    "@type": "Organization",
    "name": "Российское кардиологическое общество"
  },
  "knowsAbout": ["Артериальная гипертензия", "Ишемическая болезнь сердца", "Аритмии"],
  "identifier": {
    "@type": "PropertyValue",
    "name": "Сертификат специалиста",
    "value": "№ 000000"
  },
  "isAcceptingNewPatients": true,
  "sameAs": ["https://example.org/vrachi/", "https://vk.com/..."]
}
```

Правила:
- `worksFor`/`hospitalAffiliation` — ссылка на `@id` организации (единый граф).
- Не придумывай стаж/учёную степень; только из анкеты врача (`memory/DOCTOR-QUESTIONNAIRES-FORMAT.md`).
- `image` — реальное фото врача (согласие на публикацию!) либо фото не выводится и поле опускается.
- Для персональных данных (фото, образование) соблюдай 152-ФЗ и согласия — разметка публична.

## 5. `MedicalClinic` / `Hospital` + `LocalBusiness`-поля (локальное SEO)

`MedicalClinic` наследует свойства `MedicalBusiness`/`LocalBusiness` — адрес, часы, гео, телефон работают.
Для главной и страницы «Контакты/Филиалы» используй отдельный узел на каждый филиал.

```json
{
  "@context": "https://schema.org",
  "@type": "MedicalClinic",
  "@id": "https://example.org/kontakty/#clinic",
  "name": "организация — главный корпус",
  "url": "https://example.org/kontakty/",
  "image": "https://example.org/upload/building-1200x630.jpg",
  "telephone": "+7-495-000-00-00",
  "priceRange": "₽₽",
  "currenciesAccepted": "RUB",
  "paymentAccepted": "Наличные, банковская карта, ДМС, ОМС",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "ул. Новая, 12",
    "addressLocality": "Москва",
    "postalCode": "105005",
    "addressCountry": "RU"
  },
  "geo": { "@type": "GeoCoordinates", "latitude": 55.7654, "longitude": 37.6543 },
  "hasMap": "https://yandex.ru/maps/org/00000000000",
  "openingHoursSpecification": [{
    "@type": "OpeningHoursSpecification",
    "dayOfWeek": ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],
    "opens": "08:00",
    "closes": "20:00"
  }],
  "medicalSpecialty": ["Cardiovascular", "Oncologic"],
  "isAcceptingNewPatients": true,
  "parentOrganization": { "@id": "https://example.org/#organization" },
  "sameAs": ["https://yandex.ru/maps/org/00000000000", "https://2gis.ru/moscow/firm/000000000000000"]
}
```

**Важно про отзывы:** Google показывает «звёзды» из `aggregateRating`/`review` для LocalBusiness **только если
отзывы о других организациях**; собственные отзывы о себе Google в rich results не показывает (self-serving
reviews policy). Накрученные рейтинги — риск ручных санкций. Для клиники правильнее: реальные отзывы в тексте
страницы, ссылки на Яндекс Карты/2ГИС, ответы на отзывы; `aggregateRating` — только если это реальный,
проверяемый рейтинг с площадки и политика это допускает.

## 6. `Service` / `MedicalProcedure` — услуга

```json
{
  "@context": "https://schema.org",
  "@type": ["MedicalProcedure", "Service"],
  "@id": "https://example.org/uslugi/mrt-golovy/#service",
  "name": "МРТ головного мозга",
  "serviceType": "Магнитно-резонансная томография головного мозга",
  "description": "МРТ головного мозга на аппарате 1.5 Тл с расшифровкой врачом-рентгенологом.",
  "procedureType": "https://schema.org/NoninvasiveProcedure",
  "bodyLocation": "Головной мозг",
  "preparation": "Специальная подготовка не требуется; при контрастировании — натощак и с результатами анализов.",
  "howPerformed": "Пациент ложится на стол томографа, исследование занимает 20–30 минут.",
  "provider": { "@id": "https://example.org/#organization" },
  "areaServed": { "@type": "City", "name": "Москва" },
  "offers": {
    "@type": "Offer",
    "price": 4500,
    "priceCurrency": "RUB",
    "availability": "https://schema.org/InStock",
    "url": "https://example.org/uslugi/mrt-golovy/",
    "priceValidUntil": "2026-12-31"
  },
  "relevantSpecialty": "https://schema.org/Radiography"
}
```

Правила:
- `offers.price` — только если цена реально видна на странице и актуальна; иначе опусти `offers` целиком.
- «от 4500» → `price: 4500` + в тексте «от». Не пиши `price: "от 4500"` (невалидное число).
- `MedicalProcedureType` — из enum: `NoninvasiveProcedure`, `PercutaneousProcedure`, `SurgicalProcedure`
  (проверить точные значения в schema.org).

## 7. `FAQPage` — блок вопросов

> **Статус 2026:** Google **отключил FAQ rich results с 07.05.2026** (документация удалена 15.06.2026).
> Разметка остаётся валидной и полезной для понимания контента и ИИ-ответов, но **не жди расширенного сниппета**.
> Яндекс может использовать FAQ-разметку в «Вопросах и ответах» — проверяй в Вебмастере.

```json
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": "https://example.org/uslugi/mrt-golovy/#faq",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "Нужно ли направление врача на МРТ?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Направление не обязательно при платном исследовании, но при ОМС требуется направление лечащего врача. Результат действителен для консультации в организация."
      }
    },
    {
      "@type": "Question",
      "name": "Сколько длится МРТ головного мозга?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Исследование без контраста занимает 20–30 минут, с контрастом — до 45 минут."
      }
    }
  ]
}
```

Правила: вопросы и ответы должны быть **видимы на странице** (можно в аккордеоне), ответ — полный текст,
не «читайте по ссылке». 5–8 вопросов из реального спроса (Вордстат/подсказки/GSC), не выдуманных.

## 8. `Article` / `NewsArticle` — статьи и новости

```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "@id": "https://example.org/blog/vysokoe-davlenie/#article",
  "headline": "Высокое давление: причины, симптомы и когда идти к врачу",
  "description": "Почему повышается давление, какие симптомы опасны и как измерять его дома.",
  "image": ["https://example.org/upload/blog/davlenie-1200x630.jpg"],
  "datePublished": "2026-03-12",
  "dateModified": "2026-10-18",
  "inLanguage": "ru-RU",
  "author": {
    "@type": "Physician",
    "name": "Иванов Иван Иванович",
    "jobTitle": "Врач-кардиолог",
    "url": "https://example.org/vrachi/ivanov-ivan/"
  },
  "reviewedBy": {
    "@type": "Person",
    "name": "Смирнова Анна Петровна",
    "jobTitle": "Заместитель главного врача по медицинской части"
  },
  "publisher": { "@id": "https://example.org/#organization" },
  "mainEntityOfPage": { "@type": "WebPage", "@id": "https://example.org/blog/vysokoe-davlenie/" },
  "articleSection": "Кардиология",
  "keywords": ["высокое давление", "гипертония", "артериальная гипертензия"]
}
```

- `headline` — без жёсткого лимита, но короче 110 символов и без «кликбейта».
- `author` — **реальный врач** (не «Редакция»), с `url` на профиль; `reviewedBy` — рецензент, если есть.
- `publisher` — организация с `logo` (Google требует `ImageObject`/`Organization`).
- `NewsArticle` — для новостей и пресс-релизов, `Article` — для блога/статей.
- Разметку статьи не ставь на страницу услуги.

## 9. `Event` — мероприятия (день открытых дверей, школа родителей)

```json
{
  "@context": "https://schema.org",
  "@type": "Event",
  "@id": "https://example.org/novosti/den-otkrytyh-dverey-2026-04-12/#event",
  "name": "День открытых дверей: проверка сердца",
  "description": "Бесплатная проверка сердца, консультации кардиолога и эндокринолога.",
  "startDate": "2026-04-12T09:00:00+03:00",
  "endDate": "2026-04-12T15:00:00+03:00",
  "eventStatus": "https://schema.org/EventScheduled",
  "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
  "location": {
    "@type": "Place",
    "name": "организация, главный корпус",
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "ул. Новая, 12",
      "addressLocality": "Москва",
      "addressCountry": "RU"
    }
  },
  "image": ["https://example.org/upload/events/den-otkrytyh-dverey-1200x630.jpg"],
  "organizer": { "@id": "https://example.org/#organization" },
  "offers": {
    "@type": "Offer",
    "price": 0,
    "priceCurrency": "RUB",
    "availability": "https://schema.org/InStock",
    "url": "https://example.org/novosti/den-otkrytyh-dverey-2026-04-12/",
    "validFrom": "2026-03-01T00:00:00+03:00"
  },
  "isAccessibleForFree": true
}
```

Правила (Google, 2025): событие должно быть **реально доступно публике и проводиться офлайн** (онлайн-события
в Event rich results больше не поддерживаются — онлайн-атрибуты удалены из документации в 2025).
После события страницу не удаляй в ноль: обнови (итоги) или 301 на раздел новостей.

## 10. `Product` — только для товаров (аптеки, медтехника)

```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Тонометр автоматический ...",
  "image": ["https://example.org/upload/shop/tonometr.jpg"],
  "description": "Автоматический тонометр на плечо, память на 60 измерений.",
  "sku": "TM-0001",
  "brand": { "@type": "Brand", "name": "..." },
  "offers": {
    "@type": "Offer",
    "url": "https://example.org/shop/tonometr/",
    "priceCurrency": "RUB",
    "price": 3990,
    "availability": "https://schema.org/InStock",
    "priceValidUntil": "2026-12-31"
  }
}
```

Для медицинских **услуг** `Product` не используй — это `Service`/`MedicalProcedure`.

## 11. Что НЕ размечать (устарело/не работает в Google в 2026)

| Тип | Статус | Комментарий |
|---|---|---|
| `FAQPage` rich results | **отключены 07.05.2026** | разметка валидна, сниппета не будет |
| `HowTo` | удалён 2023 | не тратить время |
| `SpecialAnnouncement` | отключён 31.07.2025 | COVID-эпоха |
| `Practice problems` (упражнения) | отключён 01.2026 | — |
| `Dataset` | только Dataset Search | в Google Search не показывается |
| `Sitelinks searchbox` (`nositelinkssearchbox`) | отключён 11.2024 | WebSite+SearchAction можно оставить, сниппета нет |
| `QAPage` | показывается редко | лучше обычный контент + FAQ-блок |
| `VideoObject` карусель | только часть провайдеров | основное video-разметку оставляй |
| `Course`, `EmployerAggregateRating` | не для медицины | — |

Полный список изменений: https://developers.google.com/search/updates

## 12. Валидация (обязательный шаг)

1. **Rich Results Test** — https://search.google.com/test/rich-results — поддерживаемые типы и ошибки.
2. **Schema Markup Validator** — https://validator.schema.org — любые типы schema.org, проверка свойств.
3. **GSC → Улучшения/Оформление** — ошибки разметки на живом сайте (после индексации).
4. **Яндекс Вебмастер** — «Инструменты → Валидатор микроразметки» (расположение/название проверить на актуальной
   версии), а также «Диагностика» — предупреждения о разметке.
5. **JSON-LD Playground** — https://json-ld.org/playground/ — проверить синтаксис/граф.
6. **Своя проверка в CI:** `assets/scripts/seo-audit.mjs` парсит JSON-LD, проверяет JSON-валидность, наличие
   обязательных полей у ключевых типов, абсолютность URL, совпадение `@type` с содержимым страницы.

Типовые ошибки валидации: висящая запятая в JSON, `"@type": "Physician "` с пробелом, относительные URL,
`datePublished: "12.03.2026"` вместо ISO, пустые массивы `image: []`, дубли `@id`, `price` строкой.

## 13. Минимальный обязательный набор по типам страниц

| Страница | Обязательно (минимум) | Желательно |
|---|---|---|
| Главная | Organization/MedicalOrganization, WebSite | MedicalClinic, SearchAction, sameAs |
| Направление | MedicalWebPage, BreadcrumbList | Service, FAQPage, physician-ссылки |
| Услуга | MedicalWebPage/Service, BreadcrumbList | MedicalProcedure, Offer, FAQPage |
| Врач | Physician/Person, BreadcrumbList | availableService, alumniOf, memberOf |
| Статья | Article, BreadcrumbList | FAQPage, reviewedBy, MedicalWebPage-совместимость |
| Новость | NewsArticle/Article | Event (если мероприятие) |
| Контакты/филиалы | MedicalClinic, Organization | geo, openingHours, hasMap |
| Цены | WebPage/MedicalWebPage | Offer (если цены публичные) |
| Мероприятие | Event | Offer, organizer |

## 14. Первоисточники

- Введение в структурированные данные: https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data
- Список поддерживаемых типов (Google): https://developers.google.com/search/docs/appearance/structured-data/search-gallery
- Breadcrumb: https://developers.google.com/search/docs/appearance/structured-data/breadcrumb
- Article: https://developers.google.com/search/docs/appearance/structured-data/article
- Organization: https://developers.google.com/search/docs/appearance/structured-data/organization
- LocalBusiness: https://developers.google.com/search/docs/appearance/structured-data/local-business
- Event: https://developers.google.com/search/docs/appearance/structured-data/event
- Product: https://developers.google.com/search/docs/appearance/structured-data/product
- schema.org медицинские типы: https://schema.org/MedicalWebPage · https://schema.org/MedicalClinic ·
  https://schema.org/Physician · https://schema.org/MedicalSpecialty · https://schema.org/MedicalOrganization
- Отзывы/self-serving reviews: https://developers.google.com/search/docs/appearance/structured-data/local-business#reviews
- Хронология изменений: https://developers.google.com/search/updates
