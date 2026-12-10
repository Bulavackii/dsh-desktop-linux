# Разработка и выпуск

## Быстрый цикл

```powershell
npm test                    # полный набор: kit, плагины, guardrails, browser QA, GitHub review
npm run skills:check        # 30 навыков, бюджеты ядер
node tools/check-client.mjs client.js
node tools/smoke-tests.mjs
```

Перед коммитом можно включить локальный hook:

```powershell
git config core.hooksPath .githooks
```

Он проверяет `git diff --check`, актуальность `client.js`, навыки и smoke-тесты. Полный `npm test` остаётся ответственностью CI и релиза.

## Релиз одной командой

```powershell
npm run release -- --dry-run              # показать план, ничего не менять
npm run release                           # проверки + сборка + release/*.tgz + sha256
npm run release -- --bump patch           # поднять версию и собрать
npm run release -- --skip-tests           # быстрая локальная упаковка
npm run release -- --publish              # опубликовать готовый tarball
```

Скрипт `tools/release.mjs`:

1. при `--bump` меняет версию в `package.json` и пересобирает `client.js` и `skills/manifest.json`;
2. запускает `validate-skills`, `skill-cost --check`, `check-client` и `npm test` (если не `--skip-tests`);
3. делает `npm pack` в `release/`, пишет `release/checksums.txt` с SHA-256;
4. **не публикует** без `--publish` — печатает точную команду.

После `--bump` не забудьте обновить версии в README, `docs/` и `CHANGELOG.md` — скрипт намеренно не правит тексты.

Публикация (после `npm login --auth-type=web` и снятия security hold):

```powershell
npm run release -- --publish
npm view dsh-desktop-kit version
```

## CI

- `.github/workflows/test.yml` — тесты на Windows, Node 20/24, push в `main` и PR.
- `.github/workflows/release.yml` — по тегу `v*` или вручную: `npm test`, tarball, `checksums.txt`, artifact в Actions. Публикация в npm намеренно не автоматизирована, пока нет trusted publishing/токена.

## Что ещё автоматизировать

- `eval-run.mjs` — детерминированный health-check харнесса; можно добавить его в nightly CI.
- `browser_qa` — UI-аудит на 390/768/1440; подключать к PR, затрагивающим клиент.
- `guardrails check` — скан секретов/запрещённых путей перед релизом.
- `repo_map` и `checkpoint` — перед крупным рефакторингом, а не после.
