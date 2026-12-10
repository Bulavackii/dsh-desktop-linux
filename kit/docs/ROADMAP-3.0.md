# DSH Memory Fabric — программа развития kit и плагинов

**Дата:** 2026-11-09  
**Статус:** предложение к утверждению (v1)  
**Область:** `dsh-desktop-kit` 3.x, `dsh-memory-bridge` 3.x, `dsh-project-memory` 2.x,
`dsh-profile-transfer` 2.x и остальные семь плагинов kit.

---

## 1. Коротко

Сейчас это четырнадцать хороших локальных плагинов, которые работают по отдельности. Следующий уровень —
**единая локальная «Memory Fabric»**: локальный Markdown остаётся источником истины, к нему
добавляются проверяемые метаданные (происхождение, уверенность, время), локальный поиск и
семантическое слияние, а GitHub остаётся транспортом и резервной копией. Сверху — один
«Memory Hub» с диагностикой, историей, конфликтами и переносом между машинами.

Цель программы:

1. **Ноль молчаливых потерь данных** при синхронизации и переносах.
2. **Память, которая умеет выбирать, что важно**, а не просто хранить всё (LongMemEval:
   извлечение, многосессионные выводы, время, обновления, abstention).
3. **Ноль обязательных токенов** для синхронизации и базовой памяти; LLM — только
   по явному действию пользователя.
4. **Промышленный релиз**: CI, тесты, безопасность, npm trusted publishing, документация.

---

## 2. Что уже есть (аудит на 2026-11-09)

| Компонент | Версия | Сильные стороны | Ограничения |
|---|---:|---|---|
| `dsh-desktop-kit` | 2.7.2 | 14 плагинов, 30 навыков, сборка, update-safe, doctor, CI | 8.5 MB пакет, нет единого хаба и сквозной диагностики |
| `dsh-project-memory` | 1.1.3 | локальный автоскан, дайджест ≤ 2800 символов, redaction, `/memory`, принятие синхронизированного досье | нет индекса/поиска, provenance/confidence, temporal, дедупликации, health-метрик |
| `dsh-memory-bridge` | 2.2.1 | приватный GitHub, 3-way merge, конфликты, история/откат, проверка приватности, 0 токенов | нужен `gh`, merge по строкам, нет per-project controls, backoff, semantic merge, device flow |
| `dsh-profile-transfer` | 1.3.1 | профиль, навыки, workspace, локальные плагины, bootstrap | архив `.tar.gz` без шифрования/подписи, нет preview/delta/rollback |
| `dsh-gkb-ru-ui` | 2.0.1 | русская локализация | нет полного QA локали и глоссария |
| `dsh-token-lab` | 1.0.0 | замер контекста, состав | нет прогноза бюджета, ROI навыков, алертов |
| `dsh-peak-guard` | 1.2.0 | защита от пиков контекста | нет прогноза и per-model окон |
| `dsh-session-move` | 1.0.0 | перенос сессий | нет транзакционности/rollback/bulk |
| `dsh-skill-autopilot` | 1.0.1 | подсказка навыков | нет explainability, метрик успеха, семантического роутинга |

Текущая проверка: kit `npm test` — exit 0; smoke 49/49, bridge 35/35,
transfer 49/49; `check-client`, `validate-skills`, `build-client` — OK;
kit установлен локально в профиль, bridge-маршруты живы.

---

## 3. Что говорит исследование (актуально на 2026-11-09)

