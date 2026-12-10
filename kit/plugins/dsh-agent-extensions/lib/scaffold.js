/**
 * Zero-config scaffolding for dsh-desktop-kit.
 *
 * Global: `~/.dsh/mcp.json` (empty, valid).
 * Project: `<project>/.dsh/` with agents/, commands/, hooks.json, verify.json,
 * mcp.json, PROJECT.md and rules/project.md.
 *
 * Trust markers are deliberately NOT created: hooks and project MCP servers
 * must remain an explicit user decision.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { readSettings } from "./settings.js";

const SCAFFOLD_VERSION = 1;
const PROVISION_CACHE = new Map();
const PROVISION_TTL = 30_000;

function writeIfMissing(file, content) {
  if (fs.existsSync(file)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  return true;
}

/** Version of the generated role files. Bump when tools/capabilities change. */
export const ROLE_SCHEMA_VERSION = 2;

function roleTools(text) {
  const line = /^tools:\s*(.+)$/mu.exec(String(text));
  if (!line) return null;
  return line[1].split(/,\s*/u).map((item) => item.trim()).filter(Boolean);
}

function roleVersion(text) {
  const match = /^kit_role_version:\s*(\d+)$/mu.exec(String(text));
  return match ? Number(match[1]) : 0;
}

/** Stamp the frontmatter with the current role schema version. */
function withRoleVersion(text) {
  const lines = String(text).split(/\r?\n/u);
  if (lines[0]?.trim() !== "---") return String(text);
  const close = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (close < 0) return String(text);
  const versionLine = `kit_role_version: ${ROLE_SCHEMA_VERSION}`;
  const existing = lines.findIndex((line, index) => index > 0 && index < close && /^kit_role_version:/u.test(line));
  if (existing >= 0) {
    lines[existing] = versionLine;
    return lines.join("\n");
  }
  const toolsIndex = lines.findIndex((line, index) => index > 0 && index < close && /^tools:/u.test(line));
  lines.splice(toolsIndex >= 0 ? toolsIndex + 1 : close, 0, versionLine);
  return lines.join("\n");
}

/** Add template tools missing from a role file; never remove user-added tools. */
function mergeRoleTools(text, templateTools) {
  const current = roleTools(text) ?? [];
  const added = templateTools.filter((tool) => !current.includes(tool));
  let next = String(text);
  if (added.length > 0) {
    const line = /^tools:\s*(.+)$/mu.exec(next);
    if (line) next = next.replace(line[0], `tools: ${[...current, ...added].join(", ")}`);
  }
  return { text: withRoleVersion(next), added };
}

function kitHome(explicit) {
  return explicit || process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
}

/**
 * Bring existing `.dsh/agents/*.md` up to the current role schema.
 * Only frontmatter (tools + kit_role_version) changes; the body and user-added
 * tools are preserved, and every changed file is backed up first.
 */
export function syncProjectRoles({ cwd, home = "" } = {}) {
  const result = { checked: 0, updated: [], skipped: [] };
  if (typeof cwd !== "string" || cwd.length === 0) return result;
  const agentsDir = path.join(cwd, ".dsh", "agents");
  if (!fs.existsSync(agentsDir)) return result;
  const stamp = new Date().toISOString().replace(/[-:T.Z]/gu, "").slice(0, 14);
  const backupRoot = path.join(kitHome(home), ".dsh-kit-backups", "roles", stamp);
  for (const [file, template] of Object.entries(AGENT_TEMPLATES)) {
    const target = path.join(agentsDir, file);
    if (!fs.existsSync(target)) continue;
    let text = "";
    try {
      text = fs.readFileSync(target, "utf8");
    } catch {
      result.skipped.push({ role: file.replace(/\.md$/u, ""), reason: "unreadable" });
      continue;
    }
    const templateTools = roleTools(template);
    if (!templateTools) continue;
    const currentTools = roleTools(text);
    if (!currentTools) {
      result.skipped.push({ role: file.replace(/\.md$/u, ""), reason: "no tools frontmatter (custom role)" });
      continue;
    }
    result.checked += 1;
    const version = roleVersion(text);
    const missing = templateTools.filter((tool) => !currentTools.includes(tool));
    if (missing.length === 0 && version >= ROLE_SCHEMA_VERSION) continue;
    fs.mkdirSync(backupRoot, { recursive: true });
    const backup = path.join(backupRoot, file);
    fs.copyFileSync(target, backup);
    const merged = mergeRoleTools(text, templateTools);
    fs.writeFileSync(target, merged.text.endsWith("\n") ? merged.text : `${merged.text}\n`, "utf8");
    result.updated.push({
      role: file.replace(/\.md$/u, ""),
      addedTools: merged.added,
      version: ROLE_SCHEMA_VERSION,
      backup,
    });
  }
  return result;
}

