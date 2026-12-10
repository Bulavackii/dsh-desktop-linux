/**
 * dsh-skill-autopilot — skills that apply themselves.
 *
 * The problem: a skill catalog only lists names and descriptions. The model
 * still has to remember to call `skill`, and when it does it usually loads the
 * entire body. Both cost tokens and both get skipped under pressure.
 *
 * This host plugin reads the current user message on every prompt assembly and
 * injects a tiny `<skill-autopilot>` context block naming the exact skills that
 * match the request, with their token prices, plus the rule "load the core
 * only". No match — no block at all, so an unrelated chat pays zero tokens.
 *
 * The matched skill names are filtered against the skills that actually exist
 * in the DSH home, so a stale rule can never send the model after a missing
 * skill.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const inject = ["systemPrompt"];

const STATE_FILE = "dsh-autopilot.json";
const MAX_HINT_TOKENS = 300;
const SKILL_CACHE_MS = 60_000;
const AUTO_LOAD_MAX_BYTES = 4200;
const AUTO_LOAD_MAX_SKILLS = 2;
const PROJECT_RULES_MAX_BYTES = 2500;
function readKitSettings() {
  try {
    const home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
    return JSON.parse(fs.readFileSync(path.join(home, "kit.settings.json"), "utf8"));
  } catch {
    return {};
  }
}

function qualityContractText() {
  const researchFirst = readKitSettings().researchFirst !== false;
  const clauses = [
    researchFirst
      ? "0) Референс сначала: перед задачей собери 2+ реально существующих примера и практики (аналогичные сайты и платформы, галереи, официальные доки) — с датой и ссылкой; для рекомендаций дай 2–3 варианта и объясни выбор."
      : "0) Внешние факты — только web_search/web_fetch: 2+ независимых источника со ссылкой и датой.",
    "1) UI всегда премиального уровня: сетка 4/8, дизайн-токены, типографическая шкала, все состояния (default, hover, focus-visible, active, disabled, loading, empty, error, success), подсказки рядом с полями.",
    "2) Адаптив всегда: десктоп, планшет (портрет и ландшафт), телефон (портрет и ландшафт). «Только 1440» — брак.",
    "3) OVERFLOW проверяй отдельно на КАЖДОЙ ширине и ориентации: browser_qa action=audit matrix=full, назови элементы-виновники, почини, прогони заново. Отдельный прогон обязателен, даже если «выглядит нормально».",
    "4) Типографика и подсказки по делу: helper text, единицы, примеры; пустые и ошибочные состояния — полноценные экраны, а не заглушки.",
    "5) Качество премиальное: контраст 4.5:1, видимый focus, тап-таргеты ≥44px, движение 150–250 мс с prefers-reduced-motion, у кнопок и ссылок понятные имена.",
    "6) Тестируй всё: программные тесты + браузер; правь и тестируй снова, пока не чисто. «Готово» без прогонов не существует.",
    "7) Инструменты по делу: один нужный навык (UI — wow-design/ui-craft, проверка — visual-qa, референсы — web-research), код — repo_map/checkpoint; если проверить нельзя — скажи честно.",
  ];
  return [
    "<quality-contract>",
    "Правила действуют в каждом проекте и каждом пресете.",
    ...clauses,
    "</quality-contract>",
  ].join("\n");
}
let skillMetaCache = { at: 0, map: new Map() };

/* ------------------------------------------------------------------ */
/* intent rules                                                        */
/* ------------------------------------------------------------------ */

/**
 * `any` — at least one substring matches. `all` — every group matches at least
 * one substring (used only where it removes obvious false positives).
 * Substrings are compared against lowercased message text.
 */
