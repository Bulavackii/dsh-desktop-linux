# TEST 2.24.1 — удаление пресета «Веб-разработчик»

Дата: 2026-11-23. Платформа: Windows 11, DeepSeek Harness Desktop 0.2.2-rc.3, Node.js 24.20 (тесты) / 24.21 (рантайм DSH).
Проверял: Lead-агент по поручению владельца пакета.

## Что изменено

- `cordis.patch.yml` снова содержит только host-строку кита (`dsh-desktop-kit`); ряд `preset-webdev` удалён.
- Удалены `tools/preset-tests.mjs` и `docs/TEST-2.24.0.md`; `npm test` больше не запускает preset-тест.
- README, `docs/ARCHITECTURE.md`, `docs/COMPATIBILITY.md`, `docs/DEVELOPMENT.md` и `package.json` больше не обещают пресет.
- Версия 2.24.1; 2.24.0 остаётся в истории npm/GitHub, но `latest` — 2.24.1.

## Миграция

- Сессии, сохранённые с `webdev`, после обновления не восстановятся: переключите их на `standard` или `cordis`.
- В профиле `desktop` `selectedDefault` возвращён на `cordis`. Если у вас был `webdev` — верните `cordis` вручную.
- Глобальный web-quality контракт 2.23.28, `browser_qa audit matrix=full`, UI gate 4/4, навык `web-quality` (31 навык) и board lock 2.23.29 сохранены.

## Проверки

```text
cmd /d /c "npm test"
EXIT=0
```

Пройдены все группы: integrations, smoke (клиент 10 частей), memory, skills-sync, kit-upgrade, profile-transfer (52), memory-bridge (36), repo-map, checkpoints, plan-mode, browser-qa (14 групп, включая `matrix=full`), ui-gate, agent-extensions, research-ledger, research-eval 6/6, citation-eval 3/3, MCP, GitHub review, instructions, worktrees, transcripts, team messages/board/agents/presets, rc3-compat, swarm, background agents, permissions UI, guardrails (40). Preset-тест отсутствует — проверять нечего.

Сборка:

```text
npm run release -- --skip-tests
release: artifact release\dsh-desktop-kit-2.24.1.tgz
release: sha256 <см. release/checksums.txt>
```

31 навык, ядро 44 487 токенов (в бюджете 6 000), `check-client` OK, tarball ≈10,3 МБ (488 файлов до добавления этого отчёта), `cordis.patch.yml` — 5 строк, без пресета.

Свежий профиль:

```text
node tools/e2e-smoke.mjs release/dsh-desktop-kit-2.24.1.tgz
e2e profile smoke: OK · dsh-desktop-kit-2.24.1.tgz
```

## Живая установка в профиль desktop

`remove_bundle` → `install_bundle` финальным tarball 2.24.1:

- `~/.dsh/profiles/desktop/package.json` → `dsh-desktop-kit: file:...release/dsh-desktop-kit-2.24.1.tgz`;
- `list_bundles` → kit 2.24.1, единственный ряд `dsh-desktop-kit` (без `preset-webdev`);
- `Config.listConfigs(name: @deepseek-ai/dsh-agent-preset)` → 4 записи (`standard`, `ptc`, `minimal`, `cordis`), `webdev` отсутствует;
- `list_plugins` → нет `include:preset-webdev`; kit active;
- навыки: 31, `kitVersion = 2.24.1`;
- `selectedDefault: cordis` в `~/.dsh/profiles/desktop/cordis.patch.yml` (бэкап прежнего файла: `cordis.patch.yml.bak-webdev-20261116`).

## npm и GitHub

- npm: `latest = 2.24.1`; `npm run verify:release -- 2.24.1` — version endpoint, latest tag и README 200; shasum опубликованного tarball сверяется с локальным.
- GitHub: `main` — коммит `release: 2.24.1 — remove web developer preset`; тег и релиз `v2.24.1` с `dsh-desktop-kit-2.24.1.tgz` и `checksums.txt`.
- CI GitHub на момент выпуска не стартовал из-за биллинга аккаунта (`recent account payments have failed or your spending limit needs to be increased`), не из-за кода. После исправления billing workflow нужно перезапустить; артефакт релиза приложен вручную.

## Ограничения

- GUI-скриншот ростера не снимался: `http://127.0.0.1:...` требует авторизацию `dsh web`; отсутствие пресета подтверждено `Config` и `list_plugins`.
- Старые сессии с `webdev` не тестировались: их восстановление после удаления пресета по контракту DSH невозможно; нужна ручная смена пресета.
- 2.24.0 с пресетом остаётся доступной по точной версии; `latest` и новые установки получают 2.24.1 без пресета.
