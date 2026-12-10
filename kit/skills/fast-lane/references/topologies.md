# Топологии параллельной работы

## Fan-out

```
root
  ├ agent A → out/a.md
  ├ agent B → out/b.md
  ├ agent C → out/c.md
  └ agent D → out/d.md
root: merge
```

Когда: research, аудит, 5–8 независимых вопросов.
Нельзя: агенты пишут в один файл.

## Pipeline

```
stage 1 → stage 2 (стартует, как только есть вход) → stage 3
```

Когда: research → draft → verify. Стадии перекрываются; барьер только на фактах/финале.
Нельзя: делать вид, что стадия независима, если ей нужен полный результат предыдущей.

## Jury

```
3 агента → 3 варианта → root выбирает/синтезирует
```

Когда: дизайн, заголовок, стратегия. 2–3 варианта, не 10.

## Verifier

```
author → verifier (независимый) → root
```

Когда: факты, безопасность, юр/мед, ревью кода. Verifier не тот, кто писал.

## Worktree

```
writer A → worktree A
writer B → worktree B
root: merge + тест
```

Когда: два code-writer'а. Один файл — один worktree.

## Background

```
job: tests/npm/build/OCR
root: делает следующее
job done → уведомление → root собирает
```

Не polling; не ждать, если есть независимая работа.

## Ограничения

- 4–6 активных агентов; больше — coordination overhead.
- Один writer на файл.
- Общие файлы — только root.
- Гейты — последовательны.
