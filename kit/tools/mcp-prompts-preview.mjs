import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-mcp-manager/client.js"), "utf8");
const css = client.match(/const CSS = `([\s\S]*?)`;\n\n    const PRESETS/u)[1];
const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MCP Prompts — preview</title>
  <style>
    body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:24px}
    .mcp-root{max-width:920px;margin:0 auto}
    @media(max-width:640px){body{padding:12px}}
    ${css}
  </style>
</head>
<body>
  <section class="mcp-root" aria-label="MCP prompts">
    <div class="mcp-head"><div><p class="mcp-eyebrow">MCP · Model Context Protocol</p><h1 class="mcp-title">Подключения</h1><p class="mcp-sub">Промпты сервера можно посмотреть и выполнить прямо здесь.</p></div></div>
    <div class="mcp-grid">
      <article class="mcp-card">
        <div class="mcp-card-top"><div class="mcp-card-id"><span class="mcp-dot on"></span><span class="mcp-name">github</span><span class="mcp-badge">глобально</span></div><span class="mcp-badge">stdio</span></div>
        <div class="mcp-meta"><span>подключён · 24 tools</span><span class="mcp-badge oauth-on">OAuth ✓</span><code>npx @modelcontextprotocol/server-github</code></div>
        <div class="mcp-controls"><div class="mcp-actions"><button class="mcp-btn ghost">Проверить</button><button class="mcp-btn ghost">OAuth</button><button class="mcp-btn ghost">Prompts</button><button class="mcp-btn ghost">Tools</button></div></div>
      </article>
    </div>
    <div class="mcp-overlay">
      <div class="mcp-modal" role="dialog" aria-modal="true" aria-labelledby="mcp-prompts-title">
        <div class="mcp-modal-head"><div><h2 id="mcp-prompts-title">review</h2><p>Промпт MCP-сервера</p></div><button class="mcp-btn ghost">Закрыть</button></div>
        <div class="mcp-form">
          <div class="mcp-field"><label for="target">target *</label><input id="target" value="src/app.js"></div>
          <div class="mcp-field"><label for="focus">focus</label><input id="focus" placeholder="security, performance"></div>
          <div class="mcp-field wide"><label>Результат</label><pre class="mcp-prompt-output">Проверь изменения в src/app.js.
Фокус: безопасность и обработка ошибок.
Верни только findings с файлом и строкой.</pre></div>
          <div class="mcp-form-actions" style="grid-column:1/-1"><button class="mcp-btn ghost">Назад</button><button class="mcp-btn ghost">Копировать</button><button class="mcp-btn primary">Получить</button></div>
        </div>
      </div>
    </div>
  </section>
</body>
</html>`;
const out = path.join(root, ".dsh", "mcp-prompts-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
