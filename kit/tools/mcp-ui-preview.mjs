import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-mcp-manager/client.js"), "utf8");
const cssMatch = client.match(/const CSS = `([\s\S]*?)`;\n\n    const PRESETS/u);
if (!cssMatch) throw new Error("CSS block not found");
const css = cssMatch[1];
const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MCP Settings — preview</title>
<style>
body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,-apple-system,sans-serif;padding:32px}
@media(max-width:640px){body{padding:16px}}
${css}
</style>
</head>
<body>
<section class="mcp-root" aria-label="MCP-подключения">
  <div class="mcp-head">
    <div>
      <p class="mcp-eyebrow">MCP · Model Context Protocol</p>
      <h2 class="mcp-title">Подключения</h2>
      <p class="mcp-sub">Внешние системы для агента: GitHub, PostgreSQL, файлы и любые MCP-серверы. Добавьте один раз — инструменты появятся в новом чате.</p>
    </div>
    <div class="mcp-toolbar"><button class="mcp-btn primary" type="button">Добавить сервер</button></div>
  </div>
  <div class="mcp-stats">
    <div class="mcp-stat"><b>2</b><span>серверов</span></div>
    <div class="mcp-stat"><b>1</b><span>подключено</span></div>
    <div class="mcp-stat"><b>14</b><span>инструментов</span></div>
  </div>
  <div class="mcp-grid">
    <article class="mcp-card">
      <div class="mcp-card-top"><div class="mcp-card-id"><span class="mcp-dot on"></span><span class="mcp-name">github</span><span class="mcp-badge">глобально</span></div><span class="mcp-badge">stdio</span></div>
      <div class="mcp-meta"><span>подключён · 12 tools</span><code>npx</code></div>
      <div class="mcp-controls">
        <label class="mcp-switch"><input type="checkbox" checked><i aria-hidden="true"></i>Включён</label>
        <label class="mcp-switch"><input type="checkbox" checked><i aria-hidden="true"></i>Доверен</label>
        <div class="mcp-actions"><button class="mcp-btn ghost" type="button">Проверить</button><button class="mcp-btn ghost" type="button">Tools</button><button class="mcp-btn danger ghost" type="button">Удалить</button></div>
      </div>
      <div class="mcp-tools"><div class="mcp-tool"><code>search_repositories</code><span>Поиск репозиториев GitHub</span></div><div class="mcp-tool"><code>get_pull_request</code><span>Данные pull request</span></div></div>
    </article>
    <article class="mcp-card">
      <div class="mcp-card-top"><div class="mcp-card-id"><span class="mcp-dot err"></span><span class="mcp-name">postgres</span><span class="mcp-badge">глобально</span></div><span class="mcp-badge">stdio</span></div>
      <div class="mcp-meta"><span>ошибка</span><code>npx</code></div>
      <div class="mcp-error">нет секрета postgres.PGPASSWORD — добавьте пароль read-only роли.</div>
      <div class="mcp-controls">
        <label class="mcp-switch"><input type="checkbox" checked><i aria-hidden="true"></i>Включён</label>
        <label class="mcp-switch"><input type="checkbox" checked><i aria-hidden="true"></i>Доверен</label>
        <div class="mcp-actions"><button class="mcp-btn ghost" type="button">Проверить</button><button class="mcp-btn ghost" type="button">Tools</button><button class="mcp-btn danger ghost" type="button">Удалить</button></div>
      </div>
    </article>
  </div>
  <p class="mcp-note">Секреты: C:\\Users\\bulav\\.dsh\\mcp.secrets.json · новые tools появятся в новом чате после подключения.</p>
</section>
</body>
</html>`;
const out = path.join(root, ".dsh", "mcp-ui-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
