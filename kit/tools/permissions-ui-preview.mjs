import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const client = fs.readFileSync(path.join(root, "plugins/dsh-guardrails/client.js"), "utf8");
const css = client.match(/const CSS = `([\s\S]*?)`;\n\n    const SEVERITY_ORDER/u)[1];
const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Права — preview</title>
  <style>body{margin:0;background:#f6f8f7;color:#17231f;font:14px/1.45 "Segoe UI",system-ui,sans-serif;padding:32px}@media(max-width:640px){body{padding:16px}}${css}</style>
</head>
<body>
  <section class="pr-root" aria-label="Права и ограничения">
    <div class="pr-head"><div><p class="pr-eyebrow">Guardrails · effective permissions</p><h2 class="pr-title">Права</h2><p class="pr-sub">Что разрешено в этом чате и что kit запрещает в любом режиме. Режим переключается штатным picker DSH в композере — здесь только прозрачный срез.</p></div></div>
    <div class="pr-mode">
      <div class="pr-mode-top"><div><h3>Workspace Write</h3><p>Правки внутри рабочей папки; запись вне неё требует подтверждения.</p></div><div class="pr-chips"><span class="pr-chip sandbox">Workspace write</span><span class="pr-chip approval">Approval ask</span></div></div>
      <div class="pr-note"><b>Не второй picker.</b><span>Смена режима — только в DSH. Эта страница не меняет разрешения и не хранит approvals; каждая карточка подтверждения остаётся в чате.</span></div>
    </div>
    <div class="pr-stats"><div class="pr-stat"><b>12</b><span>жёстких правил</span></div><div class="pr-stat"><b>14</b><span>защищённых путей</span></div><div class="pr-stat"><b>4</b><span>пресетов DSH</span></div></div>
    <div class="pr-section"><h3>Пресеты DSH</h3><p class="pr-hint">Доступны в композере. Текущий выделен; kit не дублирует переключатель.</p><div class="pr-presets">
      <div class="pr-preset"><b><span>Read Only</span></b><span>Только чтение; изменения запрещены.</span></div>
      <div class="pr-preset active"><b><span>Workspace Write</span><em>сейчас</em></b><span>Правки в рабочей папке, выход — через approval.</span></div>
      <div class="pr-preset"><b><span>Full access</span></b><span>Без ограничений DSH; kit-запреты сохраняются.</span></div>
    </div></div>
    <div class="pr-section"><h3>Жёсткие правила kit</h3><p class="pr-hint">Действуют даже в Full access. Отключаются только политикой guardrails, не режимом DSH.</p><div class="pr-list">
      <div class="pr-row"><span class="pr-sev deny">deny</span><code>rm-root</code><span>rm -rf / и корневые удаления</span></div>
      <div class="pr-row"><span class="pr-sev deny">deny</span><code>prod-db</code><span>dropdb / truncate на боевой базе</span></div>
      <div class="pr-row"><span class="pr-sev ask">ask</span><code>force-push</code><span>git push --force</span></div>
    </div></div>
    <div class="pr-section"><h3>Защищённые пути</h3><p class="pr-hint">Запись, редактирование и удаление этих путей отклоняются до выполнения.</p><div class="pr-list">
      <div class="pr-path"><b>dsh-credentials</b><code>suffix /.dsh/.credentials.yaml</code></div>
      <div class="pr-path"><b>ssh-keys</b><code>suffix /.ssh/id_</code></div>
    </div></div>
    <div class="pr-foot"><span>Политика: C:\\Users\\bulav\\.dsh\\guardrails.json</span><span>hooks активны</span></div>
  </section>
</body>
</html>`;
const out = path.join(root, ".dsh", "permissions-ui-preview.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, "utf8");
console.log(out);