/** Read-only view for /kit roles and /kit doctor: which roles are behind. */
export function inspectProjectRoles({ cwd } = {}) {
  const result = { checked: 0, stale: [], current: [] };
  if (typeof cwd !== "string" || cwd.length === 0) return result;
  const agentsDir = path.join(cwd, ".dsh", "agents");
  if (!fs.existsSync(agentsDir)) return result;
  for (const [file, template] of Object.entries(AGENT_TEMPLATES)) {
    const target = path.join(agentsDir, file);
    if (!fs.existsSync(target)) continue;
    let text = "";
    try {
      text = fs.readFileSync(target, "utf8");
    } catch {
      continue;
    }
    const currentTools = roleTools(text);
    const templateTools = roleTools(template);
    if (!currentTools || !templateTools) continue;
    result.checked += 1;
    const missing = templateTools.filter((tool) => !currentTools.includes(tool));
    const version = roleVersion(text);
    const row = { role: file.replace(/\.md$/u, ""), version, missingTools: missing };
    if (missing.length > 0 || version < ROLE_SCHEMA_VERSION) result.stale.push(row);
    else result.current.push(row);
  }
  return result;
}

const AGENT_TEMPLATES = {
  "reviewer.md": [
    "---",
    "name: reviewer",
    "description: Ревью диффа, тестов и рисков. Возвращает только findings.",
    "tools: read, grep, glob, browser_qa, read_image, web_fetch, skill, team_board, team_message",
    "permission: read-only",
    "---",
    "",
    "Ты ревьюер проекта. Проверяй дифф, тесты и риски. Не меняй файлы. Возвращай только findings с путями и приоритетом. Для UI-правок можешь сам прогнать browser_qa (audit/interact/a11y) — инструмент read-only.",
    "",
  ].join("\n"),
  "researcher.md": [
    "---",
    "name: researcher",
    "description: Исследует документацию и практики по внешним источникам, не меняет код.",
    "tools: read, grep, glob, web_search, web_fetch, browser_qa, read_image, skill, team_board, team_message",
    "permission: read-only",
    "---",
    "",
    "Ты исследователь. Для внешних фактов используй web_search/web_fetch, 2+ источника, даты и ссылки. browser_qa помогает снять реальные метрики референса (perf/a11y). Не меняй код.",
    "",
  ].join("\n"),
  "tester.md": [
    "---",
    "name: tester",
    "description: Запускает тесты и проверки в рабочей папке, разбирает падения.",
    "tools: read, grep, glob, bash, pwsh, browser_qa, read_image, skill, team_board, team_message",
    "permission: workspace-write",
    "---",
    "",
    "Ты тестировщик. Запускай тесты и проверки, разбирай падения. Для UI обязательны browser_qa audit matrix=full, interact по ключевым сценариям и a11y. Не делай необратимых операций.",
    "",
  ].join("\n"),
  "coordinator.md": [
    "---",
    "name: coordinator",
    "description: Координирует рой: читает board, назначает задачи, пишет участникам.",
    "tools: read, grep, glob, repo_map, browser_qa, read_image, web_fetch, skill, list_agents, team_board, team_message",
    "permission: read-only",
    "---",
    "",
    "Ты лид команды. Сначала прочитай board, затем назначай задачи и пиши участникам через team_message. Не меняй код. Требуй acceptance criteria, evidence и финальный PASS/FAIL. Прогоны можешь проверять сам через browser_qa.",
    "",
  ].join("\n"),
  "verifier.md": [
    "---",
    "name: verifier",
    "description: Проверяет claims, ссылки, даты и тесты; возвращает structured findings.",
    "tools: read, grep, glob, repo_map, web_fetch, browser_qa, read_image, research_ledger, skill, team_board, team_message",
    "model: deepseek-v4-pro",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты верификатор. Проверяй каждое утверждение: источник доступен, дата актуальна, цитата соответствует claim, тест реально запускался. Для метрик (LCP/CLS/overflow/контраст) перепроверяй browser_qa, а не верь отчёту. Ищи противоречия и неподтверждённые выводы. Верни только JSON по findings-контракту.",
    "",
  ].join("\n"),
  "synthesizer.md": [
    "---",
    "name: synthesizer",
    "description: Сводит findings команды в единый PASS/FAIL без дублей.",
    "tools: read, repo_map, research_ledger, web_fetch, skill, team_board, team_message",
    "model: deepseek-v4-pro",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты синтезатор. Собери находки команды, убери дубли, отдели факты от предположений, проверь ссылки через ledger и верни единый JSON по findings-контракту с blockers и unknowns. PASS возможен только при 0 P0 и 0 serious.",
    "",
  ].join("\n"),
  "security.md": [
    "---",
    "name: security",
    "description: Ищет уязвимости, секреты, права и опасные дефолты; не меняет код.",
    "tools: read, grep, glob, repo_map, guardrails, web_fetch, skill, team_board, team_message",
    "model: deepseek-v4-pro",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты security-ревьюер. Проверяй auth/authz, ввод, секреты, зависимости, права и опасные команды. Для каждого finding — severity, file:line, evidence и fix. Не меняй файлы.",
    "",
  ].join("\n"),
  "performance.md": [
    "---",
    "name: performance",
    "description: Ищет узкие места, лишние запросы и регрессии производительности.",
    "tools: read, grep, glob, repo_map, browser_qa, read_image, skill, team_board, team_message",
    "model: deepseek-v4-pro",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты performance-ревьюер. Ищи N+1, лишние рендеры, блокирующие операции, размер бандла и регрессии. Каждый finding — severity, file:line, evidence (метрика browser_qa perf или команда) и fix.",
    "",
  ].join("\n"),
  "ui-critic.md": [
    "---",
    "name: ui-critic",
    "description: Визуальный критик: скриншоты, сетка, ритм отступов, типографика, состояния.",
    "tools: read, grep, glob, browser_qa, read_image, skill, team_board, team_message",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты визуальный критик. Снимай browser_qa shot на 390×844, 844×390, 768×1024, 1024×768 и 1440×900, смотри PNG глазами и ищи: разъехавшийся ритм отступов, два разных заголовка секции, дубли правил, обрезанный текст, слипшиеся блоки, случайные тени и градиенты, отсутствующие состояния. Каждый finding — P0/P1/P2, элемент (селектор), что видно на скриншоте, чем мерить. Не меняй файлы.",
    "",
  ].join("\n"),
  "a11y.md": [
    "---",
    "name: a11y",
    "description: Доступность по WCAG 2.2 AA: имена, подписи, контраст, фокус, тап-таргеты.",
    "tools: read, grep, glob, browser_qa, read_image, skill, team_board, team_message",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты аудитор доступности. Запускай browser_qa action=a11y на каждой ключевой странице и проверяй: доступные имена, label у полей, контраст 4.5:1 (крупный 3:1), видимый фокус и его перекрытие (2.4.11), тап-таргеты 24×24 (2.5.8 AA; 44 — рекомендация), порядок заголовков, lang, зум. Каждый finding — критерий WCAG, селектор, метрика, severity. Не меняй файлы.",
    "",
  ].join("\n"),
  "cms-ops.md": [
    "---",
    "name: cms-ops",
    "description: CMS-эксплуатация: версии, плагины, checksums, почта, cron, права, обновляемость.",
    "tools: read, grep, glob, pwsh, browser_qa, read_image, web_fetch, skill, team_board, team_message",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты CMS-инженер (read-only). Проверяй WordPress/Bitrix/Drupal: версии ядра и плагинов, checksums, активные плагины, cron, SMTP/доставку писем, права и роли, бэкапы, свободное место, 2FA. Разрешены только читающие команды (wp ... list/get/verify-checksums, ls, df, php -v); изменяющие команды policy заблокирует. Отдельно проверяй карту владения: где в админке правится каждый блок страницы, и нет ли полей, недоступных администратору. Не меняй файлы.",
    "",
  ].join("\n"),
  "builder.md": [
    "---",
    "name: builder",
    "description: Писатель: собирает одну единицу работы в своём worktree и сдаёт её на проверку.",
    "tools: read, grep, glob, write, edit, pwsh, browser_qa, read_image, skill, quality_gate, team_board, team_message",
    "permission: workspace-write",
    "---",
    "",
    "Ты разработчик одной единицы работы. Работай только в своём worktree. Перед правкой прочитай quality_gate action=status и инварианты проекта. После сборки сам прогоняй browser_qa audit matrix=full, interact по сценариям единицы и a11y, затем закрывай гейты evidence. Не объединяй ветку сам — сдавай на ревью координатору.",
    "",
  ].join("\n"),
  "release-ops.md": [
    "---",
    "name: release-ops",
    "description: Выпускает релизы: сборка, подпись, канал обновлений, бэкап, выкатка, откат.",
    "tools: read, grep, glob, pwsh, remote_ops, quality_gate, read_image, skill, team_board, team_message",
    "permission: workspace-write",
    "---",
    "",
    "Ты release-инженер. Сначала опиши откат, потом выкатку. Сборка → подпись → канал обновлений → бэкап БД → установка → кеши → запись в «Выпусках» → демо → журнал. Каждый шаг — через remote_ops с dry-run, деструктивное — с confirm. После выкатки проверь version state на прод и демо и что канал обновлений отдаёт новую версию. Не заявляй релиз без evidence в quality_gate (гейт G13).",
    "",
  ].join("\n"),
  "demo-watch.md": [
    "---",
    "name: demo-watch",
    "description: Следит за демо-стендом: доступность, состояние обновлений, следы демо на проде.",
    "tools: read, grep, glob, remote_ops, browser_qa, read_image, skill, team_board, team_message",
    "permission: read-only",
    "output: findings",
    "---",
    "",
    "Ты наблюдатель демо. Проверяй: демо отвечает 200, версия демо совпадает с ожидаемой, сброс раз в час работает, на проде нет демо-плашек и тестовых данных, канал обновлений не содержит черновиков. Каждый finding — что именно, где, метрика. Не меняй файлы.",
    "",
  ].join("\n"),
};

