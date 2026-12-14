# DSH Desktop Kit 2.45.1 — проверка

**Дата:** 2026-12-14 · **Node:** v24.16.0 · **DSH:** 0.3.0-rc.2 (Windows, Electron Desktop) · **Платформа:** Windows 11.
**Предмет:** окно превью файлов стартует ниже заголовка окна Windows (системные кнопки больше не перекрывают «Закрыть» и `Esc`).

## Причина дефекта 2.45.0

В Windows-приложении DSH окно использует `titleBarStyle: "hidden"` + `titleBarOverlay` высотой 40–42 px: заголовок и кнопки «свернуть / развернуть / закрыть» рисуются поверх верхней полосы веб-контента. DSH публикует это как `html[data-windows-titlebar]` и переменную `--dsh-windows-titlebar-height` на корне.

Шторка предпросмотра (`[data-rightbar-col] { position: fixed; top: 0 }`) и панель Aurora (`.aurora-preview-bar { top: 0 }`) начинались с самого верха, поэтому в правом верхнем углу системные кнопки окна оказывались поверх `Esc` и «Закрыть». В браузерном стенде заголовка нет — дефект не воспроизводился. Закрыть превью можно было только `Esc` или кликом по подложке.

## Что изменено

- Введена переменная `--aurora-titlebar-top`: `0px` по умолчанию и `var(--dsh-windows-titlebar-height, 0px)` при `html[data-windows-titlebar]:not([data-fullscreen])`.
- Шторка: `top: var(--aurora-titlebar-top, 0px)` (высота — до `bottom: 0`).
- Панель Aurora: `top: var(--aurora-titlebar-top, 0px)`; её высота 48 px сохраняется, содержимое шторки по-прежнему получает `padding-top: 48px`.
- В полноэкранном режиме (`data-fullscreen`) смещение снимается; после выхода возвращается.
- Подложка, `Esc`, фокус, ловушка `Tab`, палитра поверх (`z-index: 15`), скрытие полосы вкладок и `.gkb-fab` не менялись.

## Проверка

Симуляция Windows-заголовка в живом стенде (DSH 0.3.0-rc.2, 1440×771): `document.documentElement.setAttribute("data-windows-titlebar", "")` и `--dsh-windows-titlebar-height: 42px` — те же атрибуты и переменная, что публикует Desktop; DSH при этом сам применяет свою Windows-раскладку (`padding-top` фрейма и полосу перетаскивания).

| Проверка | Результат |
|---|---|
| Синтаксис и сборка | `node --check` OK; `npm run build:client` — 13 частей; `npm run check:client` OK |
| Юнит-тесты Aurora Shell | **311 проверок, OK** (2.45.0 — 307); добавлены 4 проверки смещения |
| `npm test` | 56/56 шагов |
| `npm run check:release` | OK для 2.45.1 |
| Заголовок 42 px, 3 файла подряд | одна вкладка `nvstats-ui.png`; колонка `[619, 42, 821, 729]` (top 42); панель `[620, 42, 820, 48]`; кнопка «Закрыть» `[1330, 49, 100, 34]`; `elementFromPoint` в центре кнопки — `SPAN` внутри `.aurora-preview-close`; overflow 0; `errors=[]` |
| Клик по «Закрыть» | `data-aurora-preview` снят; панель удалена; фокус на `button.hKdVjq_fileLink`; overflow 0 |
| Повторное открытие + `data-fullscreen` | `--aurora-titlebar-top: 0px`; `colTop = 0`, `barTop = 0` |
| Снятие `data-fullscreen` | `--aurora-titlebar-top: 42px`; `colTop = 42`, `barTop = 42`, высота панели 48 |
| `Esc` | шторка и панель закрыты |
| Без заголовка (браузерный режим) | `--aurora-titlebar-top: 0px`; поведение 2.45.0 сохранено (проверено прогонами 1440/768/390, light/dark) |

Скриншот: `.dsh/live-ui/preview-winbar-1440.png` (заголовок 0–42 px свободен, шторка и панель ниже, «Закрыть» видна).

## Ограничения

- Проверка выполнена симуляцией атрибутов Desktop в браузерном стенде; в реальном Electron-окне сценарий воспроизводился по скриншоту владельца и по коду Electron (`titleBarOverlay.height: 40–42`).
- Селекторы и переменная `--dsh-windows-titlebar-height` относятся к DSH 0.3.0-rc.2; при смене механизма заголовка потребуется правка одного CSS-блока.
- Остальные ограничения 2.45.0 в силе: нативная панель предпросмотра, Windows-only проверка, `z-index: 15` ниже оверлейного слоя DSH.
