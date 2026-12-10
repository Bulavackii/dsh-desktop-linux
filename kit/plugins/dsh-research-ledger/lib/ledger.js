/**
 * Evidence ledger: every external claim gets a source, date and verification
 * state. It is deliberately local and plain JSON; the model records claims via
 * the `research_ledger` tool, and a validator flags missing/stale/contested
 * evidence before the final answer.
 */
import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";

export const LEDGER_VERSION = 1;
export const MAX_CLAIMS = 300;
export const STALE_DAYS = 365;
export const MAX_TEXT = 2000;
export const FRESHNESS_DAYS = { day: 2, week: 14, month: 60, year: 365, any: 0 };
const STOPWORDS = new Set(["the", "and", "for", "with", "from", "that", "this", "как", "что", "для", "или", "при", "это", "его", "она", "они", "чтобы", "какие", "какой", "чем", "про", "над", "под", "без", "если"]);

export function projectRoot(cwd = process.cwd()) {
  let current = path.resolve(cwd);
  for (let depth = 0; depth < 8; depth += 1) {
    if (fs.existsSync(path.join(current, ".dsh"))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(cwd);
}

export function ledgerPath(root) {
  return path.join(projectRoot(root), ".dsh", "research", "ledger.json");
}

function emptyLedger(root) {
  const now = new Date().toISOString();
  return { schema: LEDGER_VERSION, root: projectRoot(root), createdAt: now, updatedAt: now, claims: [] };
}

export function readLedger(root) {
  const file = ledgerPath(root);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || !Array.isArray(parsed.claims)) return emptyLedger(root);
    return { ...emptyLedger(root), ...parsed, claims: parsed.claims.slice(-MAX_CLAIMS) };
  } catch {
    return emptyLedger(root);
  }
}

export function writeLedger(root, ledger) {
  const file = ledgerPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = { ...ledger, schema: LEDGER_VERSION, root: projectRoot(root), updatedAt: new Date().toISOString() };
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, file);
  return next;
}

export function isPublicHttpUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
  if (host === "0.0.0.0" || host === "::1" || host === "::") return false;
  if (host.includes(":")) {
    if (/^(?:fc|fd|fe8|fe9|fea|feb)/u.test(host)) return false;
    if (host.startsWith("::ffff:") || host.startsWith("::")) return false;
    return true;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host)) {
    const octets = host.split(".").map(Number);
    if (octets[0] === 10 || octets[0] === 127 || (octets[0] === 169 && octets[1] === 254)) return false;
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return false;
    if (octets[0] === 192 && octets[1] === 168) return false;
    if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) return false;
  }
  return true;
}

function text(value, max = MAX_TEXT) {
  return String(value ?? "").trim().replace(/\s+/gu, " ").slice(0, max);
}

function isoDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function makeId(claim, url) {
  return `cl-${crypto.createHash("sha256").update(`${claim}\n${url}`).digest("hex").slice(0, 10)}`;
}

export function normalizeClaim(input) {
  const claim = text(input?.claim);
  const url = text(input?.url, 1000);
  if (claim.length < 8) throw new Error("claim должен быть содержательным (>= 8 символов)");
  if (!isPublicHttpUrl(url)) throw new Error("url должен быть публичным http(s) адресом");
  const confidence = ["low", "medium", "high"].includes(input?.confidence) ? input.confidence : "medium";
  return {
    id: makeId(claim, url),
    claim,
    url,
    sourceDate: isoDate(input?.sourceDate),
    quote: text(input?.quote, 1200),
    topic: text(input?.topic, 120).toLowerCase() || "",
    confidence,
    contested: input?.contested === true,
    tags: Array.isArray(input?.tags) ? [...new Set(input.tags.map((tag) => text(tag, 40)).filter(Boolean))].slice(0, 10) : [],
    verified: null,
    createdAt: new Date().toISOString(),
  };
}

export function addClaim(root, input) {
  const ledger = readLedger(root);
  const claim = normalizeClaim(input);
  const duplicate = ledger.claims.find((item) => item.id === claim.id);
  if (duplicate) return { ledger, claim: duplicate, duplicate: true };
  if (ledger.claims.length >= MAX_CLAIMS) ledger.claims.shift();
  ledger.claims.push(claim);
  return { ledger: writeLedger(root, ledger), claim, duplicate: false };
}

function privateAddress(address) {
  const value = String(address || "").toLowerCase();
  if (value.startsWith("::ffff:")) return true;
  if (value.includes(":")) {
    return value === "::1" || value === "::" || /^(?:fc|fd|fe8|fe9|fea|feb)/u.test(value);
  }
  const octets = value.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet))) return true;
  return octets[0] === 10
    || octets[0] === 127
    || (octets[0] === 169 && octets[1] === 254)
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168)
    || (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127)
    || octets[0] === 0;
}

async function resolvesPublic(current) {
  try {
    const host = new URL(current).hostname.replace(/^\[|\]$/gu, "");
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host) || host.includes(":")) return !privateAddress(host);
    const addresses = await dns.lookup(host, { all: true });
    return addresses.length > 0 && addresses.every((entry) => !privateAddress(entry.address));
  } catch {
    return false;
  }
}

