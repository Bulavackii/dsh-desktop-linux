# Fast lane: параллельная редакция

> Цель — 2–4× быстрее без снижения гейтов. Параллельны только независимые стадии; факт-чек, юр-этика и финальное решение остаются последовательными.

## Роли и write-scopes

| Агент | Пишет | Не трогает |
|---|---|---|
| researcher | `facts.md`, `sources.md` | текст статьи |
| stylist | `style.md`, `refs.md` | факты |
| visualist | `cover/`, `visual.json` | текст |
| drafter | `draft.md` | факты/стиль |
| verifier | `fact-check.md` | текст |
| legal | `legal-notes.md` | текст |
| seo | `seo.md`, `social.md` | текст |

Все файлы — в `publication/`; root сводит.

## workflow-скрипт (вставить в tool `workflow`)

```js
const brief = args.brief;
const dir = `publication/${args.slug}`;
phase("research + style + visual");
const [facts, style, cover] = await parallel([
  () => agent(`Ресёрч для публикации. Бриф: ${JSON.stringify(brief)}.
3–5 источников, официальные приоритетны. Верни markdown: claim | source URL | date | quote | status.
Пиши только в ${dir}/facts.md. Не пиши статью.`, { label: "researcher", phase: "research" }),
  () => agent(`Проанализируй 3–5 референсов канала "${brief.channel}" по теме "${brief.topic}".
Верни стиль-карту: голос, ритм, лексика, структура, приёмы, табу. Без копирования.
Пиши только в ${dir}/style.md.`, { label: "stylist", phase: "style" }),
  () => agent(`Арт-направление для "${brief.title}". 3 концепта, палитра, композиция, формат.
Сгенерируй обложку: node tools/visual-studio.mjs --template editorial --title "..." --out ${dir}/cover --png.
Пиши только в ${dir}/cover и ${dir}/visual.json.`, { label: "visualist", phase: "visual" }),
]);
phase("draft");
const draft = await agent(`Напиши ${brief.mode} по брифу ${JSON.stringify(brief)}.
Используй ${dir}/facts.md и ${dir}/style.md. Не выдумывай факты. Объём ${brief.length}.
Пиши только в ${dir}/draft.md.`, { label: "drafter", phase: "draft" });
phase("gates");
const [factCheck, legal, seo] = await parallel([
  () => agent(`Сверь ${dir}/draft.md с ${dir}/facts.md. Каждое утверждение — source/date/status.
Верни ${dir}/fact-check.md; список неподтверждённого.`, { label: "verifier" }),
  () => agent(`Юр/этика для ${brief.mode}; гос/мед — 118н/152-ФЗ/38-ФЗ.
Верни ${dir}/legal-notes.md и риск-флаги.`, { label: "legal" }),
  () => agent(`SEO и соцверсии для ${dir}/draft.md; title/description/H1/social.
Верни ${dir}/seo.md и ${dir}/social.md.`, { label: "seo" }),
]);
return { draft, facts, style, cover, factCheck, legal, seo, files: dir };
```

## Правила

1. Один brief freeze до старта; никаких вопросов в процессе.
2. Агенты не пишут в один файл; root — единственная точка сборки.
3. Факт-чек и legal — отдельные агенты, не автор.
4. Визуал стартует после заголовка, не после текста.
5. Один preview; правки — списком, не по одной.
6. Если gates красные — не «сглаживать», а править причину.

## Ожидаемо

- статья 1200 слов: 20–35 мин → 8–12 мин;
- пакет с 3 картинками: 1,5–2 ч → 30–45 мин;
- повторяющийся формат: 3–5× за счёт style-card и шаблонов.