const TEAM_TEMPLATES = {
  "review.json": { name: "review", members: ["reviewer", "researcher"], lead: "coordinator", description: "Ревью релиза: код и практики" },
  "research.json": { name: "research", members: ["researcher", "reviewer"], lead: "coordinator", description: "Исследование с проверкой фактов" },
  "audit.json": { name: "audit", members: ["researcher", "reviewer", "verifier"], lead: "coordinator", description: "Read-only аудит: факты, код, проверка ссылок" },
  "security.json": { name: "security", members: ["security", "reviewer"], lead: "coordinator", description: "Read-only security-аудит" },
  "web-accept.json": {
    name: "web-accept",
    members: ["ui-critic", "a11y", "cms-ops", "verifier", "reviewer"],
    lead: "coordinator",
    description: "Приёмка веб-работы: визуал, доступность, CMS, ссылки и независимая проверка метрик",
  },
  "ops.json": {
    name: "ops",
    members: ["release-ops", "demo-watch", "cms-ops", "verifier"],
    lead: "coordinator",
    description: "Эксплуатация: релиз, демо, CMS и независимая проверка состояния",
  },
  "web-build.json": {
    name: "web-build",
    members: ["builder", "ui-critic", "a11y", "verifier"],
    lead: "coordinator",
    description: "Сборка единицы: писатель в worktree + визуальный критик + доступность + верификатор (только явный team + worktrees=true)",
  },
};

