# Проекты на машине: инвентаризация и что из этого следует для kit

**Дата:** 2026-12-02 · **Метод:** дерево каталогов, README/AGENTS/PROJECT, `.dsh`, git-манифесты, досье `~/.dsh/projects-memory`, транскрипты DSH. Секреты/PII не включены; `node_modules`, архивы и бинарники не читались.

## 1. Активные проекты

| Проект | Путь | Стек / формат | Признаки зрелости | Главная боль |
|---|---|---|---|---|
| ГАУЗ «СП № 7 ДЗМ» | `~\Desktop\gauzsp7` | WordPress 7.1.5, тема `theme/sp7`, плагин `plugin/sp7-core`; 55 страниц, 26 врачей, 9 услуг, 284 цены, 68 документов, 131 новость, 72 отзыва | README, AGENTS, docs (REPORT/ADMIN_GUIDE/NOK_COMPLIANCE/CONTENT_MAP), тестовый контур | контент-миграция, 2FA/бэкапы, НОК, админ-гайд, QA после правок |
| AUREA / sp2dzm | `~\Desktop\sp2dzm.ru` | статический премиум-сайт (10 страниц) + WordPress на хостинге; CSS/JS, локальные шрифты | README, docs V2_BRIEF/V2_REPORT, deploy-v2.py, `.dsh/audit` | ручной UI-цикл, screenshot diff, deploy, SEO/noindex, изображения |
| NEXUM-CORE | `~\Desktop\Nexum-core` | Laravel HMVC, Blade, PostgreSQL; публичный сайт + демо; VPS `/var/www/cms` | README, `.dsh` (agents/commands/rules/teams), досье | ручной деплой `view:cache`/reload, темы/шаблоны, UI 390, перф |
| Service Desk / Task | `~\Desktop\Task` + `...\default-workspace\src\service-desk-1.39.0` | Laravel + PostgreSQL + PHPUnit; архив 1.39.0 | `.dsh` (agents, board, verify), README досье, тесты | **две копии расходятся: код Task — 1.44.0, вторая копия — 1.40.0; git baseline не содержит 1.41–1.44; `.env` перекрывает версию 1.39.0** |
| Мониторинг | `~\Desktop\Projects\Мониторинг` | Yandex DataLens Advanced chart: Sources/Prepare/Params (SQL+JS), локальный PG stand 55432 | README, stand/, `.dsh`, docs | 189 правок Prepare.txt, контракт SQL↔Prepare, preview, версии |
| ГКБ №31 | `~\Desktop\Projects\ГКБ 31` | 1С-Битрикс + Aspro «Медицинский центр» 3.0; SEO/YMYL, нормативка, должностная инструкция | docs/архив, `.dsh` | CMS-операции, legal/SEO, админ-гайд, кеш/бэкап |
| DSH Desktop Kit | `~\Desktop\Projects\dsh` | Node.js, 21 плагин, 35 навыков, npm | полный репозиторий, тесты, релизы | dogfooding, роли, adoption, docs |

Дополнительно на Desktop лежат архивы/эксперименты: `123`, `kvartira-dizain`, `ГКБ 31`, `День открытых дверей`, `Школа будущих родителей`, `_backup`, `dsh-release-archive`. Их не смешивать с активными; для них достаточно «архив, не сканировать».

## 2. Что повторяется

1. **Один и тот же цикл:** изучить сайт → собрать контент/структуру → сделать премиальный UI → прогнать 390/768/1440 → выкатить на хостинг → проверить live. Он повторяется в gauzsp7, sp2dzm, Nexum, ГКБ 31.
2. **Ручной деплой и проверка.** Nexum: копирование файлов + `view:cache` + `reload fpm`; sp2dzm: `deploy-v2.py`; gauzsp7: WordPress/хостинг; Service Desk: deploy/update.sh. `remote_ops` есть, но в чатах почти не используется.
3. **Контент как источник боли.** 55 страниц/284 цены/68 документов у gauzsp7; нормативы/SEO у ГКБ 31; тексты/документы у Мониторинга. Нужны контент-мэппинг, проверка полноты и генерация админ-гайда.
4. **Огромные рабочие каталоги.** Nexum ~105k файлов/4,8 ГБ, sp2dzm ~44k/5,4 ГБ (включая ассеты/зависимости). Сканеры и агенты должны игнорировать `node_modules/vendor/.git/cache`, иначе время и контекст уходят в мусор.
5. **Разные корни одного проекта.** В чатах встречаются `Desktop\Projects\...` и `Desktop\...`; `Task` и `service-desk-1.39.0` — один проект в двух местах. Нужен реестр canonical root и предупреждение о дубле.
6. **Память и инструкции уже есть, но неполные.** У Task `.dsh/PROJECT.md` — 4 строки автогенерации; у gauzsp7 AGENTS — 7 строк; у Nexum README лучше, но без команд. `/kit init` должен сканировать и предлагать, а не создавать пустышку.
7. **Проверки не одинаковы.** У sp2dzm — `.dsh/audit`, у Nexum — `.dsh/qa`, у Service Desk — PHPUnit, у Мониторинга — stand/; нет единого `verify.json`/acceptance, который бы знал kit.
8. **Ошибки повторяются:** stale-правки, таймауты, approvals, web-fetch, allowlist. См. [CHATS.md](CHATS.md).

