# Инструменты ускорения и качества

## Source packs / поиск

```powershell
node tools/source-packs.mjs list
node tools/source-packs.mjs plan --topic "приказ 118н" --pack law --limit 5
```

Официальные домены, 3–6 запросов, без дублей. Дальше — `web_search`/`web_fetch` + `research_ledger`. Eval — `tools/data/search-eval.json`; проверяется в `optimization-tests`.

## UI preflight

```powershell
node tools/ui-lint.mjs src/
node tools/ui-lint.mjs --strict src/
```

Ловит `outline:none` без `:focus-visible`, `!important`, отступы не кратные 4, перебор hex-цветов, `<img>` без alt, `<html>` без lang. Это **не** замена `browser_qa audit/a11y` — только быстрый preflight.

## Timing

```powershell
node tools/timing.mjs --label test -- node tools/run-tests.mjs --profile=fast
```

Пишет `.dsh/quality/timings.jsonl`: label, command, exit, ms. По нему видно, где реально простой.

## Release queue

```powershell
node tools/release-queue.mjs add "fix: …"
node tools/release-queue.mjs list
node tools/release-queue.mjs check
```

1–5 пунктов = релизный поезд. Больше 5 — резать; пусто — не релизить.

## Гейты

- UI: ui-lint → audit matrix=full → a11y → interact.
- Поиск: source pack → 2+ источника → fact ledger → verifier.
- Релиз: release queue check → full tests → tarball → publish → verify.
