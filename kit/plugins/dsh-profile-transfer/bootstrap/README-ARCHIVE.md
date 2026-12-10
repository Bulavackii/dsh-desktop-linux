# Перенос DSH на новую машину — прочитай меня первым

Этот архив создан плагином **«Перенос и резервные копии»** DeepSeek Harness.
В нём лежит всё выбранное при экспорте: профиль, локальные плагины, навыки,
память, конфиги (и опционально сессии/вложения/секреты).

## Установка на чистой машине (только что установленный DSH)

1. Установите **DeepSeek Harness** и запустите его **один раз** (чтобы создался
   профиль `%USERPROFILE%\.dsh\profiles\desktop`), затем закройте DSH.
2. Распакуйте этот архив, например в `C:\DSH-Import\unpacked`:
   ```powershell
   mkdir C:\DSH-Import\unpacked
   tar -xzf "путь\к\этому\архиву.tar.gz" -C C:\DSH-Import\unpacked
   ```
3. Запустите **`01-INSTALL.cmd`** из корня распакованной папки
   (двойной щёлчок). Скрипт найдёт DSH, поставит плагин «Перенос и резервные копии»
   из `bootstrap-plugin\` через встроенный pnpm DSH и включит его в профиле.
4. Откройте DSH → нажмите **Ctrl+Alt+,** → раздел **«Перенос и резервные копии»**:
   - укажите путь к **этому архиву** (файл `.tar.gz`, который вы только что распаковали);
   - **«Проверить архив»** → **«Развернуть архив»**;
   - дождитесь установки зависимостей.
5. Полностью перезапустите DSH.

После перезапуска на новой машине будут профиль, локальные плагины, навыки,
память, конфиги и (если включили) сессии/вложения/секреты.

## Если `01-INSTALL.cmd` не сработал

- `dsh` не найден в PATH — скрипт сам проверяет
  `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd`.
  Если DSH установлен в другое место, запустите в PowerShell:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\install-on-clean-machine.ps1 -DshHome "C:\Users\<user>\.dsh" -Profile desktop
  ```
- Либо откройте чат в DSH и попросите агента: «Установи плагин из папки
  `<распакованная папка>\bootstrap-plugin\dsh-profile-transfer` через
  `plugin_manager install_bundle`», затем Ctrl+R и продолжайте с шага 4.

## Что внутри

| Путь | Что это |
|---|---|
| `01-INSTALL.cmd`, `install-on-clean-machine.ps1` | bootstrap: ставит плагин переноса на чистую машину |
| `bootstrap-plugin\dsh-profile-transfer\` | исходник плагина для bootstrap |
| `manifest.json` | манифест: дата, машина, состав, размеры |
| `payload\profiles\<profile>\` | файлы профиля DSH |
| `payload\local-plugins\` | исходники локальных плагинов |
| `payload\workspaces\` | реестр рабочих областей и группировка чатов |
| `payload\workspace-folders\` | файлы папок рабочих областей (если включены при экспорте) |
| `payload\skills\`, `payload\memory\`, `payload\projects-memory\` | навыки и память |
| `payload\sessions\`, `payload\attachments\` | история и вложения (если включены) |

Состав конкретного архива смотрите в `manifest.json` (`selection`, `totals`).
