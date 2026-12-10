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
<title>MCP Settings modal — preview</title>
<style>
body{margin:0;background:#e9efec;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,-apple-system,sans-serif;padding:28px}
@media(max-width:640px){body{padding:10px}}
${css}
</style>
</head>
<body>
<section class="mcp-root" aria-label="MCP-подключения">
  <div class="mcp-head"><div><p class="mcp-eyebrow">MCP · Model Context Protocol</p><h2 class="mcp-title">Подключения</h2><p class="mcp-sub">Внешние системы для агента.</p></div></div>
</section>
<div class="mcp-root"><div class="mcp-overlay">
  <form class="mcp-modal" role="dialog" aria-modal="true" aria-label="Добавить MCP-сервер">
    <div class="mcp-modal-head">
      <div><h2>Новый MCP-сервер</h2><p>Один раз добавьте подключение — дальше агент сам увидит его инструменты.</p></div>
      <button type="button" class="mcp-btn ghost">Закрыть</button>
    </div>
    <div class="mcp-form">
      <div class="mcp-field"><label for="mcp-id">ID</label><input id="mcp-id" value="github"></div>
      <div class="mcp-field"><label for="mcp-transport">Транспорт</label><select id="mcp-transport"><option>stdio — локальная команда</option><option>HTTP — удалённый сервер</option></select></div>
      <div class="mcp-field wide"><label for="mcp-command">Команда</label><input id="mcp-command" value="npx"></div>
      <div class="mcp-field wide"><label for="mcp-args">Аргументы — по одному в строке</label><textarea id="mcp-args">-y
@modelcontextprotocol/server-github</textarea></div>
      <div class="mcp-field"><label for="mcp-token-env">Переменная токена</label><input id="mcp-token-env" value="GITHUB_TOKEN"></div>
      <div class="mcp-field wide"><label for="mcp-token">GitHub token</label><input id="mcp-token" type="password" placeholder="ghp_… или github_pat_…"></div>
      <label class="mcp-check wide"><input type="checkbox" checked><span>Я доверяю этому серверу. Он сможет выполнять команды и читать данные, к которым у него есть доступ.</span></label>
    </div>
    <p class="mcp-note">Секрет сохраняется в ~/.dsh/mcp.secrets.json с правами 0600 и не попадает в mcp.json или лог.</p>
    <div class="mcp-form-actions"><button type="button" class="mcp-btn">Отмена</button><button type="submit" class="mcp-btn primary">Сохранить и подключить</button></div>
  </form>
</div>
</body>
</html>`;
const out = path.join(root, ".dsh", "mcp-ui-modal.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
