# dsh-github-review

Ревью GitHub pull request'ов одним инструментом `github_review` поверх официального
`gh` CLI — без копирования diff в чат руками и без read-only «угадывания» состояния PR.

## Зачем

Модель часто спрашивают «что в PR / почему CI красный / что просили в ревью».
Инструмент отдаёт это компактно и с жёсткими лимитами:

- `status` — установлен ли `gh`, авторизован ли он, какой репозиторий и ветка видны из cwd;
- `pr` — заголовок, автор, base/head, body, файлы, additions/deletions, коммиты;
- `checks` — CI-проверки и отдельный список проваленных;
- `comments` — review-треды (inline) и обсуждение PR;
- `diff` — diff PR с байтовым лимитом.

По умолчанию инструмент **read-only**. Единственная мутация — `comment`, и она
выполняется только при явном подтверждении. Merge, close, reopen, force-push **не
реализованы** и отклоняются отдельным сообщением.

## Требования

- [GitHub CLI](https://cli.github.com) `gh` **2.x** в `PATH` (проверено на 2.96.0; если
  `gh pr checks` в вашей версии не поддерживает `--json`, плагин сам переключается
  на разбор текстовой таблицы);
- авторизация:

  ```bash
  gh auth login
  ```

  достаточно scope `repo` (для чтения приватных репозиториев) и прав на чтение Actions;
- git-репозиторий с remote `origin` на GitHub (или явный `repo=owner/name`);
- сеть для всех действий, кроме `status` (там только локальные `gh --version`,
  `gh auth status` и `git remote get-url`).

## Инструмент `github_review`

| action | что делает | параметры |
| --- | --- | --- |
| `status` | `gh --version`, `gh auth status`, определение репозитория/ветки из cwd | `cwd`, `repo` |
| `pr` | текущий PR (или по номеру): title, author, base/head, body, files, +/−, commits | `pr`, `repo`, `cwd` |
| `checks` | CI checks + сводка по fail/pending/skipping/cancel | `pr`, `repo`, `cwd` |
| `comments` | review threads, conversation, состояния review (approved / changes requested) | `pr`, `repo`, `cwd` |
| `diff` | `gh pr diff` с байтовым лимитом | `pr`, `repo`, `cwd`, `maxBytes` |
| `comment` | отправить один комментарий в PR | `confirm: true`, `pr`, `body`, `repo`, `cwd` |

`pr` по умолчанию — PR текущей ветки. Если PR не найден, инструмент вернёт
подсказку «укажите номер», а не ошибку gh.

### Примеры

```
github_review action=status
github_review action=pr
github_review action=pr pr=42
github_review action=checks pr=42
github_review action=comments pr=42
github_review action=diff pr=42 maxBytes=65536
github_review action=comment pr=42 confirm=true body="Проверил таймауты — ок, но нужен тест на обрыв."
```

Ответ `diff` содержит `patch` (не больше `maxBytes`, по умолчанию 200 КиБ) и
заголовок с реальным размером; в чат рендерится не больше 48k символов.

## Безопасность

- **argv, не shell.** Все вызовы `gh`/`git` — массив аргументов через
  `spawn`/`spawnSync` с `shell: false`. Номер PR, `repo`, `body` и cwd не могут
  стать shell-синтаксисом.
- **Строгая валидация.** `repo` принимается только как `owner/name` (или
  `host/owner/name` для GHES) по регулярному выражению; `pr` — только целое
  положительное число. Некорректные значения отклоняются до запуска процесса.
- **Комментарий — только с подтверждением.** `comment` требует одновременно
  `confirm: true` (строго boolean), явный номер PR и непустой `body`. Без этого —
  отказ, никаких сетевых вызовов. `body` передаётся через stdin
  (`gh pr comment --body-file -`), а не аргументом командной строки.
- **Таймауты.** Каждый вызов ограничен по времени (10–45 с) и по буферу вывода;
  diff читается потоком и останавливается по достижении лимита.
- **Секреты.** Плагин не читает token-файлы и не печатает значения `GH_TOKEN`/
  `GITHUB_TOKEN`; вывод gh и текст ошибок очищаются от токенов/ключей/JWT/
  `Authorization`/cookie/учётных данных в URL. Diff и body — это содержимое PR:
  если в PR есть секрет, он попадёт в diff как есть. Поэтому не публикуйте diff
  PR с секретами в незащищённые каналы и не коммитьте `.env`.
- **Никаких лишних мутаций.** Нет merge/close/reopen/force-push/approve — эти
  действия возвращают `unsupported-action`.

## Лимиты

| Что | Лимит |
| --- | --- |
| body PR | 16 000 символов |
| файлов в `pr` | 60 (остальные — счётчиком) |
| коммитов в `pr` | 40 |
| checks | 200 |
| conversation | 40 |
| inline-тредов | 40, комментариев в `comments` — 100 |
| комментарий в PR | 60 000 символов |
| diff | по умолчанию 200 КиБ, диапазон 4 КиБ … 2 МиБ (`maxBytes`) |
| рендер в чат | 24k символов (48k для `diff`) |

## Ограничения

- Только GitHub (github.com и GHES через `gh`); GitLab/Bitbucket не поддерживаются.
- Inline-комментарии берутся из REST API: состояние `resolved`/`outdated` и полная
  пагинация тредов недоступны — плагин честно помечает это в ответе.
- `checks` на старых `gh` разбирает текстовую таблицу; форматирование таблицы
  может отличаться между версиями.
- Текущая ветка без `pr=` должна иметь локальную git-ветку и remote; для PR из
  форка надёжнее передать номер.
- Нет создания PR, ревью-аппрувов, назначения ревьюеров, редактирования PR.
- Сеть и права токена — ответственность пользователя: при отсутствии прав
  инструмент вернёт сообщение об ошибке gh, а не попытается обойти её.

## Тесты

```bash
node tools/github-review-tests.mjs
```

Тесты герметичны: разбор PR/checks/comments/auth на фикстурах, проверка
редакции секретов, байтовых лимитов, безопасной передачи argv, регистрации
инструмента и отказа мутациям. Live-блок только проверяет локальную установку
`gh` (`--version`, `auth status`, git remote) и пропускается, если `gh` нет.

## Интеграция в набор

Плагин — стандартный host-плагин набора: `package.json` с `dsh.bundle.patch`,
`cordis.patch.yml` с insert-строкой и `export const inject = ["tools"]` в
`index.js`. Набор подключает его как дочерний плагин (`plugins/dsh-github-review/index.js`),
инструмент становится доступен модели как `github_review`.