export async function verifyClaim(claim, timeoutMs = 8000) {
  if (!isPublicHttpUrl(claim.url)) {
    return { ok: false, status: 0, finalUrl: "", error: "unsafe or invalid URL", checkedAt: new Date().toISOString() };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let current = claim.url;
    for (let redirects = 0; redirects <= 3; redirects += 1) {
      if (!(await resolvesPublic(current))) {
        return { ok: false, status: 0, finalUrl: current, error: "host resolves to a private address", checkedAt: new Date().toISOString() };
      }
      const response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": "dsh-research-ledger/1.0", accept: "text/html,application/xhtml+xml,application/json;q=0.8,*/*;q=0.5" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        try { await response.body?.cancel(); } catch { /* best effort */ }
        if (!location) return { ok: false, status: response.status, finalUrl: current, error: "redirect without Location", checkedAt: new Date().toISOString() };
        const next = new URL(location, current).toString();
        if (!isPublicHttpUrl(next)) return { ok: false, status: 0, finalUrl: next, error: "unsafe redirect target", checkedAt: new Date().toISOString() };
        current = next;
        continue;
      }
      try { await response.body?.cancel(); } catch { /* body already consumed */ }
      return {
        ok: response.ok,
        status: response.status,
        finalUrl: response.url || current,
        error: response.ok ? "" : `HTTP ${response.status}`,
        checkedAt: new Date().toISOString(),
      };
    }
    return { ok: false, status: 0, finalUrl: current, error: "too many redirects", checkedAt: new Date().toISOString() };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      finalUrl: claim.url,
      error: error instanceof Error ? error.message : String(error),
      checkedAt: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyClaims(root, id = "", options = {}) {
  const ledger = readLedger(root);
  const target = id ? ledger.claims.filter((claim) => claim.id === id || claim.id.startsWith(id)) : ledger.claims;
  const force = options.force === true;
  const ttlHours = Math.max(1, Number(options.ttlHours) || 168);
  let checked = 0;
  let skipped = 0;
  for (const claim of target) {
    const ageHours = claim.verified?.checkedAt ? (Date.now() - Date.parse(claim.verified.checkedAt)) / 3_600_000 : Infinity;
    if (!force && ageHours < ttlHours) {
      skipped += 1;
      continue;
    }
    claim.verified = await verifyClaim(claim);
    checked += 1;
  }
  return { ledger: writeLedger(root, ledger), checked, skipped };
}

export function planPath(root) {
  return path.join(projectRoot(root), ".dsh", "research", "plan.json");
}