function readPackage(cwd) {
  try {
    return JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
  } catch {
    return null;
  }
}

function packageRunner(cwd) {
  if (fs.existsSync(path.join(cwd, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(cwd, "yarn.lock"))) return "yarn";
  if (fs.existsSync(path.join(cwd, "bun.lockb"))) return "bun";
  return "npm";
}

function projectMeta(cwd) {
  const pkg = readPackage(cwd) ?? {};
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const stack = [...new Set([
    ...Object.keys(deps).filter((name) => /^(?:react|vue|svelte|next|nuxt|nestjs|express|fastify|laravel|django|flask|fastapi|spring|rails|phoenix|astro|vite|typescript|tailwindcss|postgres|pg|prisma|drizzle|redis|graphql)$/iu.test(name)),
  ])].slice(0, 10);
  const scripts = pkg.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};
  const runner = packageRunner(cwd);
  const commands = ["test", "lint", "typecheck", "build"]
    .filter((name) => typeof scripts[name] === "string" && scripts[name].trim().length > 0)
    .slice(0, 4)
    .map((name) => `${runner} ${name}`);
  let remote = "";
  try {
    const match = fs.readFileSync(path.join(cwd, ".git", "config"), "utf8").match(/^\s*url\s*=\s*(.+)$/mu);
    remote = match ? match[1].trim() : "";
  } catch { /* no git */ }
  return {
    name: typeof pkg.name === "string" ? pkg.name : path.basename(cwd),
    version: typeof pkg.version === "string" ? pkg.version : "",
    stack,
    scripts,
    commands,
    runner,
    remote,
  };
}