const RULES = [
  {
    id: "ui",
    label: "UI/дизайн",
    any: ["вёрстк", "верстк", "дизайн", "интерфейс", " ui ", "ux", "лендинг", "страниц", "компонент", "адаптив", "css", "tailwind", "макет", "красив", "темн", "светл", "кнопк", "форм"],
    skills: ["wow-design", "design-system"],
    follow: { any: ["критик", "аудит", "оцен", "улучш", "передела", "скриншот", "отступ", "мобил", "планшет", "overflow", "горизонт"], skills: ["design-critique", "ui-batch"] },
  },
  {
    id: "quality",
    label: "Качество UI",
    any: ["отступ", "адаптив", "горизонт", "overflow", "скриншот", "мобил", "планшет", "поехал", "съехал", "вёрстк", "верстк"],
    skills: ["web-quality", "design-system", "ui-batch"],
  },
  {
    id: "markup",
    label: "Разметка и доступность",
    any: ["разметк", "html", "валид", "alt", "aria", "a11y", "доступн", "семант", "label", "заголовк"],
    skills: ["design-system", "ui-batch"],
  },
  {
    id: "subagents",
    label: "Субагенты",
    any: ["субагент", "subagent", "команда агентов", "параллельн", "ревьюер", "независимый аудит"],
    skills: ["subagent-playbook"],
  },
  {
    id: "orchestrate",
    label: "Оркестрация",
    any: ["весь проект", "все плагины", "комплексн", "рефакторинг", "архитектур", "оркестр", "workflow", "несколько задач", "параллельн", "релиз всего", "сложн"],
    skills: ["subagent-playbook", "requirements-and-planning", "delivery-gate"],
  },
  {
    id: "seo",
    label: "SEO",
    any: ["seo", "поисков", "мета-тег", "метатег", "title", "description", "schema", "json-ld", "разметк", "индексац", "sitemap", "robots", "яндекс", "google"],
    skills: ["seo"],
    follow: { any: ["страниц", "лендинг", "вёрстк", "верстк", "интерфейс"], skills: ["wow-design"] },
  },
  {
    id: "content",
    label: "Текст/контент",
    any: ["стать", "пост", "контент", "пресс-релиз", "новост", "заголов", "редакт", "текст для", "написать текст", "объявлен"],
    skills: ["content-writing"],
  },
  {
    id: "image",
    label: "Картинки/визуал",
    any: ["картинк", "изображен", "иллюстрац", "обложк", "баннер", "превью", "соцкарточ", "og-", "нарису", "сгенерир", "генерац", "comfyui", "comfy", "flux", "sdxl", "постер", "афиш", "визуал", "фото"],
    skills: ["visual-studio"],
    follow: { any: ["текст", "заголов", "цифр", "схем", "инфографик"], skills: ["design-system"] },
  },
  {
    id: "research",
    label: "Актуальные факты",
    any: ["актуал", "новост", "цена", "курс", "верси", "закон", "документац", "сравни", "найди в интернете", "последн", "сегодня", "2026", "рынок", "лучшие практики", "best practice"],
    skills: ["web-research", "research-first"],
  },
  {
    id: "plan",
    label: "Планирование",
    any: ["план", "тз", "требован", "декомпоз", "оцен", "архитектур", "вариант", "исследован", "предложи", "концепц"],
    skills: ["requirements-and-planning", "dev-workflow"],
    follow: { any: ["субагент", "параллельн", "ревьюер"], skills: ["subagent-playbook"] },
  },
  {
    id: "debug",
    label: "Отладка",
    any: ["ошибк", "баг", "не работает", "падает", "сломал", "стектрейс", "exception", "traceback", "debug", "почему не"],
    skills: ["debugging-playbook"],
    follow: { any: ["тест", "проверь"], skills: ["testing-strategy"] },
  },
  {
    id: "db",
    label: "База данных",
    any: ["база данных", "postgres", " postgresql", " sql", "миграц", "таблиц", "схем", "бэкап", "pg_dump", "truncate", "данные"],
    skills: ["database-safety"],
    follow: { any: ["обновлен", "апгрейд", "upgrade"], skills: ["pg-upgrade-verify"] },
  },
  {
    id: "security",
    label: "Безопасность",
    any: ["безопасн", "авториз", "аутентиф", "csrf", "xss", "инъекц", "права доступа", "роли", "секрет", "уязвим"],
    skills: ["security-review"],
  },
  {
    id: "test",
    label: "Тесты",
    any: ["тест", "phpunit", "playwright", "e2e", "покрыт", "регресс", "baseline", "фикстур"],
    skills: ["testing-strategy"],
  },
  {
    id: "release",
    label: "Релиз",
    any: ["релиз", "деплой", "выкат", "publish", "npm pack", "сборк", "артефакт", "откат"],
    skills: ["release-and-deploy", "git-and-ci"],
  },
  {
    id: "git",
    label: "Git/CI",
    any: ["git", "ветк", "коммит", "merge", "rebase", "pull request", " pr ", "ci ", "conflict"],
    skills: ["git-and-ci"],
  },
  {
    id: "memory",
    label: "Память проекта",
    any: ["памят", "досье", "запомни", "project_memory", "журнал", "контекст проекта"],
    skills: ["project-memory-maintenance", "project-deep-dive"],
  },
  {
    id: "review",
    label: "Ревью",
    any: ["ревью", "code review", "review", "аудит код", "проверь код", "чек-лист"],
    skills: ["code-review-checklist"],
  },
  {
    id: "service-desk",
    label: "Service Desk",
    any: ["service desk", "заявк", "гкб", "servicedesk"],
    skills: ["service-desk-conventions"],
    follow: { any: ["бд", "миграц", "postgres"], skills: ["service-desk-db-safety"] },
  },
  {
    id: "tokens",
    label: "Экономия контекста",
    any: ["токен", "контекст", "расход", "сжат", "compact", "compact", "лимит контекста"],
    skills: ["context-economy"],
  },
  {
    id: "skills",
    label: "Навыки",
    any: ["навык", "скилл", "skill", "skills", "каталог навыков"],
    skills: ["skills-router", "context-economy"],
  },
];

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function dshHome() {
  return process.env.DSH_HOME ?? path.join(os.homedir(), ".dsh");
}

