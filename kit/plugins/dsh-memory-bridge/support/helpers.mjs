import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export async function tempRoot(prefix = "dsh-memory-bridge-test-") {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function cleanup(root) {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
}

export const DEMO_FINGERPRINT = "git:https://example.org/demo.git";

export async function makeHome(root, name, { files = {}, fingerprint = DEMO_FINGERPRINT, slug = "demo" } = {}) {
  const home = path.join(root, name);
  const memory = path.join(home, "projects-memory");
  const dossier = path.join(memory, slug);
  await fs.mkdir(path.join(dossier, "JOURNAL"), { recursive: true });
  const registry = {
    version: 1,
    settings: {},
    projects: [
      {
        slug,
        name: "Demo",
        roots: [path.join(root, `project-${name}`)],
        fingerprint,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  };
  await fs.writeFile(path.join(memory, "registry.json"), `${JSON.stringify(registry, null, 2)}\n`, "utf8");
  await writeDossier(dossier, files);
  return { home, dossier, memory, slug };
}

export async function writeDossier(dossier, files) {
  for (const [relativePath, text] of Object.entries(files)) {
    const target = path.join(dossier, ...relativePath.split("/"));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, text, "utf8");
  }
}

export async function readDossier(dossier) {
  const result = {};
  const walk = async (current, prefix = "") => {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const relative = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(current, entry.name), relative);
      else if (entry.isFile() && relative.endsWith(".md")) result[relative] = await fs.readFile(path.join(current, entry.name), "utf8");
    }
  };
  await walk(dossier);
  return result;
}

export function templateFiles() {
  return {
    "PROJECT.md": [
      "# Demo",
      "",
      "- Slug: `demo`",
      "- Корни: `C:\\work\\demo`",
      "- Создано: 2026-11-01T00:00:00.000Z",
      "- Уверенность памяти: низкая (авто-создание, требуется анализ)",
      "",
      "## Паспорт",
      "- Назначение: (не заполнено)",
      "- Стек: (не определён)",
      "- Прод: (не заполнено)",
      "- Как запускать локально: (не заполнено)",
      "",
      "## Статус памяти",
      "- Последний глубокий анализ: —",
      "- Git: main@abc1234",
      "",
      "## Ссылки",
      "- (нет)",
      "",
    ].join("\n"),
    "ARCHITECTURE.md": "# Архитектура — Demo\n\n## Обзор\n(не заполнено)\n",
    "CODE-MAP.md": "# Карта кода — Demo\n\n## Точки входа\n(не заполнено)\n",
    "INVARIANTS.md": "# Инварианты и запреты — Demo\n\n- (не заполнено)\n",
    "GOTCHAS.md": "# Грабли и решения — Demo\n\n## Записи\n(не заполнено)\n",
    "RUNBOOK.md": "# Runbook — Demo\n\n## Локальный запуск\n(не заполнено)\n",
  };
}

export function sampleJournal(entries) {
  return `# Журнал — Demo, 2026-11\n\n${entries.join("\n\n")}\n`;
}

export function sampleEntry(date, title, body = "- сделано") {
  return `## ${date} — ${title}\n${body}`;
}

export function sampleAutoEntry(stamp, body = "- Сессия: `s-1`") {
  return `### ${stamp} · ход 3${body ? `\n${body}` : ""}`;
}