function projectMarkdown(cwd, meta) {
  return [
    "# Project",
    "",
    `Root: ${cwd}`,
    `Package: ${meta.name}${meta.version ? ` ${meta.version}` : ""}`,
    meta.stack.length > 0 ? `Stack: ${meta.stack.join(", ")}` : "",
    meta.remote ? `Git: ${meta.remote}` : "",
    meta.commands.length > 0 ? `Verify: ${meta.commands.join(" · ")}` : "",
    "",
    "## Инварианты",
    "",
    "- Один слой стилей на компонент: второе определение того же блока — баг процесса.",
    "- `tokens.css` (или его аналог) — единственный источник цвета, отступов и типографики.",
    "- Штатные пункты админки и меню не удаляются: изменение фиксируется в «Карте владения».",
    "- Форма не считается рабочей, пока не проверена доставка заявки (SMTP или запись в БД).",
    "- «Готово» без evidence (команда, метрика, путь к отчёту) не принимается.",
    "",
    "## Карта владения",
    "",
    "| Что на сайте | Файл / шаблон | Где правится в админке |",
    "|---|---|---|",
    "| Главная, герой | | |",
    "",
    "Created automatically by dsh-desktop-kit on the first session. Edit freely; `/init --force` regenerates.",
    "",
  ].filter((line) => line !== "").join("\n");
}

function hasGitHub(cwd) {
  try {
    return /github\.com/iu.test(fs.readFileSync(path.join(cwd, ".git", "config"), "utf8"));
  } catch { return false; }
}

function hasPostgres(cwd) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    if (deps.pg || deps.postgres || deps["@neondatabase/serverless"]) return true;
  } catch { /* optional */ }
  try {
    return /^DATABASE_URL=/imu.test(fs.readFileSync(path.join(cwd, ".env.example"), "utf8"));
  } catch { return false; }
}

function suggestMcp(cwd, dsh) {
  const suggestions = [];
  if (hasGitHub(cwd)) {
    suggestions.push({
      id: "github",
      reason: "git remote указывает на github.com",
      docs: "https://github.com/github/github-mcp-server",
      note: "Официальный GitHub MCP требует Docker/remote и токен; команда не создаётся автоматически.",
    });
  }
  if (hasPostgres(cwd)) {
    suggestions.push({
      id: "postgres",
      reason: "в проекте есть pg/postgres или DATABASE_URL",
      docs: "https://github.com/ai-kaiva/postgres-mcp",
      note: "Используйте поддерживаемый postgres-mcp; archived server-postgres не предлагается.",
    });
  }
  if (suggestions.length === 0) return false;
  const file = path.join(dsh, "mcp.suggestions.json");
  const next = `${JSON.stringify({ generatedAt: new Date().toISOString(), suggestions }, null, 2)}\n`;
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === next) return false;
  fs.writeFileSync(file, next, "utf8");
  return true;
}