function readState() {
  const file = path.join(dshHome(), STATE_FILE);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      mode: parsed?.mode === "off" ? "off" : "on",
      maxSkills: Number.isFinite(parsed?.maxSkills) ? Math.max(1, Math.min(5, Math.trunc(parsed.maxSkills))) : 3,
    };
  } catch {
    return { mode: process.env.DSH_AUTOPILOT === "off" ? "off" : "on", maxSkills: 3 };
  }
}

function writeState(patch) {
  const next = { ...readState(), ...patch };
  next.maxSkills = Math.max(1, Math.min(5, Math.trunc(next.maxSkills)));
  const file = path.join(dshHome(), STATE_FILE);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  } catch {
    /* best effort */
  }
  return next;
}

function approxTokens(bytes) {
  return Math.max(40, Math.round(bytes / 3.2));
}

function formatTokens(tokens) {
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(1).replace(".0", "")}k`;
  return String(tokens);
}

/** Map of skill name -> approx SKILL.md tokens, cached for a minute. */
let skillCache = { at: 0, map: new Map() };
function loadSkillCosts() {
  const now = Date.now();
  if (now - skillCache.at < SKILL_CACHE_MS) return skillCache.map;
  const map = new Map();
  const directory = path.join(dshHome(), "skills");
  let entries = [];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    entries = [];
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = path.join(directory, entry.name, "SKILL.md");
    try {
      const stat = fs.statSync(file);
      map.set(entry.name, approxTokens(stat.size));
    } catch {
      /* not a skill folder */
    }
  }
  skillCache = { at: now, map };
  return map;
}

/**
 * Read SKILL.md metadata + body lazily. `autoLoad: true` in frontmatter lets the
 * autopilot inject the core instructions instead of only naming the skill.
 */
function loadSkillMeta(name) {
  const now = Date.now();
  if (now - skillMetaCache.at > SKILL_CACHE_MS) skillMetaCache = { at: now, map: new Map() };
  if (skillMetaCache.map.has(name)) return skillMetaCache.map.get(name);
  const file = path.join(dshHome(), "skills", name, "SKILL.md");
  let meta = null;
  try {
    const text = fs.readFileSync(file, "utf8");
    const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u);
    const front = match ? match[1] : "";
    const autoLoad = /^autoLoad:\s*true\s*$/mu.test(front);
    const body = (match ? text.slice(match[0].length) : text).trim();
    meta = { autoLoad, body, bytes: Buffer.byteLength(body, "utf8") };
  } catch {
    meta = null;
  }
  skillMetaCache.map.set(name, meta);
  return meta;
}

function loadAutoSkills(names) {
  const blocks = [];
  let used = 0;
  for (const name of names) {
    if (blocks.length >= AUTO_LOAD_MAX_SKILLS) break;
    if (used >= AUTO_LOAD_MAX_BYTES) break;
    const meta = loadSkillMeta(name);
    if (!meta || !meta.autoLoad || meta.body.length === 0) continue;
    const remaining = AUTO_LOAD_MAX_BYTES - used;
    let body = meta.body;
    if (Buffer.byteLength(body, "utf8") > remaining) {
      body = body.slice(0, Math.max(0, remaining - 200)).trimEnd() + "\n…";
    }
    if (body.length === 0) continue;
    blocks.push(`<auto-skill name="${name}">\n${body}\n</auto-skill>`);
    used += Buffer.byteLength(body, "utf8");
  }
  return blocks;
}

/**
 * Project rules: <cwd>/.dsh/rules/*.md.
 * Rules without `paths` or with `always: true` apply to every prompt.
 * Rules with `paths:` load only when the user message mentions a matching
 * file path; globs support `**`, `*`, `?` and basename matches.
 */
function extractRulePaths(text) {
  const source = String(text ?? "").replace(/\\/gu, "/");
  const matches = new Set();
  for (const match of source.matchAll(/(?:\.{0,2}\/)?(?:[\w@.-]+\/)+[\w@.-]+\.[A-Za-z0-9]{1,8}/gu)) matches.add(match[0].replace(/^\.\//u, ""));
  for (const match of source.matchAll(/\b[\w@.-]+\.(?:tsx?|jsx?|mjs|cjs|css|scss|html|json|md|py|go|rs|php|vue|svelte|yml|yaml)\b/gu)) matches.add(match[0]);
  return [...matches];
}

function globToRegExp(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/gu, "\\$&")
    .replace(/\*\*/gu, "\u0000")
    .replace(/\*/gu, "[^/]*")
    .replace(/\?/gu, "[^/]")
    .replace(/\u0000/gu, ".*");
  return new RegExp(`^${escaped}$`, "u");
}

function ruleMatches(rulePaths, candidates) {
  if (rulePaths.length === 0) return true;
  for (const rulePath of rulePaths) {
    const normalized = rulePath.replace(/\\/gu, "/").replace(/^\.\//u, "");
    const regex = globToRegExp(normalized);
    if (rulePath.includes("/")) {
      if (candidates.some((candidate) => regex.test(candidate))) return true;
    } else if (candidates.some((candidate) => regex.test(candidate) || regex.test(candidate.split("/").pop() ?? ""))) {
      return true;
    }
  }
  return false;
}

function loadProjectRules(session, messageText = "") {
  const cwd = typeof session?.header?.cwd === "string" ? session.header.cwd : "";
  if (cwd.length === 0) return "";
  const directory = path.join(cwd, ".dsh", "rules");
  let entries = [];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".md"));
  } catch {
    return "";
  }
  const candidates = extractRulePaths(messageText);
  const blocks = [];
  let used = 0;
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    try {
      const text = fs.readFileSync(path.join(directory, entry.name), "utf8");
      const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u);
      const metadata = front ? front[1] : "";
      const always = /^always:\s*true\s*$/mu.test(metadata);
      const pathsLine = metadata.match(/^paths:\s*(.+)$/mu);
      const rulePaths = pathsLine
        ? pathsLine[1].replace(/^\[|\]$/gu, "").split(",").map((item) => item.trim().replace(/^"|"$/gu, "")).filter(Boolean)
        : [];
      if (!always && rulePaths.length > 0 && !ruleMatches(rulePaths, candidates)) continue;
      const body = (front ? text.slice(front[0].length) : text).trim();
      if (body.length === 0) continue;
      const remaining = PROJECT_RULES_MAX_BYTES - used;
      if (remaining <= 0) break;
      const clipped = body.length > remaining ? `${body.slice(0, Math.max(0, remaining - 120)).trimEnd()}\n…` : body;
      blocks.push(`### ${entry.name}\n${clipped}`);
      used += Buffer.byteLength(clipped, "utf8");
    } catch {
      /* unreadable rule */
    }
  }
  if (blocks.length === 0) return "";
  return `<project-rules>\n${blocks.join("\n\n")}\n</project-rules>`;
}

