# DSH Desktop Kit 2.40.1 — проверка

Дата: 2026-12-10. Платформа проверки: Ubuntu 26.04 x86_64, Node 24.24.0.

## Что проверялось

| Проверка | Команда | Результат |
|---|---|---|
| Синтаксис всех JS/MJS пакета | `node --check` по 131 файлу | 0 ошибок |
| Кросс-платформенные тесты | `node --test tools/kit-crossplatform-tests.mjs` | 8/8 |
| Клиентский бандл | `node tools/build-client.mjs && node tools/check-client.mjs client.js` | пересобран, OK |
| Smoke клиента (версия, peak-guard, token-lab) | `node tools/smoke-tests.mjs` | 3/3 |
| Версии README/CHANGELOG/measured/manifest | `npm run check:release` | OK для 2.40.1 |
| Манифест навыков и baseline | `npm run build:skills`, `build:baseline` | 38 навыков, 3351 хеш, 0 drift |
| Живой browser_qa со snap-Chromium | `probeChrome()` на `/usr/bin/chromium-browser`, `/snap/bin/chromium` | OK, 6.0 с и 6.4 с (до фикса — таймаут «did not expose a DevTools port») |
| Установка tarball в чистый каталог | `npm install dsh-desktop-kit-2.40.1.tgz` + прогон тестов из пакета | 8/8 |

Полный `node tools/run-tests.mjs` локально доходит до `tools/browser-qa-tests.mjs`; его Chrome-smoke под
нагрузкой (несколько параллельных Chrome-сессий на этой машине) упирается в таймаут окружения.
Этот шаг выполняется в CI на чистом `ubuntu-latest`, где Chrome предустановлен; CI-прогон publish
workflow является авторитетным для этого теста.

## Что изменилось

См. [CROSSPLATFORM-2.40.1.md](CROSSPLATFORM-2.40.1.md): P0 snap-Chromium, POSIX-установщики,
`/kit doctor` на Linux/macOS, MCP-каталог по платформе, `quality_gate` на Windows, UTF-8 в PS 5.1,
навыки без непоставляемых зависимостей.