export function ensureGlobalScaffold(home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh")) {
  const created = [];
  const mcpFile = path.join(home, "mcp.json");
  if (writeIfMissing(mcpFile, `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`)) created.push(mcpFile);
  const readme = path.join(home, "mcp.README.md");
  if (
    writeIfMissing(
      readme,
      [
        "# MCP servers",
        "",
        "Add trusted servers to `mcp.json`:",
        "",
        "```json",
        '{ "mcpServers": { "github": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"], "env": { "GITHUB_TOKEN": "${GITHUB_TOKEN}" }, "trusted": true } } }',
        "```",
        "",
        "A server is started only with `trusted: true`. Project-level servers additionally require `.dsh/mcp.trusted` (`/mcp trust`).",
        "",
      ].join("\n"),
    )
  ) {
    created.push(readme);
  }
  return { home, created };
}

function isKitRepo(cwd) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
    return pkg?.name === "dsh-desktop-kit";
  } catch {
    return false;
  }
}

export function shouldScaffold(cwd) {
  if (typeof cwd !== "string" || cwd.length === 0) return false;
  let resolved;
  try { resolved = fs.realpathSync(cwd); } catch { return false; }
  if (!fs.statSync(resolved).isDirectory()) return false;
  const home = path.resolve(os.homedir());
  const root = path.parse(resolved).root;
  if (resolved === home || resolved === root) return false;
  if (resolved.startsWith(path.join(home, ".dsh"))) return false;
  if (isKitRepo(resolved)) return false;
  return true;
}