export function buildResearchPlan(question, options = {}) {
  const clean = text(question, 1200);
  if (clean.length < 8) throw new Error("question должен быть содержательным (>= 8 символов)");
  const freshness = String(options.freshness ?? "month").toLowerCase();
  if (!Object.hasOwn(FRESHNESS_DAYS, freshness)) throw new Error("freshness: day|week|month|year|any");
  const domains = (Array.isArray(options.domains) ? options.domains : []).map((domain) => text(domain, 120).replace(/^https?:\/\//u, "").replace(/\/.*$/u, "")).filter(Boolean).slice(0, 4);
  const keywords = [...new Set(clean.toLowerCase().split(/[^\p{L}\p{N}+#._-]+/u).filter((word) => word.length >= 3 && !STOPWORDS.has(word)))].slice(0, 12);
  const keywordText = keywords.join(" ") || clean;
  const year = new Date().getUTCFullYear();
  const queries = [...new Set([
    clean,
    `${keywordText} official documentation`,
    `${keywordText} ${year}`,
    `${keywordText} changelog release notes`,
    `site:github.com ${keywordText}`,
    ...domains.map((domain) => `site:${domain} ${keywordText}`),
  ].map((query) => text(query, 240)).filter(Boolean))].slice(0, 8);
  const subquestions = clean.split(/[?;]\s*/u).map((part) => part.trim()).filter((part) => part.length > 3).slice(0, 4);
  const days = FRESHNESS_DAYS[freshness];
  const queryNodes = (subquestions.length > 0 ? subquestions : [clean]).map((question, index) => ({
    id: `q${index + 1}`,
    question,
    status: "pending",
    evidence: "",
    dependsOn: [],
  }));
  const verifyNode = {
    id: "verify",
    question: "Проверить ссылки, даты, цитаты и противоречия",
    status: "pending",
    evidence: "",
    dependsOn: queryNodes.map((node) => node.id),
  };
  const synthesizeNode = {
    id: "synthesize",
    question: "Свести verified claims в PASS/FAIL и unknowns",
    status: "pending",
    evidence: "",
    dependsOn: [verifyNode.id],
  };
  const dagNodes = [...queryNodes, verifyNode, synthesizeNode];
  const dagEdges = dagNodes.flatMap((node) => node.dependsOn.map((from) => ({ from, to: node.id })));
  return {
    schema: 1,
    question: clean,
    keywords,
    subquestions: subquestions.length > 0 ? subquestions : [clean],
    queries,
    domains,
    freshness,
    freshnessDays: days,
    dag: { nodes: dagNodes, edges: dagEdges },
    sourcePriority: [
      "official documentation / specification / changelog",
      "primary source (paper, RFC, law, data)",
      "maintainer GitHub / engineering write-up",
      "community summary (only as opinion)",
    ],
    checklist: [
      "2+ independent sources for each contested claim",
      "publication date + URL for every external fact",
      `freshness: ${freshness} (${days ? `${days} days` : "no automatic expiry"})`,
      "quote what exactly supports the claim",
      "contradictions: mark contested in research_ledger",
      "verify links before the final answer",
    ],
    createdAt: new Date().toISOString(),
  };
}

export function writeResearchPlan(root, plan) {
  const file = planPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(plan, null, 2)}\n`, "utf8");
  return file;
}

export function readResearchPlan(root) {
  try {
    return JSON.parse(fs.readFileSync(planPath(root), "utf8"));
  } catch {
    return null;
  }
}

export function updatePlanProgress(root, nodeId, { status = "done", evidence = "" } = {}) {
  if (!["pending", "in_progress", "done", "blocked"].includes(status)) throw new Error("plan status: pending|in_progress|done|blocked");
  const plan = readResearchPlan(root);
  if (!plan || !plan.dag || !Array.isArray(plan.dag.nodes)) throw new Error("plan не найден; сначала research_ledger action=plan");
  const node = plan.dag.nodes.find((item) => item.id === String(nodeId));
  if (!node) throw new Error(`plan node не найден: ${nodeId}`);
  node.status = status;
  node.evidence = text(evidence, 1200);
  node.updatedAt = new Date().toISOString();
  writeResearchPlan(root, plan);
  const blocked = plan.dag.nodes.filter((item) => item.status !== "done");
  return { plan, node, remaining: blocked.length };
}

export function planText(plan) {
  return [
    `Вопрос: ${plan.question}`,
    `Freshness: ${plan.freshness}${plan.freshnessDays ? ` (${plan.freshnessDays} дней)` : ""}`,
    "Запросы:",
    ...plan.queries.map((query) => `- ${query}`),
    "DAG:",
    ...(plan.dag?.nodes ?? []).map((node) => `- ${node.id} [${node.status}] ${node.question}${node.dependsOn.length ? ` ← ${node.dependsOn.join(", ")}` : ""}`),
    "Источники:",
    ...plan.sourcePriority.map((source) => `- ${source}`),
    "Чек-лист:",
    ...plan.checklist.map((item) => `- ${item}`),
  ].join("\n");
}

export function summarize(ledger, now = Date.now()) {
  const claims = Array.isArray(ledger.claims) ? ledger.claims : [];
  const byTopic = new Map();
  for (const claim of claims) {
    const key = claim.topic || claim.id;
    if (!byTopic.has(key)) byTopic.set(key, new Set());
    byTopic.get(key).add(claim.url);
  }
  const stale = [];
  const noDate = [];
  const unreachable = [];
  const singleSource = [];
  const contested = [];
  for (const claim of claims) {
    const age = claim.sourceDate ? (now - Date.parse(claim.sourceDate)) / 86_400_000 : Infinity;
    if (!claim.sourceDate) noDate.push(claim.id);
    else if (age > STALE_DAYS) stale.push(claim.id);
    if (claim.verified && !claim.verified.ok) unreachable.push(claim.id);
    const key = claim.topic || claim.id;
    if ((byTopic.get(key)?.size ?? 0) < 2) singleSource.push(claim.id);
    if (claim.contested) contested.push(claim.id);
  }
  return {
    total: claims.length,
    verified: claims.filter((claim) => claim.verified?.ok).length,
    unverified: claims.filter((claim) => !claim.verified).length,
    stale,
    noDate,
    unreachable,
    singleSource,
    contested,
    missingQuote: claims.filter((claim) => !claim.quote).map((claim) => claim.id),
    warnings: [
      noDate.length ? `${noDate.length} claim(s) без даты источника` : "",
      stale.length ? `${stale.length} claim(s) старше ${STALE_DAYS} дней` : "",
      unreachable.length ? `${unreachable.length} недоступных источник(ов)` : "",
      singleSource.length ? `${singleSource.length} claim(s) с одним источником` : "",
      contested.length ? `${contested.length} спорных claim(s)` : "",
      claims.some((claim) => !claim.verified) ? "часть claim(s) не проверена" : "",
    ].filter(Boolean),
  };
}

export function ledgerText(ledger, limit = 30) {
  const claims = ledger.claims.slice(-limit).reverse();
  if (claims.length === 0) return "Ledger пуст. Записывайте внешние утверждения через research_ledger action=record.";
  return claims.map((claim) => {
    const status = claim.verified ? (claim.verified.ok ? "✓" : "✗") : "?";
    return `${status} ${claim.id} · ${claim.claim}\n   ${claim.url}${claim.sourceDate ? ` · ${claim.sourceDate}` : ""}${claim.topic ? ` · ${claim.topic}` : ""}${claim.contested ? " · CONTESTED" : ""}`;
  }).join("\n");
}
