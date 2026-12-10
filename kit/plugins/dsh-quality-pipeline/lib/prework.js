/**
 * Pre-work: what must be decided before the first line of code.
 *
 * product  — users, pages, success metrics, non-goals, constraints
 * plan     — steps with dependencies, risks, blockers
 * ia       — page map with template and content status (generates units)
 * decisions— dated ADR-lite entries
 */
import fs from "node:fs";
import path from "node:path";

export const CONTENT_STATUS = ["ready", "todo", "move", "photo"];

export function normalizeProduct(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const list = (value) => (Array.isArray(value) ? value.map((item) => String(item).slice(0, 200)).filter(Boolean).slice(0, 20) : []);
  return {
    audience: Array.isArray(raw.audience)
      ? raw.audience
          .filter((item) => item && typeof item === "object")
          .map((item) => ({ who: String(item.who ?? "").slice(0, 120), job: String(item.job ?? "").slice(0, 200) }))
          .filter((item) => item.who)
          .slice(0, 8)
      : [],
    pages: list(raw.pages),
    success: Array.isArray(raw.success)
      ? raw.success
          .filter((item) => item && typeof item === "object")
          .map((item) => ({ metric: String(item.metric ?? "").slice(0, 120), target: String(item.target ?? "").slice(0, 80) }))
          .filter((item) => item.metric)
          .slice(0, 8)
      : [],
    nonGoals: list(raw.nonGoals),
    constraints: list(raw.constraints),
    updatedAt: new Date().toISOString(),
  };
}

export function productMissing(product) {
  if (!product) return ["продуктовый бриф не заполнен"];
  const missing = [];
  if ((product.audience ?? []).length < 1) missing.push("пользователи и их задачи (audience)");
  if ((product.pages ?? []).length < 1) missing.push("список страниц (pages)");
  if ((product.success ?? []).length < 1) missing.push("метрика успеха (success)");
  if ((product.constraints ?? []).length < 1) missing.push("ограничения (constraints: закон, бренд, доступы)");
  return missing;
}

export function normalizePlan(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .filter((item) => item && typeof item === "object")
        .map((item, index) => ({
          id: typeof item.id === "string" && /^[a-z0-9-]{1,20}$/u.test(item.id) ? item.id : `s${index + 1}`,
          title: String(item.title ?? "").slice(0, 160),
          unit: String(item.unit ?? "").slice(0, 20),
          dependsOn: Array.isArray(item.dependsOn) ? item.dependsOn.map((dep) => String(dep).slice(0, 20)).slice(0, 10) : [],
          size: ["S", "M", "L"].includes(String(item.size)) ? String(item.size) : "M",
          done: item.done === true,
        }))
        .filter((item) => item.title.length > 0)
        .slice(0, 60)
    : [];
  const risks = Array.isArray(raw.risks)
    ? raw.risks
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          id: String(item.id ?? "").slice(0, 20),
          title: String(item.title ?? "").slice(0, 160),
          likelihood: ["low", "medium", "high"].includes(String(item.likelihood)) ? String(item.likelihood) : "medium",
          impact: ["low", "medium", "high"].includes(String(item.impact)) ? String(item.impact) : "medium",
          mitigation: String(item.mitigation ?? "").slice(0, 300),
        }))
        .filter((item) => item.title.length > 0)
        .slice(0, 20)
    : [];
  const blockers = Array.isArray(raw.blockers)
    ? raw.blockers
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          id: String(item.id ?? "").slice(0, 20),
          title: String(item.title ?? "").slice(0, 160),
          severity: ["P0", "P1", "P2"].includes(String(item.severity)) ? String(item.severity) : "P1",
          owner: String(item.owner ?? "").slice(0, 80),
          open: item.open !== false,
        }))
        .filter((item) => item.title.length > 0)
        .slice(0, 20)
    : [];
  return { steps, risks, blockers, updatedAt: new Date().toISOString() };
}

export function planMissing(plan, units = []) {
  if (!plan) return ["план не заполнен"];
  const missing = [];
  if ((plan.steps ?? []).length === 0) missing.push("шаги плана (steps с dependsOn)");
  else if (!plan.steps.some((step) => step.dependsOn.length > 0)) missing.push("зависимости между шагами (dependsOn)");
  if ((plan.risks ?? []).length < 3) missing.push("риск-регистр (минимум 3 риска с мерой)");
  const openP0 = (plan.blockers ?? []).filter((blocker) => blocker.open && blocker.severity === "P0");
  if (openP0.length > 0) missing.push(`закрыть блокеры P0: ${openP0.map((blocker) => blocker.title).join(", ")}`);
  if (units.length > 0 && plan.steps.length < Math.min(units.length, 3)) missing.push("шаги покрывают меньше трёх единиц работы");
  return missing;
}

export function normalizeInventory(raw = {}) {
  const pages = Array.isArray(raw.pages) ? raw.pages : [];
  return pages
    .filter((page) => page && typeof page === "object")
    .map((page) => ({
      url: String(page.url ?? "").slice(0, 200),
      template: String(page.template ?? "").slice(0, 80),
      sections: Array.isArray(page.sections) ? page.sections.map((item) => String(item).slice(0, 120)).filter(Boolean).slice(0, 30) : [],
      content: CONTENT_STATUS.includes(String(page.content)) ? String(page.content) : "todo",
    }))
    .filter((page) => page.url.length > 0)
    .slice(0, 60);
}