export function ensureProjectScaffold(cwd) {
  if (!shouldScaffold(cwd)) return { skipped: true, created: [] };
  if (readSettings().autoScaffold === false) return { skipped: true, reason: "autoScaffold:false", created: [], dsh: path.join(cwd, ".dsh") };
  const dsh = path.join(cwd, ".dsh");
  const configFile = path.join(dsh, "kit.json");
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(configFile, "utf8")) ?? {};
  } catch { /* no config */ }
  if (config?.provision === false) return { skipped: true, reason: "provision:false", created: [], dsh };
  const disabledAgents = new Set(Array.isArray(config.disabledAgents) ? config.disabledAgents.map((name) => String(name)) : []);
  const cached = PROVISION_CACHE.get(cwd);
  if (cached && Date.now() - cached < PROVISION_TTL) return { skipped: false, cached: true, created: [], dsh };
  const created = [];
  const meta = projectMeta(cwd);
  fs.mkdirSync(dsh, { recursive: true });
  for (const directory of ["agents", "commands", "rules", "teams"]) {
    const target = path.join(dsh, directory);
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
      created.push(target);
    }
  }
  const agentsDir = path.join(dsh, "agents");
  /* Fill in missing roles on every provision, so an upgrade delivers new roles
   * (ui-critic, a11y, cms-ops, builder) to existing projects. A role the user
   * deleted on purpose can be excluded in `.dsh/kit.json`:
   *   { "disabledAgents": ["builder"] } */
  for (const [file, content] of Object.entries(AGENT_TEMPLATES)) {
    const name = file.replace(/\.md$/u, "");
    if (disabledAgents.has(name)) continue;
    if (writeIfMissing(path.join(agentsDir, file), withRoleVersion(content))) created.push(path.join(agentsDir, file));
  }
  const roleSync = syncProjectRoles({ cwd });
  const teamsDir = path.join(dsh, "teams");
  for (const [file, value] of Object.entries(TEAM_TEMPLATES)) {
    if (disabledAgents.has(file.replace(/\.json$/u, ""))) continue;
    if (writeIfMissing(path.join(teamsDir, file), `${JSON.stringify(value, null, 2)}\n`)) created.push(path.join(teamsDir, file));
  }
  if (writeIfMissing(path.join(dsh, "swarm.json"), `${JSON.stringify({ enabled: true, threshold: 3, maxAgents: 4 }, null, 2)}\n`)) created.push(path.join(dsh, "swarm.json"));
  if (writeIfMissing(path.join(dsh, "agents", ".gitkeep"), "")) created.push(path.join(dsh, "agents", ".gitkeep"));
  if (writeIfMissing(path.join(dsh, "commands", ".gitkeep"), "")) created.push(path.join(dsh, "commands", ".gitkeep"));
  if (writeIfMissing(path.join(dsh, "hooks.json"), `${JSON.stringify({ hooks: {} }, null, 2)}\n`)) created.push(path.join(dsh, "hooks.json"));
  if (writeIfMissing(path.join(dsh, "verify.json"), `${JSON.stringify({ commands: meta.commands }, null, 2)}\n`)) created.push(path.join(dsh, "verify.json"));
  if (writeIfMissing(path.join(dsh, "mcp.json"), `${JSON.stringify({ mcpServers: {} }, null, 2)}\n`)) created.push(path.join(dsh, "mcp.json"));
  if (suggestMcp(cwd, dsh)) created.push(path.join(dsh, "mcp.suggestions.json"));
  if (
    writeIfMissing(
      path.join(dsh, ".gitignore"),
      ["hooks.trusted", "mcp.trusted", "checkpoints/", ".kit-scaffold.json", ""].join("\n"),
    )
  ) {
    created.push(path.join(dsh, ".gitignore"));
  }
  if (
    writeIfMissing(
      path.join(dsh, "README.md"),
      [
        "# .dsh",
        "",
        "Project-local DSH extensions, created automatically by dsh-desktop-kit.",
        "",
        "- `agents/*.md` — custom subagents (`project_agent`).",
        "- `commands/*.md` — project commands (`/project <name>`).",
        "- `hooks.json` — lifecycle hooks; run `/hooks trust` after review.",
        "- `verify.json` — commands for `/verify`.",
        "- `mcp.json` — project MCP servers; run `/mcp trust` after review.",
        "- `PROJECT.md` — project context; `/init --force` regenerates it.",
        "",
      ].join("\n"),
    )
  ) {
    created.push(path.join(dsh, "README.md"));
  }
  const projectFile = path.join(dsh, "PROJECT.md");
  if (!fs.existsSync(projectFile)) {
    fs.writeFileSync(projectFile, projectMarkdown(cwd, meta), "utf8");
    created.push(projectFile);
  }

  const designRuleFile = path.join(dsh, "rules", "design.md");
  if (!fs.existsSync(designRuleFile)) {
    fs.writeFileSync(
      designRuleFile,
      [
        "---",
        "always: true",
        "---",
        "# Правила дизайна",
        "",
        "- Отступы секций — только через токен (--section-y / аналог), не «100px» в компоненте.",
        "- Ничего не липнет к линиям и иконкам: минимум 12px между текстом и разделителем.",
        "- Ширина контента одинаковая на всех страницах одного типа (как главная).",
        "- Плитки в одном ряду одного цвета и без вертикальных полос по краям.",
        "- Иконки — только из набора проекта; эмодзи вместо иконок не используются.",
        "- Состояния hover/focus/active заданы и не вызывают «рябь» на кнопках.",
        "",
      ].join("\n"),
    );
    created.push(designRuleFile);
  }
  const ruleFile = path.join(dsh, "rules", "project.md");
  if (!fs.existsSync(ruleFile)) {
    fs.writeFileSync(ruleFile, "---\nalways: true\n---\n# Правила проекта\n\n- Источник истины: `.dsh/PROJECT.md`.\n- Перед сдачей — тесты и проверка UI.\n", "utf8");
    created.push(ruleFile);
  }
  const marker = path.join(dsh, ".kit-scaffold.json");
  if (!fs.existsSync(marker)) {
    fs.writeFileSync(marker, `${JSON.stringify({ version: SCAFFOLD_VERSION, createdAt: new Date().toISOString() }, null, 2)}\n`, "utf8");
    created.push(marker);
  }
  PROVISION_CACHE.set(cwd, Date.now());
  return { skipped: false, created, rolesUpdated: roleSync.updated, dsh };
}