## 3. Дополнительный аудит: 10 фактов, которые меняют приоритеты

Эти находки подтверждены отдельным чтением манифестов/досье; они важнее «красивых» фич.

1. **Глобальные инструкции устарели и ссылаются на несуществующие навыки.** `~\.dsh\AGENTS.md:35,72` и `memory\ENVIRONMENT.md:6,41` называют Service Desk 1.39.0, хотя в `...\service-desk-1.39.0\config\app.php:34` уже 1.40.0, git HEAD `ffe82e0`. `AGENTS.md:22–24` требует `php-laravel`, `bitrix-aspro`, `javascript-typescript`, `react` — в каталоге кита 35 навыков, этих имён нет; маршрутизация упирается в пустоту. Там же «24 навыка» вместо 35.
2. **Две копии Service Desk расходятся по версии.** В `Desktop\Task` код 1.44.0 и собранные tgz 1.41–1.44, но git — только baseline `604c7b9`; вторая копия — 1.40.0; `.env` перекрывает версию на 1.39.0. Релиз может собраться не из того дерева.
3. **Git есть не везде.** Из ~12 каталогов git есть у кита, копий Service Desk, `Task\src`, `Nexum-core\_src`; у `ГКБ 31`, `Мониторинг`, `sp2dzm.ru`, `gauzsp7`, `Projects`, `123` его нет. `dsh-checkpoints` требует git — в этих проектах откат недоступен. 26–27.11 у `sp2dzm.ru` опустел docroot, файлового бэкапа не было (только SQL-дампы) — [GOTCHAS sp2dzm](C:\Users\bulav\.dsh\projects-memory\редизайн-sp2dzm-ru-сп-2-дзм\GOTCHAS.md).
4. **Автожурнал привязан к cwd, а не к изменённым файлам.** Сессия gauzsp7 с cwd `Desktop\sp2dzm.ru` писала ходы в досье sp2dzm; задача чистки T1 не выполнена. Два чата одновременно правили одни файлы, дизайнерская сессия перезатирала canonical/noindex.
5. **Одноразовые скрипты вместо конвейеров.** В `Projects\ГКБ 31\.dsh` — 54 Python-скрипта (`build_*`, `patch_*`, `p1…p13`, `fix2…fix4`) на 5+ семейств страниц. В `sp2dzm.ru` — четыре деплоя (`wp\deploy.py`, `deploy2.py`, `deploy-v2.py`, `.dsh\audit\v2\build\deploy-ftp.py`) с разными списками файлов. В `gauzsp7\scripts` — ~40 одноразовых `cdp-*.cjs`.
6. **QA-артефакты без ретенции.** `sp2dzm.ru\.dsh\audit` — 44 034 файла (почти весь объём проекта ~5,3 ГБ); `gauzsp7` — 2 320 файлов/505 МБ. Дубли `.bak`, « copy», кириллица/латиница в именах каталогов. `/kit tune` считает диск, но не чистит/не дедуплицирует.
7. **Live-аудит упирается в окружение.** Chrome из песочницы проекта не стартует (`Projects\ГКБ 31\.dsh\PROJECT.md:43`), `browser_qa` на live даёт `ERR_BLOCKED_BY_CLIENT`, `web_fetch` отдаёт извлечённый текст — canonical/meta/JSON-LD проверяются вручную через `curl`. Безбраузерного HTTP-аудита в ките нет; `seo-audit.mjs` тоже завязан на Chrome/CDP.
8. **Автоскан досье даёт ложные факты.** У sp2dzm: «стек не определён, тесты не обнаружены, lastAnalyzedAt: null» при 31 HTML-странице и QA-скриптах. У Мониторинга: «тесты не обнаружены», хотя в `stand\tests` 4 теста и 5 инструментов. `project_memory status/scan.json` нельзя считать источником истины.
9. **`remote_ops` не используется.** Ни одного `.dsh\hosts.json` на Desktop/в Документах; деплои идут Python/FTP/вручную. Из 21 плагина реально видны `quality-pipeline` (только sp2dzm, без mission.json), `browser_qa`, `project-memory`, `agent-extensions`.
10. **Тестовая среда Task расходится с продом.** SQLite в тестах vs PostgreSQL в проде; baseline — 1 error + 1 failure. Без parity-теста релизный гейт «зелёный» ничего не значит.

