# TEST 2.38.1 — доступность демо-кита и честный a11y-аудит

Дата: 2026-12-04 · Windows 11 · Node 24.20 · Chrome 158.

## Проверки

| Команда | Результат |
|---|---|
| `browser_qa audit matrix=full` (showcase.html) | 5 ширин: 390×844, 844×390, 768×1024, 1024×768, 1440×900 — overflow 0, console 0, markup 0, покрытие 4/4 |
| `browser_qa a11y` (1440×900) | serious 0 · невидимый фокус 0 · перекрыт 1 (warn: skip-link в момент transition `top`) |
| `browser_qa interact` | 8/8: открыть модалку → заголовок «Удалить заявку» → закрыть → скрыта |
| `node tools/browser-qa-extras-tests.mjs` | 22 группы, включая «a11y reports aria-hidden focusables only in rendered blocks» |
| `node tools/run-tests.mjs --parallel` | все шаги зелёные |

## Что исправлено

- Демо-кит: закрытый `.modal` использует `inert` вместо `aria-hidden`; открытие снимает `inert`, закрытие ставит обратно.
- `browser_qa` a11y: `aria-hidden`-блок, который не рендерится (`display:none`/`visibility:hidden` через `checkVisibility`), не даёт `aria-hidden-focusable`; текстовый отчёт не печатает FAIL для программного (не клавиатурного) фокуса.

## Ограничения

- «Перекрыт 1» — артефакт пробы: skip-link поднимается `top:-120px → 16px` за 180 мс, а замер идёт сразу после программного фокуса. Для клавиатуры фокус виден (`base.css: :focus-visible`), переход — `--dur`.
- Проверено на Windows 11 + Chrome; Linux/macOS не запускались.
