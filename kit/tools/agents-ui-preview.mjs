import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-agent-extensions/client.js"), "utf8");
const css = client.match(/const CSS = `([\s\S]*?)`;\n\n    function fallbackError/u)[1];
const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agents — preview</title><style>body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,-apple-system,sans-serif;padding:32px}@media(max-width:640px){body{padding:16px}}${css}</style></head><body>
<section class="ag-root" aria-label="Агенты проекта">
  <div class="ag-head"><div><p class="ag-eyebrow">Agents · project roles</p><h2 class="ag-title">Агенты</h2><p class="ag-sub">Проектные роли из <code>.dsh/agents/*.md</code>. Их <code>tools</code>, <code>permission</code> и <code>model</code> применяются к дочернему агенту при запуске <code>project_agent</code>. Фоновые запуски и worktrees — здесь же.</p></div><button class="ag-btn">Обновить</button></div>
  <div class="ag-stats"><div class="ag-stat"><b>3</b><span>агентов</span></div><div class="ag-stat"><b>2</b><span>read-only</span></div><div class="ag-stat"><b>1</b><span>моделей</span></div></div>
  <section class="ag-kit" aria-label="Глобальные настройки Kit">
    <div class="ag-kit-head"><div><p class="ag-kit-eyebrow">Kit · global controls</p><h3 class="ag-kit-title">Автоматизация Kit</h3><p class="ag-kit-sub">Глобальные переключатели профиля. Действуют на новые чаты и проекты; проектные агенты и board остаются в <code>.dsh</code>.</p></div></div>
    <div class="ag-kit-grid">
      <div class="ag-kit-card"><div class="ag-kit-row"><div><div class="ag-kit-name">Research-first</div><p class="ag-kit-hint">Перед каждой задачей — поиск лучших мировых практик, 2+ источника, 2–3 референса.</p></div><label class="ag-switch"><input type="checkbox" checked>вкл</label></div></div>
      <div class="ag-kit-card"><div class="ag-kit-row"><div><div class="ag-kit-name">Авто-инициализация проектов</div><p class="ag-kit-hint">Первый чат создаёт <code>.dsh</code>, агентов, teams, verify и PROJECT.md.</p></div><label class="ag-switch"><input type="checkbox" checked>вкл</label></div></div>
      <div class="ag-kit-card"><div class="ag-kit-row"><div><div class="ag-kit-name">Авто-рой</div><p class="ag-kit-hint"><code>project_agent action=auto</code> сам решает, нужен ли read-only рой.</p></div><label class="ag-switch"><input type="checkbox" checked>вкл</label></div><div class="ag-kit-ctl"><label class="ag-kit-hint">Порог <select class="ag-kit-select"><option>3</option></select></label><label class="ag-kit-hint">Агентов <select class="ag-kit-select"><option>4</option></select></label></div></div>
      <div class="ag-kit-card"><div class="ag-kit-row"><div><div class="ag-kit-name">MCP bootstrap</div><p class="ag-kit-hint">Добавляет серверы с trusted=false; запуск только после явного trust.</p></div><label class="ag-switch"><input type="checkbox" checked>вкл</label></div><div class="ag-kit-ctl"><label class="ag-switch"><input type="checkbox" checked>Доверять</label><button class="ag-btn">Доверять все</button></div></div>
    </div>
    <div class="ag-kit-foot"><p class="ag-kit-hint">Trusted-серверы запускаются при старте DSH.</p><span class="ag-kit-saved">MCP trusted</span></div>
  </section>
  <div class="ag-grid">
    <article class="ag-card"><div class="ag-card-top"><span class="ag-name">reviewer</span><span class="ag-badge read">read-only</span></div><p class="ag-desc">Ревью диффа, тестов и рисков. Возвращает только findings.</p><div class="ag-meta"><span>model</span><code>deepseek-flash</code></div><div class="ag-tools"><span class="ag-tool">read</span><span class="ag-tool">grep</span><span class="ag-tool">bash</span></div></article>
    <article class="ag-card"><div class="ag-card-top"><span class="ag-name">researcher</span><span class="ag-badge read">read-only</span></div><p class="ag-desc">Исследует документацию и практики, не меняет код.</p><div class="ag-meta"><span>model</span><code>inherit</code></div><div class="ag-tools"><span class="ag-tool">read</span><span class="ag-tool">grep</span><span class="ag-tool">web_search</span><span class="ag-tool">web_fetch</span></div></article>
    <article class="ag-card"><div class="ag-card-top"><span class="ag-name">tester</span><span class="ag-badge write">workspace-write</span></div><p class="ag-desc">Запускает тесты и проверки в рабочей папке.</p><div class="ag-meta"><span>model</span><code>deepseek-flash</code></div><div class="ag-tools"><span class="ag-tool">read</span><span class="ag-tool">bash</span></div></article>
  </div>
  <div class="ag-section"><h3>Параллельная команда</h3><p class="ag-hint"><code>project_agent action=team names=[reviewer,researcher] lead=coordinator task=...</code> запускает 2–6 read-only ролей и лида, который видит их run id, пишет им через <code>team_message</code> и ведёт задачи на board.</p><div class="ag-tools"><span class="ag-tool">reviewer</span><span class="ag-tool">researcher</span><span class="ag-tool">tester</span><span class="ag-tool">coordinator · lead</span></div></div>
  <div class="ag-section"><h3>Доска команды</h3><p class="ag-hint"><code>team_board</code> — общий журнал сообщений и задач. Последние записи; полный журнал — <code>.dsh/agents/board.json</code>.</p><div class="ag-items">
    <article class="ag-item"><div class="ag-item-top"><code>coordinator</code><span>→ researcher</span></div><p class="ag-task">Проверь OAuth refresh и пришли findings в board.</p></article>
    <article class="ag-item"><div class="ag-item-top"><code>researcher</code><span>board</span></div><p class="ag-task">Refresh за 60 секунд подтверждён; audience проверяется.</p></article>
    <article class="ag-item"><div class="ag-item-top"><code>reviewer</code><span>→ coordinator</span></div><p class="ag-task">Нашёл race в отмене фонового run — детали в задаче.</p></article>
  </div><div class="ag-tools"><span class="ag-tool">✓ OAuth refresh</span><span class="ag-tool">… Проверить cancel</span><span class="ag-tool">⊘ Merge release notes</span><span class="ag-tool">✓ Browser audit</span></div></div>
  <div class="ag-section"><h3>Worktrees</h3><p class="ag-hint">Изолированные рабочие копии: <code>project_worktree create</code>, <code>merge</code> или <code>project_agent</code> с <code>worktree=auto</code>.</p><div class="ag-items">
    <article class="ag-item"><div class="ag-item-top"><code>dsh/reviewer-a1b2</code><span class="ag-status-completed">clean</span></div><p>C:\\Users\\bulav\\OneDrive\\Desktop\\Projects\\dsh\\.dsh\\worktrees\\reviewer-a1b2</p></article>
    <article class="ag-item"><div class="ag-item-top"><code>dsh/tester-c3d4</code><span class="ag-status-running">dirty</span></div><p>C:\\Users\\bulav\\OneDrive\\Desktop\\Projects\\dsh\\.dsh\\worktrees\\tester-c3d4</p></article>
  </div></div>
  <div class="ag-section"><h3>Фоновые запуски</h3><p class="ag-hint"><code>project_agent</code> с <code>background=true</code> возвращает id сразу; статус сохраняется в <code>.dsh/agents/runs.json</code>.</p><div class="ag-items">
    <article class="ag-item"><div class="ag-item-top"><code>reviewer</code><span class="ag-status-running">running</span></div><p class="ag-task">Проверить дифф MCP prompts на регрессии и утечки токенов.</p><div class="ag-actions"><p>dsh/reviewer-a1b2</p><button class="ag-btn">Остановить</button></div></article>
    <article class="ag-item"><div class="ag-item-top"><code>tester</code><span class="ag-status-completed">completed</span></div><p class="ag-task">Прогнать npm test и browser QA на 390/768/1440.</p><div class="ag-actions"><p>dsh/tester-c3d4</p></div></article>
  </div></div>
  <p class="ag-note">Проект: C:\\Users\\bulav\\OneDrive\\Desktop\\Projects\\dsh</p>
</section></body></html>`;
const out = path.join(root, ".dsh", "agents-ui-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);