/** The latest durable user message of a session, read from the surface tail. */
const lastMessageCache = new Map();
function latestUserMessage(session) {
  if (!session) return null;
  const id = String(session.id);
  const cached = lastMessageCache.get(id);
  let lastSeq = 0;
  try {
    lastSeq = Number(session.seq) || Number(session.logRevision) || 0;
  } catch {
    lastSeq = 0;
  }
  if (lastSeq > 0 && cached && cached.seq === lastSeq) return cached.value;
  let value = null;
  try {
    const nodes = session.surface?.nodes ?? [];
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      const event = session.eventAt(nodes[index]);
      if (!event || event.type !== "user/message") continue;
      /* DSH 0.2.1 keeps the Message under data.message; 0.2.2 stores it as data. */
      const text = messageText(event.data?.message ?? event.data);
      if (text.length > 0) {
        value = { seq: Number(event.seq), text };
        break;
      }
    }
  } catch {
    value = null;
  }
  if (!value) {
    try {
      const events = session.snapshotEvents?.() ?? [];
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index];
        if (!event || event.type !== "user/message") continue;
        const text = messageText(event.data?.message ?? event.data);
        if (text.length > 0) {
          value = { seq: Number(event.seq), text };
          break;
        }
      }
    } catch {
      value = null;
    }
  }
  if (lastSeq > 0) lastMessageCache.set(id, { seq: lastSeq, value });
  return value;
}

