---
name: release-pipeline
description: "Выпуск релиза CMS с подписанными пакетами: сборка и подпись, публикация в канал обновлений, бэкап, установка, кеши, запись в «Выпусках», демо, журнал. Шаги как данные миссии, гейт G13, откат до начала работ."
whenToUse: "Готовим релиз (версия 3.10.X), выкатываем на прод, обновляем демо, проверяем канал обновлений, откатываем."
user-invocable: true
autoLoad: false
---

# release-pipeline — релиз как проверяемый конвейер

> ≈1 400 токенов. Правило: **сначала откат, потом выкатка**.

## 1. Шаги релиза — в миссию, не в память

```
quality_gate action=start task="Релиз 3.10.79" profile=turnkey \
  acceptance=[{"title":"smoke прод","command":"node ops/smoke.mjs"}] \
  release=[
    {"title":"сборка и подпись","command":"php artisan release:build 3.10.79 --key=… --notes=… --severity=feature"},
    {"title":"публикация в канал","command":"bash /var/www/updates/publish.sh /var/www/updates 5 feature \"3.10.79\""},
    {"title":"бэкап БД","command":"ssh … pg_dump -Fc nexum_core > /root/deploy/backup.dump"},
    {"title":"установка на прод","command":"ssh … sudo -u www-data php artisan updates:apply --file=… --yes"},
    {"title":"кеши","command":"ssh … php artisan optimize:clear && systemctl reload php8.5-fpm"},
    {"title":"запись в «Выпусках»","command":"ssh … php /tmp/nx_release_…php /var/www/cms"},
    {"title":"демо","command":"ssh … cd /var/www/demo && php artisan updates:state --accept=3.10.79 -n"}
  ]
quality_gate action=release run=true      # закроет G13 только при всех PASS
```

Правила шагов: argv без shell (`;|&><$` запрещены), таймаут на шаг, вывод хвостом.
Удалённые шаги гоняются через `remote_ops action=run host=prod command="…"` — тогда каждый шаг
попадает в evidence как `remote:run`.

## 2. До первого шага

1. **Откат описан:** дамп БД, версия кода (`/root/deploy/snapshot/`), предыдущая версия пакета,
   `storage/app/updates/rollback/`.
2. **Секреты из `public/` вынесены** — файл-секрет не должен попасть в архив.
3. **Версия согласована:** платформа, шаблоны (`.json`), Маркет — одна таблица, без хардкода в коде.
4. **Smoke-лист:** главная, форма, админка, почта.

## 3. Ловушки (проверено)

- `updates:state --accept=<ver>` **зависает** без `-n` (нет stdin).
- `systemctl reload php8.5-fpm` даёт разовый **502**, если запрос попал в момент перезагрузки.
- `CACHE_PAGES=true` → после правок `cache:clear`, иначе гости видят старое.
- `release:build` собирает из рабочего дерева: `.env`, `storage`, `_server-snapshot` не входят,
  но `public/`-секреты надо выносить руками.
- `sitemap.xml` считается «правкой владельца» — регенерировать `sitemap:generate`.
- Запись в «Выпусках» — **только на боевом**, не в сидер.

## 4. Проверка после выкатки

```
remote_ops action=state host=prod,demo        # версии, git HEAD, канал обновлений
remote_ops action=diff  hosts=prod,demo       # «предпросмотр ВАУ, прод ФУ» ловится здесь
browser_qa action=probe url=https://site/ maxLinks=30
browser_qa action=audit url=https://site/ matrix=full
```

## 5. Гейт G13

```
quality_gate action=gate id=G13 evidence="release 3.10.79: 7/7 шагов PASS, дамп 148MB, демо 3.10.79, news id=…"
```

Без G13 `handoff` в профиле `turnkey` не открывается — релиз обязателен по определению профиля.