export function iaMarkdown(inventory) {
  const lines = [
    "# Карта сайта и контент",
    "",
    "| Страница | Шаблон | Секции | Контент |",
    "|---|---|---|---|",
    ...inventory.map((page) => `| ${page.url} | ${page.template || "—"} | ${page.sections.join(", ") || "—"} | ${page.content} |`),
    "",
    `Страниц: ${inventory.length} · контент готов ${inventory.filter((page) => page.content === "ready").length} · писать ${inventory.filter((page) => page.content === "todo").length} · перенести ${inventory.filter((page) => page.content === "move").length} · нужно фото ${inventory.filter((page) => page.content === "photo").length}`,
    "",
    "Сгенерировано dsh-quality-pipeline (action=ia). Правьте таблицу и повторяйте: единицы работы создаются из строк.",
    "",
  ];
  return lines.join("\n");
}

export function appendDecision(cwd, text) {
  const entry = String(text ?? "").replace(/\s+/gu, " ").trim();
  if (entry.length < 8) return { ok: false, error: "решение слишком короткое" };
  const file = path.join(cwd, ".dsh", "design", "decisions.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const header = fs.existsSync(file) ? "" : "# Решения (ADR-lite)\n\n| Дата | Решение |\n|---|---|\n";
  const line = `| ${new Date().toISOString().slice(0, 10)} | ${entry} |\n`;
  fs.appendFileSync(file, header + line, "utf8");
  const count = (fs.readFileSync(file, "utf8").match(/^\| \d{4}-/gmu) ?? []).length;
  return { ok: true, file, count, text: `Решение записано (${count}): ${entry}` };
}

/** G0 needs a product brief; G1 needs measured reference cards; G2 needs the plan; G4 needs unit DoD. */
export function preworkGateCheck(mission, gateId) {
  const profile = String(mission?.profile ?? "standard");
  if (profile === "fast") return { ok: true, missing: [] };
  if (gateId === "G0") {
    const missing = productMissing(mission?.design?.product);
    return { ok: missing.length === 0, missing };
  }
  if (gateId === "G1") {
    const refs = mission?.design?.references ?? [];
    const measured = refs.filter((ref) => ref && typeof ref.metrics === "object" && ref.metrics !== null);
    const withTake = measured.filter((ref) => String(ref.take ?? "").trim().length >= 3);
    if (withTake.length < 2) {
      return { ok: false, missing: ["2+ карточки референсов с измерениями И «что берём» (browser_qa action=benchmark, затем action=reference take=…)"] };
    }
    return { ok: true, missing: [] };
  }
  if (gateId === "G2") {
    const missing = planMissing(mission?.plan, mission?.units ?? []);
    return { ok: missing.length === 0, missing };
  }
  return { ok: true, missing: [] };
}

/** Mechanical blockers the kit can see without asking: accesses, content, legal, junk. */
export function scanBlockers(cwd) {
  const found = [];
  const exists = (rel) => fs.existsSync(path.join(cwd, rel));
  const add = (title, severity, hint) => found.push({ title, severity, hint, open: true });
  if (!exists(path.join(".dsh", "hosts.json"))) add("нет профилей хостов (.dsh/hosts.json) — доступы к серверу не заданы", "P1", "remote_ops action=hosts");
  if (!exists(path.join("docs", "ia.md")) && !exists(".dsh")) add("нет карты сайта (docs/ia.md) — состав страниц не зафиксирован", "P1", "quality_gate action=ia pages=[…]");
  const walk = (dir, depth = 0, out = []) => {
    if (depth > 4 || out.length > 400) return out;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const entry of entries) {
      if (["node_modules", ".git", "vendor", "storage", "dist", "build"].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1, out);
      else if (/\.(?:php|html|htm|blade|twig|jsx?|tsx?|vue|md)$/u.test(entry.name)) out.push(full);
    }
    return out;
  };
  const files = walk(cwd);
  const junk = [];
  const todos = [];
  const legal = [];
  for (const file of files) {
    let text = "";
    try {
      text = fs.readFileSync(file, "utf8").slice(0, 20_000);
    } catch {
      continue;
    }
    const rel = path.relative(cwd, file);
    if (/(?:пример\s+отзыв|lorem ipsum|todo|fixme)/iu.test(text)) junk.push(rel);
    if (/TODO|FIXME/u.test(text)) todos.push(rel);
    if (/политик[аи]\s+(?:конфиденциальности|обработки)|privacy\s+policy/iu.test(text)) legal.push(rel);
  }
  if (junk.length > 0) add(`демо-текст или TODO в ${junk.length} файлах (например ${junk[0]})`, "P1", "browser_qa action=content");
  if (todos.length > 5) add(`${todos.length} файлов с TODO/FIXME`, "P2", "разобрать до сборки");
  if (legal.length === 0 && exists("templates") || legal.length === 0 && exists("public")) add("не найдена политика обработки данных / согласие 152-ФЗ", "P1", "legal-ru-web");
  return found;
}