function messageText(message) {
  if (!message) return "";
  const content = message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const block of content) {
    if (block && block.type === "text" && typeof block.text === "string") parts.push(block.text);
  }
  return parts.join("\n").trim();
}

function matches(text, needles) {
  return needles.some((needle) => text.includes(needle));
}

/* ------------------------------------------------------------------ */
/* phase-aware routing (2.24)                                          */
/* ------------------------------------------------------------------ */

/** Skills that belong to a mission phase, best first. Missing ones are skipped. */
export const PHASE_SKILLS = Object.freeze({
  research: ["web-research", "research-first", "skills-router"],
  plan: ["requirements-and-planning", "dev-workflow", "requirements"],
  system: ["design-system", "design-system", "design-system"],
  build: ["web-build", "wow-design", "design-system"],
  verify: ["a11y-audit", "ui-batch", "web-quality", "testing-strategy", "delivery-gate"],
  fix: ["debugging-playbook", "testing-strategy"],
  handoff: ["delivery-gate", "code-review-checklist", "release-and-deploy"],
});

/** A single skill may be huge; the budget must not hide the most relevant one. */
export const SKILL_TOKEN_BUDGET = 6_000;

const STACK_FILES = [
  ["wp-config.php", "wordpress"],
  ["composer.json", "php"],
  ["artisan", "laravel"],
  ["package.json", "node"],
  ["manage.py", "django"],
  ["Cargo.toml", "rust"],
  ["go.mod", "go"],
];

const STACK_SKILLS = {
  wordpress: ["cms-ops"],
  laravel: ["cms-ops"],
  django: ["cms-ops"],
  php: ["cms-ops"],
};

export function detectStack(cwd) {
  if (typeof cwd !== "string" || cwd.length === 0) return [];
  const found = [];
  for (const [file, stack] of STACK_FILES) {
    try {
      if (fs.existsSync(path.join(cwd, file))) found.push(stack);
    } catch {
      /* ignore an unreadable project */
    }
  }
  return found;
}

export function readMissionFor(cwd) {
  if (typeof cwd !== "string" || cwd.length === 0) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(cwd, ".dsh", "quality", "mission.json"), "utf8"));
    return parsed && typeof parsed === "object" && typeof parsed.phase === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/** Keep the order, drop duplicates, then respect maxSkills and the token budget. */
function pickByBudget(names, available, maxSkills, budget = SKILL_TOKEN_BUDGET) {
  const picked = [];
  const seen = new Set();
  let used = 0;
  for (const name of names) {
    if (seen.has(name) || !available.has(name)) continue;
    seen.add(name);
    const tokens = available.get(name) || 0;
    if (picked.length > 0 && used + tokens > budget) continue;
    picked.push({ name, tokens });
    used += tokens;
    if (picked.length >= Math.max(1, maxSkills)) break;
  }
  return picked;
}

/* QWERTY -> ЙЦУКЕН: a message typed in the wrong layout still makes sense. */
const LAYOUT_MAP = {
  q: "й", w: "ц", e: "у", r: "к", t: "е", y: "н", u: "г", i: "ш", o: "щ", p: "з", "[": "х", "]": "ъ",
  a: "ф", s: "ы", d: "в", f: "а", g: "п", h: "р", j: "о", k: "л", l: "д", ";": "ж", "'": "э",
  z: "я", x: "ч", c: "с", v: "м", b: "и", n: "т", m: "ь", ",": "б", ".": "ю", "/": ".",
};

