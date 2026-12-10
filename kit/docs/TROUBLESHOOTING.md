# Если что-то не работает

## «Плагины несовместимы»

1. Откройте `doctor.ps1` — он покажет закреплённые `@deepseek-ai/*` в профиле.
2. Уберите из `~/.dsh/profiles/desktop/package.json` зависимости `@deepseek-ai/dsh-experimental-*` и их имена из `dsh.profile.bundles` (или создайте профиль заново: `dsh rescue --from-default-profile web`).
3. Поставьте `dsh-desktop-kit` заново через «Add plugin».
4. Перезапустите DSH.

## После обновления клиента: «Нет разрешения на запись» / `ERR_PNPM_EPERM`

Это не ACL и не антивирус: в `node_modules` остался старый **junction** от локальной установки (`link:`), пока пакет уже убран из `package.json`. pnpm не может заменить ссылку и падает.

1. Полностью закройте DSH.
2. Проверьте, что это ссылка, и удалите **только её** (цель-репозиторий не трогайте):

   ```powershell
   $link = "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-desktop-kit"
   (Get-Item $link -Force).LinkType   # Junction
   cmd /c "rmdir `"$link`""
   ```

3. Удалите временные копии от неудачных попыток:

   ```powershell
   Remove-Item "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\.ignored\dsh-desktop-kit_tmp_*" -Recurse -Force -ErrorAction SilentlyContinue
   ```

4. Поставьте пакет заново:

   ```powershell
   dsh plugin --profile desktop add dsh-desktop-kit@2.7.2
   ```

5. Запустите DSH; в профиле должен появиться `dsh-desktop-kit` в `dependencies` и `dsh.profile.bundles`.

## Плагин установился, но ничего не появилось

- В «Плагинах» переключатель `dsh-desktop-kit` включён?
- Перезапуск DSH (не только `Ctrl+R`): host-часть грузится при старте.
- Плитки «Навыки / Токены / Баланс / Расход» видны только после входа в аккаунт DeepSeek: на экране входа сайдбар скрыт.
- На узком окне (≤ 760 px) стек плиток скрыт намеренно: каталог открывает кнопка «Навыки» внизу справа.
- Проверьте консоль (`Ctrl+Shift+I`) на строки `[dsh-desktop-kit]`, `[token-lab]`, `[skill-autopilot]`.

## Нет каталога навыков

- `~/.dsh/skills` должен содержать 25 папок. Если пусто — плагин не стартовал; скопируйте вручную:

  ```powershell
  Copy-Item .\skills\* "$env:USERPROFILE\.dsh\skills\" -Recurse -Force
  ```

- Каталог открывается плиткой «Навыки» (или мобильной кнопкой); если её нет — см. пункт выше.

## Нет данных в Token Lab

- Плитка показывает `0 из 128k` на пустой сессии — это нормально: откройте чат с сообщениями.
- Панель берёт замер из `ctx.tokenMeter`; если сервис недоступен, будет ошибка `tokenlab/no-meter` — обновите DSH.
- На очень длинной сессии отчёт может считаться 1–2 секунды: это чтение журнала, а не зависание.

## Автопилот не подсказывает навыки

- Проверьте `~/.dsh/dsh-autopilot.json`: `{"mode":"on"}`.
- Он молчит, если сообщение не совпало с правилами — это экономия, а не поломка.
- Последнее совпадение видно в Skills Studio (шапка) или через RPC `dsh-skill-autopilot/state`.
- Правила лежат в `plugins/dsh-skill-autopilot/index.js` (`RULES`) — дополняйте под свой стек.

## Skills Studio не сохраняет

- Имя навыка: kebab-case `[a-z0-9-]`, `name` во frontmatter обязан совпадать с папкой.
- Размер `SKILL.md` — до 200 КБ; для больших материалов используйте `references/`.
- Перед записью создаётся копия в `.dsh-kit-backups`; если запись не удалась, старая версия осталась на месте.
- Удаление обратимо: папка уходит в `.dsh-kit-trash`, а не удаляется.

## Не показывается карточка пикового тарифа

Карточка появляется только в пиковые окна (04:00–07:00 и 09:00–13:00 МСК) и за 5 минут до начала. Проверка:

```js
window.__DSH_PEAK_GUARD__.state()
window.__DSH_PEAK_GUARD__.preview("2026-11-06T06:30:00Z") // принудительно
window.__DSH_PEAK_GUARD__.clearPreview()
```

## Пропали чаты после обновления

Сессии лежат в `~/.dsh/sessions` и не удаляются плагином. Если профиль был пересоздан, чаты могут отображаться в «Без проекта» — перенесите их через `dsh-session-move` или верните реестр рабочих областей из бэкапа.

## Откат

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

Скрипт снимает пакет и bundle, `package.json` и `cordis.patch.yml` сохраняются в `backup-kit-*`.
