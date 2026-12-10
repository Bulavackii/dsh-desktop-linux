---
name: pg-upgrade-verify
description: "Проверка обновления на копии живой PostgreSQL-базы: до/после, контрольные суммы, схема и smoke — без риска для прода."
whenToUse: "Перед выкаткой обновления со схемой, миграциями, сидами или данными; когда нужно доказать, что данные не потеряны."
user-invocable: true
---

# Проверка обновления на копии живой БД (PostgreSQL)

Цель: доказать, что обновление не изменило данные и приложение работает. **Только на копии.**

## 0. Когда применять
- Обновление меняет схему, миграции, сиды или данные.
- Нужно доказать «до/после», что записи не потеряны.
- Перед релизом.

## 1. Главное

**Правила**
- Тестовая БД `servicedesk_upgrade_test` и отдельная папка; боевая БД, `migrate:fresh` и `db:wipe` — запрещены.
- Перед командами проверь `.env` (`DB_DATABASE=servicedesk_upgrade_test`, `APP_ENV=local`, `APP_URL=http://localhost`).
- Дамп с PII — локально, не в git/отчёт.

**Подготовка**
1. Отдельная БД `servicedesk_upgrade_test` (не боевая).
2. Развернуть **старую** версию в отдельную папку.
3. `vendor` — из рабочей копии при совпадении `composer.lock`.
4. `.env`: тестовая БД, `APP_URL=http://localhost`, `APP_KEY` — `key:generate`.
5. `php artisan migrate --force` + `db:seed --force` (+ `DemoDataSeeder`).
6. «Живые» данные: 1–3 строки в `tickets`, `ticket_comments`, `ticket_attachments`, `assets`, `consumables`, `stock_moves`, `kb_articles`, `activity_logs`, `ticket_reads`.
7. Лучше — дамп боевой БД в тестовую; без него — п. 2–6.

**«До»**
```sql
SELECT 'tickets', count(*) FROM tickets UNION ALL SELECT 'users', count(*) FROM users;
SELECT 'tickets_max', max(id)||'/'||max(number) FROM tickets;
SELECT 'tickets_checksum', md5(string_agg(t::text,'|' ORDER BY id)) FROM tickets;
SELECT 'comments_checksum', md5(coalesce(string_agg(c::text,'|' ORDER BY id),'')) FROM ticket_comments c;
```
Сохранить в `_upgrade-before.txt`; снять схему: `pg_dump --schema-only -d servicedesk_upgrade_test -f before-schema.sql`.

**Имитация**
1. Наложить новый код: `tar -xzf new.tgz -C <папка>`.
2. Изменился `composer.lock` → `composer install --no-dev`; UI → `npm ci && npm run build`.
3. `php artisan backup:run` (если используется) — копия создалась.
4. `php artisan migrate --force` (ожидаемо «Nothing to migrate»).
5. `php artisan db:seed --force`.
6. `APP_VERSION` в `.env` (как `deploy/update.sh`).

**«После»**
- Повторить SQL и `pg_dump -s`: counts/max/md5 совпадают, схема — только новые объекты; рост — лишь журналы backup/seed.
- Smoke: `/login` 200 и вход, `/tickets` 200 со старыми номерами, `/tickets/{id}/edit` — старые комментарии/вложения.
- `migrate:status` — все `Ran`; лог чист.
- Расхождение → стоп, не выкатывать, искать причину в миграциях/сидерах.

**Уборка**
- `DROP DATABASE servicedesk_upgrade_test`; удалить папку теста.
- Артефакты — в `...\memory\projects\<проект>\tests\`; запись в `SESSIONS.md`.

## 2. Куда грузить дальше
`database-safety` — общие правила; `service-desk-db-safety` — бэкап; `release-and-deploy` / `service-desk-release` — выкатка.

## 3. Гейт перед сдачей
- [ ] Тестовая БД/папка; `.env` проверен, прод не затронут.
- [ ] «До/после» сняты: counts, max, md5, схема; расхождений нет.
- [ ] Smoke: вход, `/tickets`, старые данные; `migrate:status` — `Ran`.
- [ ] Тестовая БД/папка удалены; отчёт записан в память.