/**
 * If the text has no Cyrillic at all but QWERTY->ЙЦУКЕН gives plausible Russian
 * words, return that transliteration — otherwise null. Conservative on purpose:
 * English text must not be "translated" by accident.
 */
export function layoutHint(rawText) {
  const raw = String(rawText ?? "").trim();
  if (raw.length < 8 || /[а-яё]/iu.test(raw)) return null;
  if (!/^[\x20-\x7e]+$/u.test(raw)) return null;
  const mapped = [...raw.toLowerCase()].map((char) => LAYOUT_MAP[char] ?? char).join("");
  const words = mapped.split(/[^а-яё]+/u).filter((word) => word.length >= 3);
  const vowels = (mapped.match(/[аеёиоуыэюя]/gu) ?? []).length;
  const letters = (mapped.match(/[а-яё]/gu) ?? []).length;
  if (words.length < 2 || letters === 0) return null;
  if (vowels / letters < 0.35) return null;
  return mapped;
}

/** Keyword routing — the fallback when there is no mission. Pure, exported. */
export function keywordRoute(rawText, available = loadSkillCosts(), maxSkills = 3) {
  const text = ` ${String(rawText ?? "").toLowerCase()} `;
  if (text.trim().length === 0) return { intents: [], skills: [] };
  const hits = [];
  for (const rule of RULES) {
    if (!matches(text, rule.any)) continue;
    const names = [...rule.skills];
    if (rule.follow && matches(text, rule.follow.any)) names.push(...rule.follow.skills);
    hits.push({ id: rule.id, label: rule.label, names });
  }
  if (hits.length === 0) return { intents: [], skills: [] };
  const ordered = [];
  const allNames = [];
  const seen = new Set();
  for (const hit of hits) {
    for (const name of hit.names) {
      if (seen.has(name) || !available.has(name)) continue;
      seen.add(name);
      allNames.push(name);
      ordered.push({ name, tokens: available.get(name) });
    }
  }
  const skills = ordered.sort((left, right) => (right.tokens || 0) - (left.tokens || 0)).slice(0, maxSkills);
  return { intents: hits.map((hit) => hit.label), skills, allSkills: allNames };
}

/**
 * Pick rules and skills for a message.
 *
 * With a mission the route is phase-driven and stable: the skills of the
 * current phase come first, keywords only extend the list. Without a mission
 * the keyword router is used, so a project that never started a mission keeps
 * the 2.23 behaviour.
 */
export function routeMessage(rawText, available = loadSkillCosts(), maxSkills = 3, context = {}) {
  const keyword = keywordRoute(rawText, available, maxSkills);
  const mission = context?.mission ?? null;
  if (!mission) return keyword;
  const phaseSkills = (PHASE_SKILLS[mission.phase] ?? []).filter((name) => available.has(name));
  const stack = Array.isArray(context.stack) ? context.stack : [];
  const stackSkills = stack.flatMap((item) => STACK_SKILLS[item] ?? []).filter((name) => available.has(name));
  /* The phase head stays first; stack-specific skills outrank the rest of the
   * phase list because they change how the phase is executed (CMS vs static). */
  const merged = [...new Set([phaseSkills[0], ...stackSkills, ...phaseSkills.slice(1), ...keyword.skills.map((skill) => skill.name)].filter(Boolean))];
  const skills = pickByBudget(merged, available, Math.max(2, maxSkills + 1));
  return {
    intents: [`phase:${mission.phase}`, ...keyword.intents],
    skills,
    allSkills: merged,
    phase: mission.phase,
    stack,
  };
}