- **DSH-плагины — это Cordis Fiber.** `inject` ждёт сервисы; при исчезновении сервиса плагин
  выгружается и загружается снова, HMR перезапускает `apply` и снимает старые регистрации.
  Значит архитектуру нужно строить на `ctx.effect`, дочерних `ctx.plugin()` и явных `inject`,
  не полагаясь на «вечные» глобальные объекты. ([DeepSeek Harness: plugins and lifecycle](https://github.com/deepseek-ai/DeepSeek-Harness/blob/master/docs/user/develop/framework/index.md?plain=1))
- **LongMemEval (ICLR 2025)** измеряет пять способностей: извлечение информации,
  многосессионное рассуждение, временное рассуждение, обновление знаний и abstention; у
  коммерческих ассистентов и long-context LLM падение до 30%. Ключевые оптимизации —
  сессионная декомпозиция, расширение ключей фактами и time-aware query expansion; стадии —
  индексация, извлечение, чтение. ([LongMemEval, arXiv:2410.10813](https://arxiv.org/abs/2410.10813))
- **Память — это не склад, а работа с решениями.** Обзоры бенчмарков показывают, что самые
  сложные вопросы проверяют, что сохранить, что устарело, чему нельзя доверять и когда
  воздержаться. ([What Do Memory Benchmarks Actually Measure?](https://huggingface.co/blog/mjfk/agentic-memory-benchmark))
- **Mem0** строит память как pipeline `ADD/UPDATE/DELETE/NOOP`, но известны риски
  галлюцинированных записей и потери истории при агрессивном update; **MemGPT** управляет
  памятью через pressure-триггеры и дорогие LLM-вызовы. Вывод: нужна детерминированная база
  с provenance/confidence и опциональная LLM-консолидация, а не постоянная LLM-запись.
  ([Mem0, arXiv:2504.19413](https://arxiv.org/abs/2504.19413),
  [MemGPT, arXiv:2310.08560](https://arxiv.org/abs/2310.08560))
- **Local-first** — семь принципов: быстро, мультиустройство, офлайн, коллаборация, долговечность,
  приватность, контроль пользователя; Git — хороший асинхронный транспорт, но не real-time
  merge. ([Ink & Switch: Local-first software](https://www.inkandswitch.com/local-first/))
- **CRDT (Yjs/Automerge)** дают автоматическое слияние, но хранят всю историю и могут давать
  синтаксически невалидный Markdown при конкурентных правках; для асинхронной памяти одного
  пользователя семантический блочный merge выгоднее. ([Yjs docs](https://docs.yjs.dev/),
  [Automerge](https://automerge.org/))
- **GitHub Device Flow** позволяет авторизовать CLI/desktop-приложение без `gh`, без
  client secret и без собственного сервера; токен можно хранить в защищённом хранилище ОС.
  ([GitHub: authorizing OAuth apps, device flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow))
- **npm trusted publishing** публикует через OIDC без долгоживущих токенов; provenance
  автоматически подписывается Sigstore, но **не генерируется для приватных репозиториев**
  и требует публичного repo/package. Это важно для нашего private-подхода.
  ([npm trusted publishing](https://docs.npmjs.com/trusted-publishers),
  [npm provenance](https://docs.npmjs.com/generating-provenance-statements))
- **Секреты** надо ловить до публикации: gitleaks (git/dir/stdin, pre-commit, CI),
  GitHub secret scanning/push protection, а не только redaction в памяти.
  ([gitleaks](https://github.com/gitleaks/gitleaks),
  [GitHub secret scanning](https://docs.github.com/en/code-security/secret-scanning))
- **Локальный поиск** без сервера: SQLite FTS5/BM25; для 10–50k фактов достаточно
  JS-инвертированного индекса или `node:sqlite`, без внешних сервисов.
  ([SQLite FTS5](https://sqlite.org/fts5.html))

---

## 4. Целевая архитектура

```
                 ┌──────────────────────── DSH Memory Hub (UI) ───────────────────────┐
                 │  статус · проекты · поиск · конфликты · история · перенос · doctor │
                 └───────────────▲────────────────────────────▲───────────────────────┘
                                 │ RPC                        │ RPC
      ┌──────────────────────────┴─────────┐      ┌───────────┴──────────────────────┐
      │ dsh-project-memory 2.x             │      │ dsh-memory-bridge 3.x           │
      │ Markdown (канон)                   │      │ Semantic Sync Engine            │
      │ + derived index (FTS/BM25)         │◄────►│ block merge · event log · retry │
      │ + provenance/confidence/temporal   │      │ private GitHub transport        │
      │ + health/doctor/bench              │      │ history · restore · conflict UI │
      └──────────────┬─────────────────────┘      └───────────┬─────────────────────┘
                     │                                        │
      ┌──────────────▼─────────────┐             ┌────────────▼─────────────────────┐
      │ dsh-profile-transfer 2.x   │             │ GitHub (private)                  │
      │ encrypted signed archive   │             │ repo as cloud peer / history      │
      │ preview · delta · rollback │             │ no personal data in package       │
      └────────────────────────────┘             └───────────────────────────────────┘
```

### 4.1 Память (project-memory 2.0)

- **Канон:** Markdown + JSON-манифест; journal — событийный JSONL/Markdown append-only.
- **Derived index:** локальный индекс фактов/секций/журнала с BM25 + фильтрами
  проект/тип/время; обновление инкрементальное; индекс можно удалить и перестроить.
- **Fact model:** `id`, `text`, `kind`, `project`, `source`, `validFrom`, `recordedAt`,
  `lastSeen`, `confidence`, `supersedes`, `tags`; без LLM — эвристики из заголовков/маркеров.
- **Retrieval:** budget-aware упаковка (≤ N символов), recency/importance/confidence,
  MMR-разнообразие, abstention при низком score; explain-почему факт попал в дайджест.
- **Consolidation:** дедупликация near-duplicate, supersede по ключу, месячная архивация
  журнала, «предложения» на основе git-диффов (review before write).
- **Health:** stale/дубли/конфликты/отсутствующие секции/размер; `/memory doctor` + UI.
- **Bench:** фикстуры на 5 способностей LongMemEval-типа (retrieval precision/recall,
  temporal, update, abstention), прогон в CI; сравнение «digest vs full-context».

### 4.2 Синхронизация (bridge 3.0)

- **Semantic Markdown merge:** блоки Markdown (заголовок, список, таблица, параграф, код);
  стабильные block-id по контент-хэшу; трёхсторонний merge на уровне блоков; списки —
  union; таблицы — по ключу строки/столбца; журнал — append-only union. Конфликт только когда
  один блок изменён по-разному; сохранение синтаксиса Markdown гарантировано.
- **Operation log / base snapshots:** локальный append-only лог операций (deviceId, opId,
  timestamp, blockId, hash) для диагностики/повторов; Git commit — снимок.
- **Sync engine:** per-project sync/exclude, очередь, exponential backoff + jitter,
  lock на проект, offline-детект, rate-limit-aware, статус сети/репо, идемпотентные retry;
  «синхронизировать проект» и «исключить» в UI.
- **Conflict UX:** 3-way diff по блокам, ручной редактор, «мой/их/оба/выбрать блоки»,
  история и откат (уже есть), preview до записи, бэкап.
- **Auth:** гибрид — существующий `gh` CLI + встроенный GitHub Device Flow OAuth
  (без `gh`, без сервера), токен в ОС-хранилище (DPAPI), refresh/истечение, revoke;
  проверка scope `repo`, private-only; никаких токенов в репозитории/логах.
- **Transport safety:** проверка приватности перед каждым циклом (есть), gitleaks перед push,
  redaction, блокировка при публичном репо, never force.
- **Security:** threat model, secret scanning, SBOM? (опционально), safe mode.

### 4.3 Перенос (profile-transfer 2.0)

- **Encrypted archive:** AES-256-GCM + scrypt (или age-совместимый формат), passphrase,
  подпись/манифест SHA-256, версия формата; потоково, без загрузки гигабайт в RAM.
- **Preview/dry-run:** что будет перезаписано, конфликты реестра, размеры, diff.
- **Selective restore:** по группам, per-profile, merge registry (уже есть), rollback snapshot.
- **Delta/incremental:** по content-hash, исключение неизменных large workspaces.
- **Bridge config:** перенос repo/branch/enabled/autoSync без машинных путей и секретов;
  проверка, установлен ли bridge; после переноса — «подключить и включить» одним действием.
- **Безопасность:** path traversal, limits, очистка temp, отзыв пароля/ключей.

### 4.4 Kit UX 3.0

- **Memory Hub** — единая секция настроек: health score, sync status, конфликты, история,
  список проектов, поиск по досье/журналу, рекомендуемые действия.
- **Notifications:** бейдж/уведомления о конфликтах, ошибках sync, stale памяти, приближении
  контекстного пика; не спамить.
- **`/kit doctor`:** окружение, git/gh/device flow, repo privacy, конфликты, плагины, навыки,
  память, переносы; экспорт redacted ZIP диагностики.
- **Accessibility/i18n:** AA-контраст, 1440/390, light/dark, reduced motion, keyboard;
  ru/en/zh, единый глоссарий.
- **Visual QA:** Playwright screenshots + diff, живые сценарии, preview-harness для CI.

### 4.5 Остальные плагины

- **gkb-ru-ui:** полный locale QA, глоссарий, переключение, скриншот-тесты.
- **token-lab:** прогноз бюджета, стоимость навыков/ROI, prompt-composition diff, алерты.
- **peak-guard:** прогноз пиков по модели/контексту, настраиваемые окна, auto-suggest compact.
- **session-move:** транзакционный перенос, dry-run/rollback, bulk, проверка ссылок.
- **skill-autopilot:** explainable top-k, локальный семантический роутинг (TF-IDF/BM25),
  обратная связь по успеху, стоимость подсказки.
- **profile-transfer:** см. 4.3.

---

## 5. Дорожная карта (10–12 недель, можно параллелить)

### S0. Фундамент релиза и качества — 1 неделя

- CI matrix (Windows/Node 22/24), `npm test`, `npm pack --dry-run`, `check-client`,
  `validate-skills`, build reproducibility.
- gitleaks pre-commit + CI; `npm audit`; secret scanning.
- Release workflow: trusted publishing/OIDC, `publish.yml`, versioning, GitHub Release,
  checksums, CHANGELOG.
- Исправить/дописать то, что найдёт live-smoke kit 2.3.0.
- **Выход:** зелёный CI, воспроизводимый `dsh-desktop-kit-2.3.0.tgz`, план публикации.

### S0.5. Память на флешке — сделано (bridge 2.3.0 / kit 2.4.0)

- экспорт досье в `dsh-memory-portable/` на флешку;
- манифест + SHA-256 каждого файла;
- сканирование флешки, статусы new/update/same;
- импорт с бэкапом существующих досье;
- UI в настройках «Память проектов» → «Перенос через флешку»;
- тест: экспорт → подмена файла отклоняется → импорт на третью машину.

### S1. Sync 3.0: надёжность и семантика — 2–3 недели

- per-project sync/exclude; lock; backoff/jitter; offline queue; retry.
- backoff-логи и метрики; `/sync` diagnostic (уже есть) + redacted bundle.
- semantic block merge прототип + fuzz-тесты (1000 случайных правок, 0 silent loss).
- conflict preview/diff на блоках; manual editor.
- device flow OAuth (opt-in) + DPAPI token store; `gh` fallback.

### S2. Memory 2.0: индекс и качество — 2–3 недели

- derived index + incremental rebuild; search API/tool; budget-aware retrieval; explain.
- provenance/confidence/temporal; dedup/supersede; health/doctor; monthly journal archive.
- digest: conflict/error alert только при проблеме; abstention.
- benchmark suite + CI; memory proposals из git diff (review).

### S3. Transfer 2.0: шифрование и перенос — 2 недели

- encrypted signed archive; preview/dry-run; rollback; delta.
- bridge config; post-transfer doctor; bootstrap.
- tests: wrong passphrase, tamper, path traversal, huge workspace, rollback.

### S4. Hub и остальные плагины — 2–3 недели

- Memory Hub, notifications, `/kit doctor`, search UI, history/timeline.
- token-lab, peak-guard, session-move, autopilot, gkb upgrades.
- accessibility/i18n and visual regression.

### S5. Релиз 3.0 — 1 неделя

- migration/upgrade docs, screenshots, README, security policy, FAQ.
- load/perf tests; memory/cpu budgets.
- npm publish bridge 3.0 + kit 3.0 (staged/trusted), GitHub Release, checksums.
- post-release smoke on clean profile.

---

## 6. Приоритетный backlog

| Приоритет | Задача | Компонент | Проверка |
|---|---|---|---|
| P0 | per-project sync/exclude + backoff/jitter + lock | bridge | тесты на 2 клонах, retry, offline |
| P0 | semantic block merge + fuzz | bridge | 1000 сценариев, нет молчаливой потери |
| P0 | gitleaks + CI + release workflow | kit | CI зелёный, gitleaks 0 |
| P0 | encrypted transfer archive + preview/rollback | transfer | wrong key/tamper/path traversal |
| P0 | `/kit doctor` + redacted diagnostic bundle | kit | live-сценарии |
| P1 | derived memory index + search + explain | memory | precision/recall fixtures |
| P1 | provenance/confidence/temporal + health | memory | doctor/bench |
| P1 | device flow OAuth + DPAPI | bridge | auth flow без gh |
| P1 | Memory Hub + notifications | kit | 1440/390, light/dark, AA |
| P1 | token-lab forecast/ROI, peak-guard forecast | token-lab/peak-guard | расчёты + UI |
| P2 | memory proposals из git diff (review) | memory/bridge | approve/reject |
| P2 | optional local embeddings | memory | offline benchmark |
| P2 | CRDT/real-time collaboration | bridge | research spike, не в 3.0 |

---

## 7. Метрики и критерии приёмки

**Данные**
- 1000 случайных сценариев merge: ни одной молчаливой потери; 100% восстановимо.
- restore/history/backup проверены на реальном репозитории.
- transfer: tamper/wrong passphrase/path traversal отклоняются.

**Синхронизация**
- Успешность после retry ≥ 99% в тестовом сценарии; p95 ручной sync ≤ 5 c для 100 файлов.
- Публичный репозиторий → синхронизация остановлена; неизвестная приватность → остановлена.
- 0 токенов LLM на синхронизацию.

**Память**
- Дайджест ≤ 2800 символов по умолчанию; retrieval ≤ 1200 символов в контексте.
- Benchmark: precision@k/recall/abstention выше baseline «full dossier» на синтетике.
- `/memory doctor` находит stale/дубли/конфликты; исправление не удаляет данные.

**UX**
- 1440/768/390, light/dark, AA, нет горизонтального скролла; setup ≤ 5 кликов.
- Visual regression: 0 необъяснённых diff.

**Релиз**
- CI зелёный на Windows; пакет детерминирован; npm publish dry-run OK.
- Trusted publishing или явно документированный exception (private repo → no provenance).
- README/скриншоты/CHANGELOG/security policy обновлены.

---

## 8. Риски и откат

| Риск | Митигация |
|---|---|
| Повреждение досье merge-ом | backup перед записью (есть), snapshots, restore, fuzz, never force |
| Рассинхронизация схем | версионирование JSON, миграции + тесты, `schemaVersion` |
| Раздувание пакета | allowlist, build-time excludes, size budget 10 MB |
| Токены/секреты | redaction, gitleaks, secret scanning, DPAPI, private-only, revoke |
| Сложность CRDT | не вводим в 3.0; semantic merge + operation log |
| LLM-стоимость | deterministic by default; LLM только явно и с бюджетом |
| Несовместимость DSH | matrix 0.2.x, `inject`/Fiber, HMR tests, version gate |
| Публикация из private repo | документируем отсутствие provenance; вариант — public source repo |

**Откат:** feature-флаг на каждую новую подсистему, старые версии плагинов в CHANGELOG,
локальные бэкапы, `dsh-desktop-kit` rollback, restore из GitHub commit.

---

## 9. Решения, которые нужны от владельца

1. **Merge:** semantic block merge (рекомендую) или CRDT-подход?
2. **Auth:** оставить только `gh` или добавить встроенный Device Flow (рекомендую гибрид)?
3. **Retrieval:** детерминированный локальный индекс (рекомендую) или сразу эмбеддинги?
4. **Шифрование переносов:** включать по умолчанию passphrase (рекомендую да) или опционально?
5. **Публикация/provenance:** оставить репозитории private (provenance не будет) или сделать
   исходники kit/bridge публичными ради trusted publishing/provenance?
6. **Темп:** сначала S0+S1 (sync/quality), затем S2 (memory) — или memory важнее?

---

## 10. Первый спринт (S0) — конкретные шаги

1. `.github/workflows/test.yml`: matrix Windows, Node 22/24; `npm test`, `npm pack --dry-run`,
   `check-client`, `validate-skills`.
2. `.github/workflows/security.yml`: gitleaks + `npm audit`; fail on findings.
3. `.github/workflows/publish.yml`: OIDC trusted publishing (после решения по п.9.5),
   staged publish, `id-token: write`, `repository.url` в package.json.
4. `docs/SECURITY.md`, `SECURITY.md`, `docs/RELEASE.md`.
5. Bridge: backoff/jitter, per-project controls, sync diagnostics; тесты.
6. Memory: conflict alert в дайджесте + `/memory doctor`; тесты.
7. Transfer: manifest checksum + preview/dry-run; тесты.
8. Kit: `/kit doctor` + redacted bundle; screenshot acceptance.
9. Прогнать live-smoke: настройки, синхронизация, конфликт, история, перенос.
10. Обновить CHANGELOG/README/roadmap после каждого спринта.

---

## Источники

- [DeepSeek Harness: plugins and lifecycle](https://github.com/deepseek-ai/DeepSeek-Harness/blob/master/docs/user/develop/framework/index.md?plain=1)
- [DeepSeek Harness: your first plugin](https://github.com/deepseek-ai/DeepSeek-Harness/blob/master/docs/user/develop/basic/index.md?plain=1)
- [LongMemEval, ICLR 2025 (arXiv:2410.10813)](https://arxiv.org/abs/2410.10813)
- [What Do Memory Benchmarks Actually Measure? (2026)](https://huggingface.co/blog/mjfk/agentic-memory-benchmark)
- [Mem0 (arXiv:2504.19413)](https://arxiv.org/abs/2504.19413)
- [MemGPT (arXiv:2310.08560)](https://arxiv.org/abs/2310.08560)
- [Local-first software, Ink & Switch](https://www.inkandswitch.com/local-first/)
- [Yjs CRDT documentation](https://docs.yjs.dev/)
- [GitHub OAuth device flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow)
- [npm trusted publishing](https://docs.npmjs.com/trusted-publishers)
- [npm provenance](https://docs.npmjs.com/generating-provenance-statements)
- [gitleaks](https://github.com/gitleaks/gitleaks)
- [GitHub secret scanning](https://docs.github.com/en/code-security/secret-scanning)
- [SQLite FTS5](https://sqlite.org/fts5.html)
