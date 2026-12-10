---
name: service-desk-conventions
description: "Инварианты Service Desk: где что лежит, модули, маршруты и RBAC, темы, миграции и формы — что нельзя ломать перед правками."
whenToUse: "Любая задача по Service Desk (заявки, активы, склад, отчёты, справочник, AD/LDAP, UI) — читать до правок."
user-invocable: true
---

# Service Desk — соглашения проекта

## 0. Когда применять
- Задачи по Service Desk: заявки, активы, склад, отчёты, справочник, AD/LDAP, UI.
- Перед правками модулей, маршрутов, RBAC, тем, миграций.
- Нужно понять, куда положить код.

## 1. Главное

**Где что**
- Рабочая копия (1.39.0): `%USERPROFILE%\OneDrive\Документы\deepseek-harness\default-workspace\src\service-desk-1.38.1`
- Досье: `%USERPROFILE%\.dsh\memory\projects\service-desk.md`; архив: `%USERPROFILE%\.dsh\memory\projects\service-desk\` (аудит/тесты/релизы).
- Сервер: `app-server`, `/var/www/service-desk`, PostgreSQL `servicedesk`, сайт `http://127.0.0.1:8000`.

**Архитектура**
- Laravel 13 / PHP 8.5 / PostgreSQL / Blade + Vite + SCSS.
- Модули `modules/{Tickets,Assets,Inventory,Reports,DirectorySync}`; регистрация — `config/modules.php` → `app/Providers/ModuleServiceProvider.php`; провайдер: `loadViewsFrom` + `loadMigrationsFrom` + `Route::middleware('web')->group(routes/web.php)`.
- Маршруты модулей **без `auth`** — только `permission:*`; новый маршрут — с `auth` (или осознанно) и `permission:*`; route names не переименовывать.
- RBAC: `CheckPermission` (`permission:`), `EnsureAdmin` (`admin`), `RoleGate` (ALLOWED/DENIED по именам); роль `admin` даёт все права.
- Темы: каркас `themes/default/views/layouts/app.blade.php` (один на все палитры); страницы — `themes/default/views/*`, `resources/views`, `modules/*/resources/views` (namespace `tickets::`).
- Стили: `resources/scss/app.scss` → `_tokens.scss`, `_ui-refresh.scss` (новые правила), `_legacy.scss` (только база).
- Аудит: `AuditObserver` (Ticket/Asset/Consumable/StockMove/Reminder/News) → `audit_logs`.

**Нельзя ломать**
- Миграции — только новые и аддитивные; старые не редактировать.
- `db:seed` в 1.39.1 идемпотентен — не переделывать на updateOrCreate/сброс паролей.
- Формы: не убирать `name`, `required` и подписи (тесты `FormHintsTest`, `TicketFormVisibilityTest`).
- `@html` (HtmlSanitizer) — единственный безопасный вывод разметки; не `{!! !!}` для пользовательских данных.
- Права/владельцы: не менять доступ без теста на обычного пользователя и админа.
- Скрытые разделы: `MODULES_HIDDEN` (`config modules.hidden`), `Modules::visible()`.

**Стиль**
- Русский язык комментариев/интерфейса; PSR-12 (Laravel Pint), 4 пробела.
- Транзакции для многозаписных операций, `lockForUpdate()` при гонках, валидация.
- После доработки — bump версии в `config/app.php`: feature → minor, fix → patch.

## 2. Куда грузить дальше
`service-desk-db-safety` — БД/бэкап; `service-desk-testing` — PHPUnit/Playwright; `service-desk-release` — tgz/`update.sh`; `service-desk-ui` — вёрстка/темы. Тесты: `php scripts/test.php` (Linux `make test`).

## 3. Гейт перед сдачей
- [ ] Досье и `AGENTS.md` прочитаны; правки локальны.
- [ ] Старые миграции не тронуты, новые аддитивны.
- [ ] Маршруты: `auth` + `permission:*`; route names целы.
- [ ] Формы, `@html`, RBAC целы; проверены пользователь и админ.
- [ ] `php scripts/test.php` зелёный; версия в `config/app.php` поднята.