function renderHint(route) {
  if (route.skills.length === 0) return "";
  const skillList = route.skills.map((skill) => `${skill.name} ≈${formatTokens(skill.tokens)} токенов`).join(", ");
  const total = route.skills.reduce((sum, skill) => sum + (skill.tokens || 0), 0);
  const lines = [
    "<skill-autopilot>",
    route.phase ? `Фаза миссии: ${route.phase}. Запрос похож на: ${route.intents.join(" + ")}.` : `Запрос похож на: ${route.intents.join(" + ")}.`,
    `Загрузи через tool skill только эти ядра: ${skillList} (≈${formatTokens(total)} суммарно).`,
    "Это ядра навыков: references внутри них грузи только при реальной необходимости.",
    "Другие навыки и их references сейчас не нужны — не загружай их «на всякий случай».",
  ];
  const heavy = route.skills.filter((skill) => (skill.tokens || 0) > SKILL_TOKEN_BUDGET);
  if (heavy.length > 0) lines.push(`Крупные ядра (${heavy.map((skill) => skill.name).join(", ")}): читай выборочно по разделам, не целиком.`);
  lines.push("</skill-autopilot>");
  return lines.join("\n");
}

/** Bounded decision log: explains why a skill set was chosen. */
export function appendRouteLog(cwd, entry) {
  if (typeof cwd !== "string" || cwd.length === 0) return;
  try {
    const dir = path.join(cwd, ".dsh", "quality");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "route.jsonl");
    fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, "utf8");
    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    if (lines.length > 500) fs.writeFileSync(file, `${lines.slice(-500).join("\n")}\n`, "utf8");
  } catch {
    /* logging must never break routing */
  }
}

/* ------------------------------------------------------------------ */
/* plugin                                                              */
/* ------------------------------------------------------------------ */

