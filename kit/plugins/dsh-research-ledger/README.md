# dsh-research-ledger

Доказательный журнал для веб-исследований: каждое внешнее утверждение получает
источник, дату, цитату и статус проверки.

## Инструмент `research_ledger`

```text
research_ledger action=plan question="..." freshness=week domains=["api-docs.deepseek.com"]
research_ledger action=record claim="..." url="https://..." sourceDate=2026-11-12
  topic="pricing" quote="..." confidence=high
research_ledger action=verify
research_ledger action=summary
research_ledger action=list
research_ledger action=clear confirm=true
```

`plan` строит 4–8 запросов: исходный вопрос, official documentation, changelog,
`site:github.com`, указанные домены; плюс checklist и freshness policy.
`verify` кэширует проверку на 7 дней; `force=true` проверяет заново.

`plan` также создаёт DAG: `q1… → verify → synthesize`. Двигай статусы:

```text
research_ledger action=progress node=q1 status=done evidence="2 sources checked"
```


## Что проверяет

- URL только публичный `http(s)`; `localhost`, приватные IP и credentials
  запрещены (защита от SSRF);
- нет даты источника, дата старше 365 дней;
- ссылка недоступна при `verify`;
- claim без второго источника по `topic`;
- `contested` — источник(и) противоречат друг другу;
- нет цитаты.

Ledger: `.dsh/research/ledger.json` (до 300 claim). Системный промпт получает
короткую сводку, чтобы модель видела пробелы до финального ответа.

## Ограничения

- Проверка ссылки — сетевой GET с таймаутом 8 секунд; 403/бот-защита считается
  недоступной, а не «ложью».
- Противоречия помечаются вручную/агентом через `contested`; это не NLP-анализ.
- Не храните секреты, токены и приватные URL.

