# Отчёт тестирования 2.3.0

Дата: **2026-11-09** · пакет: **dsh-desktop-kit 2.3.0** + **dsh-memory-bridge 2.2.1** · ОС: Windows 11 · Node.js 24.20 · DSH `0.2.2-rc.1` (win-x64).

## Что изменилось

- Восьмой плагин `dsh-memory-bridge`: GitHub-обмен досье между машинами, страница «Настройки → Память проектов», 3-way merge, конфликты, история/откат, проверка приватности.
- `dsh-project-memory` подхватывает готовое досье с другой машины и переселяет реестр на локальный путь вместо `<slug>-2`.
- `dsh-profile-transfer` сливает `projects-memory/registry.json` с локальным и пересчитывает пути с машины-источника.
- Клиентская половина пакета: 6 частей вместо 5, сборка `client.js` 471 411 байт.

## Прогоны

| Проверка | Команда | Результат |
|---|---|---|
| Kit smoke | `node tools/smoke-tests.mjs` | 2/2: объединённый клиент и Token Lab регистрируются, части изолированы |
| Память проектов | `node tools/memory-tests.mjs` | OK: автоскан, redaction, дайджест, инструмент, **адопция досье** и **переселение реестра** |
| Синхронизация навыков | `node tools/skills-sync-tests.mjs` | OK: обновление, конфликт, бэкап, baseline |
| Обновление пакета | `node tools/kit-upgrade-tests.mjs` | OK: 25 навыков, правка пользователя сохранена, `/kit status` — **8/8** |
| Перенос профиля | `node plugins/dsh-profile-transfer/test/transfer.test.mjs` | **49 passed, 0 failed**, включая слияние реестра проектов |
| GitHub-мост | `node --test plugins/dsh-memory-bridge/test/*.test.mjs` | **35 passed, 0 failed**: 2 клона, конфликты, redaction, per-user GitHub, приватность, история |
| Клиент | `node tools/build-client.mjs` + `node tools/check-client.mjs client.js` | 6 частей; id `dsh-desktop-kit`, `apply` — функция, синтаксис OK |
| Навыки | `node tools/validate-skills.mjs` + `node tools/skill-cost.mjs --check` | 25 навыков, frontmatter и ссылки OK; ядра 38 103 токенов, максимум ядра 2 081 токен |
| Упаковка | `npm pack` | 302 файла, 8 498 950 байт (11 035 272 распакованных); тесты и `support/` не входят, 6 PNG моста входят |
| Установка из tarball | `npm install dsh-desktop-kit-2.3.0.tgz` в чистый каталог | OK: `apply` — функция, версия 2.3.0, `client.js`, `docs/images`, `lib/**` на месте |
| Установка моста | `npm install dsh-memory-bridge-2.2.1.tgz` в чистый каталог | OK: `apply` — функция, `inject: ["connection","commands"]`, `client.js` и 6 PNG на месте |

## Проверки на временных `DSH_HOME`

1. **Досье без реестра.** Папка `projects-memory/clinic-app` с `PROJECT.md` создана до первого запуска плагина. После старта: один проект `clinic-app`, папки `clinic-app-2` нет, текст досье сохранён.
2. **Реестр с чужого пути.** `registry.json` указывает на `old-machine\clinic-app`; после открытия проекта корень заменён на локальный, дубля нет.
3. **Импорт архива на машину с локальными проектами.** `dsh-profile-transfer` сохраняет `local-project`, добавляет `example-project` и пересчитывает его корень на новый home; счётчик `projectsRegistry.added = 1`.

## Визуальный гейт

Новых экранов в 2.3.0 нет: страница моста уже проверена в 2.2.0 (скриншоты `plugins/dsh-memory-bridge/docs/images/`: light/dark/390, конфликты, мастер подключения), остальные экраны не менялись. В этой сессии проверена регистрация шести клиентских частей в общем бандле; живой браузерный прогон не повторялся, чтобы не менять установленный профиль.

## Ограничения

- Живой `npm publish` требует авторизации npm; на машине токен в `~/.npmrc` возвращает `401`, поэтому пакеты собраны и проверены локально, а публикация — отдельный шаг.
- `dsh-memory-bridge` требует `git` и `gh` на каждой машине; без них синхронизация показывает точные шаги в UI.
- Первый импорт архива на машину с другим home пересчитывает пути только по префиксам `origin.userHome` / `origin.dshHome`; нестандартные сетевые пути нужно проверить вручную.

## Откат

- Пакет: `npm install dsh-desktop-kit@2.2.1` (или предыдущий tarball), перезапуск DSH.
- Навыки: `/kit force` не нужен; state и бэкапы лежат в `~/.dsh/skills/.dsh-kit-skills.json` и `.dsh-kit-backups/`.
- Память проектов: перед импортом `dsh-profile-transfer` создаёт `~/.dsh/backup-import-*`; досье не удаляются.
- Мост: отключить синхронизацию переключателем на странице; состояние — в `~/.dsh/memory-sync`.
