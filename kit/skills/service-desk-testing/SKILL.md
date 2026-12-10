---
name: service-desk-testing
description: "Тесты Service Desk: PHPUnit на PostgreSQL, baseline, права и формы, Playwright E2E, скриншоты, Pint и PHPStan."
whenToUse: "Перед и после любой правки кода/UI Service Desk, при подготовке релиза и при разборе упавших тестов."
user-invocable: true
---

# Тестирование Service Desk

## 0. Когда применять
- Любая правка кода/UI: сначала baseline, после — сравнение.
- Нужны feature/unit-тесты, проверка прав или форм.
- Подготовка релиза, E2E или визуальная проверка.

## 1. Главное

**PHPUnit на PostgreSQL (обязательно)**
```powershell
# из корня проекта (Windows)
php scripts/test.php
php scripts/test.php --filter=TicketFormVisibilityTest
php scripts/test.php --stop-on-failure
# Linux/CI
make test
```
Скрипт поднимает env: `DB_CONNECTION=pgsql DB_HOST=127.0.0.1 DB_PORT=5432 DB_DATABASE=servicedesk_test DB_USERNAME=postgres DB_PASSWORD= APP_URL=http://localhost`; кэш/очередь/сессии/почта — array/sync, `LOG_CHANNEL=null`.
- `RefreshDatabase` — на **servicedesk_test**, боевую БД не трогает.
- PG 18: `pgruntime/data` (ICU ru-RU — важно для ILIKE кириллицы), порт 5432. Если не запущен: `Start-Process "$pgbin\pg_ctl.exe" -ArgumentList @('-D', $data, '-l', $log, 'start') -WindowStyle Hidden`.
- Baseline (эталон): 542 теста / 2753 assertions, все зелёные; deprecation PHPUnit — норма. Пропуски `markTestSkipped` — только для отсутствующих `docs/requests/*.xlsx`.

**Что проверять**
1. До правки — baseline, после — сравнить; новые падения — блокер.
2. Новое: feature на доступы/валидацию/сценарий + unit логики.
3. Права: админ и обычный пользователь; служебные поля/разделы закрыты.
4. Данные: форма не теряет/не подменяет значения (`TicketStrictAccountingTest`).

**E2E/UI (Playwright)**
- `...\default-workspace\tools\e2e` → `npx.cmd playwright test`.
- Стенд: `php artisan serve --port=8125` (PG dev `servicedesk`); вход `admin@example.com/admin`, `user@example.com/user`.
- Скриншоты — `...\default-workspace\audit\screenshots\`: desktop 1440 + mobile 390/412, light/dark; смотреть через `read_image`.
- Эталон: `tools\e2e\tests\priority.spec.js` (1.39.0).

**Известные особенности**
- Нужен собранный `public/build` (`@vite`); пересобрать `npm run build`.
- Не запускать полный набор параллельно (общая `servicedesk_test`).
- Падение: `storage/logs/laravel.log` (в тестах `LOG_CHANNEL=null`) + полный вывод PHPUnit.
- Windows: `is_writable` сейчас полный доступ.

**Качество**
- `make lint` / `php scripts/lint.php` — Pint по изменённым (vs HEAD); `--fix` / `make fmt`.
- `make stan` / `php scripts/stan.php` — PHPStan/Larastan (baseline legacy).

## 2. Куда грузить дальше
`service-desk-ui` — UI/скриншоты; `service-desk-db-safety` — тестовая БД; `service-desk-release` — релиз; `testing-strategy` — общая стратегия.

## 3. Гейт перед сдачей
- [ ] Baseline снят до правки; после — не хуже.
- [ ] Новые тесты: feature + unit; права админа и пользователя.
- [ ] `php scripts/test.php` зелёный; боевая БД не тронута.
- [ ] `npm run build`; E2E/скриншоты 1440/390, light/dark проверены.
- [ ] `lint`/`stan` без новых ошибок; baseline обновлён при необходимости.
