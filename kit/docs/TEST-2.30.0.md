# TEST 2.30.0 — README-витрина и проверка исходников

Дата: 2026-11-30. Платформа: Windows 11, DeepSeek Harness Desktop 0.2.2-rc.3, Node.js 24.20.
Проверял: Lead-агент по поручению владельца пакета.

## Контекст GitHub

`origin/main` ушёл вперёд на 7 коммитов от локальной 2.24.1:

- `2.25.0` — quality pipeline: миссия, гейты, evidence;
- `2.26.0` — release pipeline, `remote_ops`, `i18n_sync`, G13;
- `2.27.0` — арт-бриф, палитра, консистентность, состояния, контент, дизайн-отчёт;
- `2.29.0` — пре-ворк: продуктовый бриф, измеренные референсы, IA, план-DAG, решения; 35 навыков;
- `2.30.0` — `browser_qa action=reference` (take), `quality_gate action=blockers`, чистый каталог навыков.

Локальная `main` выровнена fast-forward до `a73d7a0`. На npm на момент проверки был `2.24.1`; GitHub-теги/релизы для 2.25–2.30 отсутствовали.

## README

Переписан как витрина, а не changelog:

- первый экран: ценность, 5 ключевых чисел, hero-схема миссии;
- карта всех 21 плагина по 7 слоям;
- схема миссии качества: 7 фаз, G0–G13, evidence, профили;
- полная таблица 18 действий `browser_qa`;
- 14 ролей, 7 пресетов, 35 навыков;
- `remote_ops`, `i18n_sync`, релиз G13;
- MCP, guardrails, интерфейс, безопасность;
- быстрый старт, нулевая настройка, проверки, совместимость, документация.

Счётчики сверены с кодом: 21 плагин (`index.js`), 35 навыков (`skills/manifest.json`), 14 ролей и 7 пресетов (`scaffold.js`), 14 гейтов, 18 действий `browser_qa` (enum инструмента). Ссылки и картинки проверены скриптом: 18 ссылок, 5 изображений, 0 битых относительных путей.

Новые изображения:

| Файл | Размер | Проверка |
|---|---|---|
| `docs/images/hero-2.30.png` | 2400×1260 | browser_qa shot: overflow 0, console 0 |
| `docs/images/capability-map-2.30.png` | 2200×1620 | overflow 0, console 0 |
| `docs/images/quality-pipeline-2.30.png` | 2000×1060 | overflow 0, console 0 |

Исходники схем — `docs/preview/*.html` + `readme-visuals.css` (AURORA graphite, локальные Unbounded/Golos). Реальные экраны — MCP и права; это поверхности текущих плагинов, снятые ранее.

## Тесты

```text
cmd /d /c "npm test"
EXIT=0
```

Пройдены все группы, включая новые:

- `quality-pipeline-tests` — миссия, фазы, гейты, evidence, acceptance;
- `remote-ops-tests` — хосты, state/diff, dry-run, confirm, argv без shell;
- `i18n-tests` — coverage/diff/plan/apply/check, плейсхолдеры;
- `autopilot-route-tests` — фазовый и ключевой роутер;
- `browser-qa-extras-tests` + `browser-qa-tests` (14 групп Chrome 158) — interact/a11y/perf/benchmark/reference;
- `ui-gate-tests` — строгий UI-гейт;
- `guardrails` — 40 тестов;
- остальные: agents, research, MCP, GitHub review, worktrees, transcripts, swarm, board, permissions.

## Артефакт

```text
npm run release -- --skip-tests
release: artifact release\dsh-desktop-kit-2.30.0.tgz
release: sha256 <см. release/checksums.txt>
```

35 навыков, ядро 53 460 токенов (в бюджете 6 000), `check-client` OK, tarball ≈11,9 МБ (532 файла; после добавления этого отчёта — 533). В tarball входят `docs/images/*-2.30.png`, `docs/preview/*`, `skills/**`, `plugins/*/README.md`.

Свежий профиль:

```text
node tools/e2e-smoke.mjs release/dsh-desktop-kit-2.30.0.tgz
e2e profile smoke: OK · dsh-desktop-kit-2.30.0.tgz
```

## Ограничения

- Скриншоты MCP и прав — из более ранней сессии; интерфейс этих поверхностей не менялся, но числа в них — демонстрационные, не счётчики 2.30.
- Три новые схемы — дизайнерские диаграммы, а не скриншоты живого UI; они подписаны как схема.
- Живой GUI 2.30 не снимался: локальный web требует авторизацию `dsh web`; для README использованы диаграммы и существующие экраны.
- Публикация npm/GitHub выполняется отдельным шагом после этой проверки; SHA-256 фиксируется в `release/checksums.txt`.
