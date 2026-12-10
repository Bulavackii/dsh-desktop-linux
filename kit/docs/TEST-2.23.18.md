# DSH Desktop Kit 2.23.18 — аудит и исправления

Дата: 2026-11-13.

## Найдено

- русские regex в auto-swarm были записаны как mojibake → русские задачи не получали research/critical score;
- fallback auto-swarm мог включить lead в members и после фильтра оставить одного участника;
- preset выбирался первый, а не research/audit;
- research-ledger не блокировал private IPv6, CGNAT, IPv4-mapped и redirect на приватный адрес;
- `mcpBootstrap.trusted` по умолчанию был `true`, хотя bootstrap ставит `false`.

## Исправлено

- чистые русские regex: `провер`, `безопас`, `архитект`, `последн`, `актуальн`, `документац`, `опечат` и т.д.;
- lead исключается до slice; preset по research/audit; fallback требует 2 не-lead роли;
- SSRF: private IPv6 (`fc/fd/fe8…`), CGNAT `100.64/10`, IPv4-mapped, DNS lookup и redirect validation;
- MCP trusted default `false`.

## Проверки

- `npm test` — exit 0.
- `agent-extensions-tests` — routing, preset, MCP default.
- `swarm-tests` — русская задача и research preset.
- `research-eval` — 6/6.
- `citation-eval` — 3/3.
- `e2e-http` — живой DSH, 200.
- build/check — OK.
