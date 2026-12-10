# Установка kit на другой машине (ноутбук)

Репозиторий приватный. Нужен доступ к GitHub под `Bulavackii` и DSH
`0.2.2-rc.1` (или совместимый 0.2.x).

## 1. Клонировать

```powershell
git clone https://github.com/Bulavackii/dsh-desktop-kit.git
cd dsh-desktop-kit
```

Если включён SSH:

```powershell
git clone git@github.com:Bulavackii/dsh-desktop-kit.git
```

## 2. Установить bundle

**Предпочтительно — через UI DSH:**

1. Открой DSH → Plugins (Плагины).
2. «Установить из локальной папки» / Add local bundle.
3. Укажи папку `dsh-desktop-kit`.
4. Перезапусти профиль/обнови страницу.

**Через агента DSH** можно просто сказать:

> Установи bundle `dsh-desktop-kit` из `C:\путь\dsh-desktop-kit`.

**Локальный установщик (Windows):** `01-INSTALL.cmd` или `.\install.ps1` показывают
окружение и план, затем задают один вопрос. `-Plan` — только план (ничего не меняется),
`-Plan -Json` — то же для скриптов, `-Yes` — установка без вопросов.

Проверка после установки: в Plugins kit показывает **21/21** плагинов,
версия **2.31.0**; `/kit doctor` показывает окружение и профиль, `/kit status` — `Плагины: 21/21`.

## 3. Что произойдёт автоматически

- 35 навыков синхронизируются в `~/.dsh/skills` (твои правки не
  перезаписываются, конфликты видны в `/kit conflicts`);
- появятся инструменты `repo_map`, `checkpoint`, `plan`, `guardrails`,
  `browser_qa`, `github_review`;
- quality-контракт и авто-загрузка компактных навыков включатся вместе с kit.

## 4. Донастроить

- **GitHub PR/CI**: `gh auth login` (нужен `repo` scope).
- **Browser QA**: установленный Chrome или Edge; проверка — `browser_qa action=status`.
- **Guardrails**: по умолчанию включены; `DSH_GUARDRAILS=off` — аварийный
  выключатель. Политика при необходимости: `~/.dsh/guardrails.json`.
- **План**: `.dsh/PLAN.md` в проекте; `plan action=approve confirm=true` — только
  после явного согласования.

## 5. Не устанавливай bridge дважды

Kit уже содержит `dsh-memory-bridge`. Отдельно репозиторий
`dsh-memory-bridge` нужен для standalone-режима или резервной копии; если
поставить и kit, и standalone-плагин, будут конфликты plugin id.

## 6. Обновление с ноутбука

```powershell
cd dsh-desktop-kit
git pull origin main
```

Затем переустанови bundle из той же папки (Plugins → переустановить/Reinstall)
и перезапусти DSH. Навыки обновятся через `/kit sync`; локальные правки
сохранятся.

## 7. Быстрая проверка

```text
/kit status
repo_map action=stats
guardrails action=status
browser_qa action=status
github_review action=status
```

Ожидаемо: 21 плагин, 35 навыков, guardrails ON, Chrome найден, gh
авторизован (если настроен).

## 8. Если что-то пошло не так

- **DSH не видит bundle** — проверь, что папка содержит `package.json`,
  `cordis.patch.yml` и `client.js`; перезапусти профиль.
- **Навыки не появились** — `/kit sync`; при конфликте — `/kit conflicts`.
- **Guardrails блокирует запись** — это защищённый путь (`.env`, ключи,
  `.git`); отключи аварийно `DSH_GUARDRAILS=off` и сообщи, что именно
  блокируется.
- **Browser QA не находит Chrome** — задай `CHROME_PATH` или поставь Edge.

## Версии

- kit: `2.31.0`
- bridge (внутри kit): `2.3.1`
- минимум DSH: `0.2.1-rc.5`, проверено на `0.2.2-rc.1`