export function apply(ctx) {
  const logger = ctx.logger;
  const lastMatches = new Map();
  let lastHintAt = 0;

  const connection = ctx.get("connection");
  const routeBase = "/api/dsh-skill-autopilot";
  const namespace = "dsh-skill-autopilot";
  const sessions = () => ctx.get("sessions");

  function reply(rpcId, value) {
    return Response.json({ type: "server-response", rpcId, result: { ok: true, value } });
  }
  function fail(rpcId, code, message) {
    return Response.json({ type: "server-response", rpcId, result: { ok: false, error: { code, message } } });
  }

  if (connection?.fetch?.register) {
    const stateRoute = {
      path: `${routeBase}/state`,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        let rpcId = "invalid";
        try {
          const body = await request.json();
          rpcId = typeof body?.rpcId === "string" ? body.rpcId : rpcId;
          if (body?.method !== `${namespace}/state`) return fail(rpcId, "autopilot/bad-request", "method mismatch");
          const state = readState();
          const costs = loadSkillCosts();
          const skills = [...costs.entries()].map(([name, tokens]) => ({ name, tokens })).sort((a, b) => b.tokens - a.tokens);
          const matches = [...lastMatches.values()].sort((a, b) => b.at - a.at).slice(0, 5);
          return reply(rpcId, {
            ...state,
            rules: RULES.length,
            library: {
              count: skills.length,
              totalTokens: skills.reduce((sum, skill) => sum + skill.tokens, 0),
            },
            skills,
            lastMatch: matches[0] ?? null,
            matches,
          });
        } catch (error) {
          return fail(rpcId, "autopilot/internal", String(error));
        }
      },
    };
    const setRoute = {
      path: `${routeBase}/set`,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        let rpcId = "invalid";
        try {
          const body = await request.json();
          rpcId = typeof body?.rpcId === "string" ? body.rpcId : rpcId;
          if (body?.method !== `${namespace}/set`) return fail(rpcId, "autopilot/bad-request", "method mismatch");
          const payload = body?.payload ?? {};
          const patch = {};
          if (payload.mode === "on" || payload.mode === "off") patch.mode = payload.mode;
          if (Number.isFinite(payload.maxSkills)) patch.maxSkills = payload.maxSkills;
          const next = writeState(patch);
          return reply(rpcId, next);
        } catch (error) {
          return fail(rpcId, "autopilot/internal", String(error));
        }
      },
    };
    const testRoute = {
      path: `${routeBase}/route`,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        let rpcId = "invalid";
        try {
          const body = await request.json();
          rpcId = typeof body?.rpcId === "string" ? body.rpcId : rpcId;
          if (body?.method !== `${namespace}/route`) return fail(rpcId, "autopilot/bad-request", "method mismatch");
          const payload = body?.payload ?? {};
          const route = routeMessage(String(payload.text ?? ""), loadSkillCosts(), readState().maxSkills);
          return reply(rpcId, { ...route, hint: renderHint(route) });
        } catch (error) {
          return fail(rpcId, "autopilot/internal", String(error));
        }
      },
    };
    for (const route of [stateRoute, setRoute, testRoute]) {
      ctx.effect(() => connection.fetch.register(route), `skill-autopilot: ${route.path}`);
    }
  } else {
    logger?.debug?.("[skill-autopilot] no connection service; RPC disabled");
  }

  /* The routing hint itself: recomputed per prompt assembly, empty when idle. */
  ctx.systemPrompt.context({
    name: "dsh-desktop-kit:skill-autopilot",
    order: 132,
    interpolate: false,
    required: false,
    text: (assemblyContext) => {
      try {
        if (readState().mode === "off") return "";
        const agent = assemblyContext?.agent;
        if (!agent) return "";
        const session = agent.session ?? sessions()?.get(agent.id);
        if (!session) return "";
        if (session.header?.origin === "subagent") return "";
        const message = latestUserMessage(session);
        if (!message) return "";
        const cwd = typeof session.header?.cwd === "string" ? session.header.cwd : "";
        const mission = readMissionFor(cwd);
        const stack = detectStack(cwd);
        const route = routeMessage(message.text, loadSkillCosts(), readState().maxSkills, { mission, stack });
        const hint = route.skills.length > 0 ? renderHint(route) : "";
        const autoSkills = loadAutoSkills(route.allSkills ?? []);
        const autoBlock = autoSkills.length > 0 ? `<auto-skills>\n${autoSkills.join("\n")}\n</auto-skills>` : "";
        const rules = loadProjectRules(session, message.text);
        const suggested = layoutHint(message.text);
        const layoutBlock = suggested ? `<layout-hint>Похоже, сообщение набрано в английской раскладке. Вероятно, имелось в виду: «${suggested}». Уточните смысл, если это не так.</layout-hint>` : "";
        const value = [qualityContractText(), rules, layoutBlock, autoBlock, hint].filter((part) => part.length > 0).join("\n");
        if (route.skills.length === 0) return value;
        const now = Date.now();
        lastHintAt = now;
        const signature = route.skills.map((skill) => skill.name).join(",");
        const previous = lastMatches.get(String(session.id));
        if (!previous || previous.signature !== signature) {
          appendRouteLog(cwd, {
            session: String(session.id),
            phase: route.phase ?? "",
            intents: route.intents,
            skills: route.skills.map((skill) => skill.name),
            tokens: route.skills.reduce((sum, skill) => sum + (skill.tokens || 0), 0),
            stack,
          });
        }
        lastMatches.set(String(session.id), {
          sessionId: String(session.id),
          at: new Date(now).toISOString(),
          intents: route.intents,
          skills: route.skills,
          signature,
          phase: route.phase ?? "",
          chars: value.length,
        });
        if (lastMatches.size > 40) {
          const oldest = [...lastMatches.entries()].sort((a, b) => a[1].at.localeCompare(b[1].at))[0];
          if (oldest) lastMatches.delete(oldest[0]);
        }
        return value;
      } catch (error) {
        logger?.warn?.(`[skill-autopilot] route failed: ${String(error)}`);
        return "";
      }
    },
  });

  try {
    ctx.effect(
      () =>
        ctx.on("tools/pre-execute", (exec, next) => {
          try {
            if (exec?.name === "skill") {
              const cwd = exec?.agent?.session?.header?.cwd;
              const name = exec?.arguments?.name;
              if (typeof cwd === "string" && cwd.length > 0 && typeof name === "string") {
                const dir = path.join(cwd, ".dsh", "quality");
                fs.mkdirSync(dir, { recursive: true });
                fs.appendFileSync(path.join(dir, "skill-usage.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), skill: name })}\n`, "utf8");
              }
            }
          } catch {
            /* telemetry must never block a tool call */
          }
          return typeof next === "function" ? next() : { kind: "allow" };
        }),
      "skill-autopilot: usage telemetry",
    );
  } catch (error) {
    ctx.logger?.warn?.(`[skill-autopilot] telemetry hook skipped: ${String(error)}`);
  }

  ctx.effect(() => {
    logger?.info?.(`[skill-autopilot] ${RULES.length} rules, mode=${readState().mode}`);
    return () => {
      lastMessageCache.clear();
      lastMatches.clear();
    };
  }, "skill-autopilot: lifecycle");
}