**Следствие:** к P0 «allowlist/UI-гейт/память» добавляются **non-git snapshots**, **canonical root + file locks**, **проверка ссылок на навыки/версии**, **ретенция артефактов**, **HTTP-only live audit** и **baseline parity**.

## 4. Что предложить kit

### P0 — сразу

1. **`/kit projects` — реестр проектов.** Сканировать выбранные корни (Desktop/Projects/OneDrive), определять стек, git, `.dsh`, последнюю сессию, качество/память, размер; не заходить в `node_modules/vendor/.git`; canonical path и дубли. Это закрывает «какой проект открыт» и ручной `cd`.
2. **`/kit init` deep scan.** Для выбранного проекта: стек, команды (`npm test`, `composer test`, `deploy`), тесты, конфиги, опасные зоны, `.dsh`/AGENTS/README; сгенерировать `AGENTS.md` (цели, инварианты, команды, запреты), `.dsh/verify.json`, черновик `.dsh/rules/*.md`; не перезаписывать существующее без diff.
3. **Project archetypes.** Один и тот же `web-build` не должен заставлять агента искать, где у WordPress тема, где у Laravel кеш, где у DataLens Sources:
   - `wordpress`: тема/плагин, контент-мэппинг, 2FA, бэкап, обновления, НОК, admin guide;
   - `bitrix-aspro`: компоненты/шаблоны, SEO/YMYL, legal, кеш, бэкап, админ-гайд;
   - `laravel`: Blade/токены, view:cache, миграции, PHPUnit, deploy/rollback;
   - `static`: image optimizer, deploy, redirects, noindex, visual diff;
   - `datalens`: SQL↔Prepare contract, preview stand, snapshot/rollback;
   - `service-desk`: PG backup, PHPUnit baseline, release/update, smoke/rollback.
4. **`verify.json` + acceptance.** Для каждого архетипа дефолтные проверки (тесты, audit matrix, a11y, interact, live probe); quality gate берёт их из репо, а не из головы агента.

### P1 — после P0

5. **Remote/deploy doctor.** `remote_ops action=hosts` + `state` + `diff` для `prod/demo`; проверка SSH, путей, PHP/Node, git HEAD, кеша; dry-run деплоя и откат. У Nexum/Service Desk это уже ручной runbook — его надо материализовать.
6. **Content inventory.** Для сайтов: страницы/услуги/врачи/цены/документы/новости/отзывы, статус `ready|todo|move|photo`; проверка пустых/дублей/демо; экспорт в `docs/CONTENT-MAP.md`; для gauzsp7 — 55/26/9/284/68/131/72.
7. **CMS doctor.** WordPress/Bitrix: версия, PHP, 2FA, XML-RPC, права, cron, почта, бэкапы, обновления, кеш; чек-лист НОК/152-ФЗ/YMYL.
8. **Docs-to-artifact.** Для Мониторинга/ГКБ: `Prepare.txt`/`Sources.txt` как версионируемые артефакты; contract-тест (26 колонок SQL ↔ COLUMNS, 8 params); diff и предпросмотр; DOCX/PDF отчёт.
9. **Visual regression.** Baseline для 10 страниц/390/1440; `browser_qa compare` с порогом; один отчёт «что изменилось» вместо 1 035 audit.

### P2 — 3.0

10. **Project Hub UI:** список проектов, здоровье, последние сессии, quality state, memory, deploy, риски; 1440/768/390, light/dark, AA.
11. **Portfolio memory:** общая карта проектов, но изоляция досье и запрет смешивать контекст; экспорт/перенос.
12. **Scheduled checks:** еженедельный `/kit doctor` по активным проектам, отчёт без изменений; не автономный деплой.

## 4. Итог

Проекты уже показывают, что kit нужен не «ещё один агент», а **Project OS**: реестр, архетипы, проверки, память и deploy/rollback. Если сделать это после P0-фиксов из [SYNTHESIS.md](SYNTHESIS.md), kit перестанет быть набором инструментов и станет рабочей средой для этих шести проектов.
