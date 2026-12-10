# Тест на DeepSeek Harness 0.2.2-rc.1 (win-x64)

Дата: **2026-11-06** · пакет: **dsh-desktop-kit 2.2.1** (первый прогон — 2.1.3, фикс автопилота — 2.1.4) · ОС: Windows 11.

## Стенд

- Установщик: `deepseek-harness-0.2.2-rc.1-win-x64.exe` (293 425 336 байт), распакован в `C:\Users\<user>\dsh-022-runtime` (7-Zip, без установки поверх рабочего DSH).
- Версия рантайма: `0.2.2-rc.1`, Node `24.21.0`, pnpm `11.28.5`.
- Изолированный `DSH_HOME`: `C:\Users\<user>\dsh-022-home` — рабочий профиль пользователя не тронут.
- Профиль `probe` создан из шаблона `web`:
  ```powershell
  $env:DSH_HOME = 'C:\Users\<user>\dsh-022-home'
  dsh --profile probe --from-default-profile web --dump-config
  dsh plugin --profile probe add C:\Users\<user>\OneDrive\Desktop\Projects\dsh
  ```
  Установка из репозитория прошла как `link:...\Projects\dsh`; `--dump-config` показывает ряд `dsh-desktop-kit`.
- Для UI-проверок скопирован локальный `.credentials.yaml`, модель переключена на `provider: deepseek-account` (иначе web-профиль 0.2.2 по умолчанию идёт в `deepseek-official` без API-ключа).

## Результаты

| Плагин / сценарий | Результат | Доказательство |
|---|---|---|
| Хост-часть, 7 плагинов | монтируется, ошибок в stderr нет | профиль, 25 навыков в `DSH_HOME/skills`, `_access.log` памяти |
| Сайдбар: 4 плитки | «Навыки / Токены / Баланс / Расход» | скриншот `docs/images/022-skills-studio.png` (фон) |
| `dsh-gkb-ru-ui` | 25 карточек, категории, поиск, редактор | 25 `.gkb-sk-card`; сохранение навыка + бэкап `.dsh-kit-backups` |
| Skills Studio save | `Сохранили`, файл обновлён, резервная копия создана | `code-review-checklist-…md` в бэкапах |
| `dsh-token-lab` | панель, живой замер 27 217 токенов / 24 узла / 3% | `docs/images/022-token-lab.png` |
| `dsh-peak-guard` | карточка «Пиковый тариф ×2» + бейдж в шапке (после активной сессии) | `docs/images/022-peak-guard.png` |
| `dsh-session-move` | пункт «Переместить в рабочую область…» в меню сессии | меню сессии, `window.__DSH_SESSION_MOVE__` |
| `dsh-profile-transfer` | раздел «Перенос и резервные копии», экспорт 7/11 | `docs/images/022-transfer.png` |
| `dsh-project-memory` | авто-регистрация проекта, `scan.json`, досье, `/memory status` | `projects-memory/dsh`, `command/done` в сессии |
| Дайджест памяти в промпте | `<project-memory slug="dsh">` | session log, user/runtime context |
| `dsh-skill-autopilot` | `<skill-autopilot>` с wow-design/ui-design-system/seo | session log после фикса 2.1.4 |
| Переводы RU | «Этот повтор не удался» → «Не удалось выполнить запрос», поток/кэш/очередь | DOM-probe на 0.2.2 |
| Консоль | только `[deepseek-account] account read failed {field: profile}` | как и на 0.2.1, к плагинам не относится |

## Найденные отличия 0.2.2

1. **Автопилот не видел сообщение.** В 0.2.2 `user/message` хранит Message в `event.data`, а не в `event.data.message`; старый код возвращал пустой текст, и подсказка не появлялась. Исправлено в 2.1.4: поддержаны оба формата + fallback на `session.snapshotEvents()`. После фикса `<skill-autopilot>` присутствует в системном контексте.
2. **Путь рабочей области по умолчанию.** На русской Windows 0.2.2 создаёт `C:\Users\<user>\OneDrive\Р”РѕРєСѓРјРµРЅС‚С‹\deepseek-harness\default-workspace` — битая кодировка «Документы», каталог не существует. Это поведение самого 0.2.2, не пакета; для теста путь рабочей области заменён на репозиторий.
3. **Headless-профиль** по умолчанию использует API-key route `deepseek-official`; без `DEEPSEEK_API_KEY` ход падает `MISSING_CREDENTIAL`. Web-профиль с `deepseek-account` работает; это ограничение окружения, не плагинов.

## Обновление до 2.2.0 (проверено на этом же стенде)

- В `C:\Users\<user>\dsh-022-home` не было state-файла; один навык (`code-review-checklist`) был намеренно изменён в Skills Studio.
- После запуска 2.2.0: 24 навыка приняты как пакетные, **1 конфликт** (`modified-unknown-base`), правка сохранена в файле; в UI по-прежнему 25 карточек.
- `/kit status` вернул `DSH Desktop Kit 2.2.0`, `Плагины: 7/7`, `конфликтов: 1`, путь состояния.
- `window.__DSH_DESKTOP_KIT__`: version `2.2.0`, 5 частей, `errors: []`.

## Ограничения теста

- Проверялся профиль `web` и UI через Playwright; отдельный `desktop`-шелл 0.2.2 не запускался (он использует тот же рантайм).
- Модель работала через аккаунт; часть запросов в тесте была короткой, чтобы не тратить токены.
- Скриншоты 0.2.2 лежат в `docs/images/022-*.png`; полный набор — в `qa/022/` (локально, вне npm).
