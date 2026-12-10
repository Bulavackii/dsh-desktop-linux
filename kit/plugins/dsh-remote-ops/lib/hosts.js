/**
 * Host profiles for dsh-remote-ops.
 *
 * Stored in `<cwd>/.dsh/hosts.json`. Only connection data lives here — never
 * passwords: authentication is by key path, exactly as the project already
 * documents for its VPS.
 *
 *   {
 *     "hosts": {
 *       "prod": { "host": "1.2.3.4", "user": "root", "key": "~/.ssh/id_vps", "port": 22,
 *                 "root": "/var/www/cms", "probe": "…optional shell probe…" },
 *       "demo": { "host": "1.2.3.4", "user": "nexumdemo", "key": "~/.ssh/id_vps",
 *                 "root": "/var/www/demo" }
 *     }
 *   }
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const HOSTS_FILE = path.join(".dsh", "hosts.json");

export function hostsPath(cwd) {
  return path.join(cwd || process.cwd(), HOSTS_FILE);
}

export function readHosts(cwd) {
  try {
    const parsed = JSON.parse(fs.readFileSync(hostsPath(cwd), "utf8"));
    const hosts = parsed?.hosts && typeof parsed.hosts === "object" ? parsed.hosts : {};
    const clean = {};
    for (const [name, value] of Object.entries(hosts)) {
      if (!value || typeof value !== "object") continue;
      const host = String(value.host ?? "").trim();
      const user = String(value.user ?? "").trim();
      if (!host || !user) continue;
      clean[name] = {
        name,
        host,
        user,
        port: Number.isFinite(Number(value.port)) ? Math.max(1, Math.min(65535, Number(value.port))) : 22,
        key: expandHome(String(value.key ?? "").trim()),
        root: String(value.root ?? "").trim(),
        probe: typeof value.probe === "string" ? value.probe : "",
        label: String(value.label ?? "").trim(),
      };
    }
    return { ok: true, hosts: clean, error: "" };
  } catch (error) {
    const missing = error && typeof error === "object" && "code" in error && error.code === "ENOENT";
    return { ok: false, hosts: {}, error: missing ? "нет .dsh/hosts.json" : "hosts.json не читается" };
  }
}

function expandHome(value) {
  if (!value) return "";
  if (value === "~") return os.homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) return path.join(os.homedir(), value.slice(2));
  return value;
}

export function hostByName(cwd, name) {
  const { hosts } = readHosts(cwd);
  const key = String(name ?? "").trim();
  if (!key) return { ok: false, error: "нужно имя хоста (hosts покажет список)", host: null };
  const host = hosts[key];
  if (!host) return { ok: false, error: `хост не найден: ${key} (есть: ${Object.keys(hosts).join(", ") || "ни одного"})`, host: null };
  return { ok: true, error: "", host };
}

/** POSIX single-quote escaping: safe for ssh remote commands. */
export function shellQuote(value) {
  const text = String(value ?? "");
  return `'${text.replace(/'/gu, `'\\''`)}'`;
}

/**
 * Split a command line into argv without a shell. `; | & > < $ \`` are
 * rejected: a remote command must be one program plus arguments.
 */
export function splitCommand(command) {
  const text = String(command ?? "").trim();
  if (!text) return { ok: false, reason: "пустая команда", argv: [] };
  const argv = [];
  let current = "";
  let quote = "";
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = "";
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/u.test(char)) {
      if (current.length > 0) {
        argv.push(current);
        current = "";
      }
      continue;
    }
    if ([";", "|", "&", ">", "<", "`", "$"].includes(char)) {
      return { ok: false, reason: `запрещённый символ: ${char} (shell не используется)`, argv: [] };
    }
    current += char;
  }
  if (quote) return { ok: false, reason: "незакрытая кавычка", argv: [] };
  if (current.length > 0) argv.push(current);
  return argv.length > 0 ? { ok: true, reason: "", argv } : { ok: false, reason: "пустая команда", argv: [] };
}

const DESTRUCTIVE = /(?:^|[\s;&|])(?:rm|rmdir|dropdb|drop\s+table|truncate|updates:apply|systemctl\s+(?:restart|reload|stop)|chmod\s+-R|chown\s+-R|git\s+push\s+--force|kill\s+-9)/iu;

export function isDestructive(command) {
  return DESTRUCTIVE.test(String(command ?? ""));
}
