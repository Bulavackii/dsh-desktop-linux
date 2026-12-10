import test from "node:test";
import assert from "node:assert/strict";

import { composeSectionFromRemote, decideSync, mergeJournal, splitJournal, syncableText } from "../lib/merge.js";
import { sha256 } from "../lib/bridge.js";
import { sampleAutoEntry, sampleEntry, sampleJournal } from "../support/helpers.mjs";

test("splitJournal understands both kit record formats", () => {
  const text = sampleJournal([
    sampleEntry("2026-11-01", "старт", "- ручная запись"),
    sampleAutoEntry("2026-11-02 13:05"),
  ]);
  const parsed = splitJournal(text);
  assert.equal(parsed.entries.length, 2);
  assert.match(parsed.entries[0].header, /^## 2026-11-01 — старт$/u);
  assert.match(parsed.entries[1].header, /^### 2026-11-02 13:05/u);
  assert.match(parsed.head, /^# Журнал — Demo/u);
  assert.ok(parsed.entries[0].time < parsed.entries[1].time);
});

test("journal merge is additive and deduplicates identical records", () => {
  const local = sampleJournal([sampleEntry("2026-11-01", "старт")]);
  const remote = sampleJournal([
    sampleEntry("2026-11-01", "старт"),
    sampleEntry("2026-11-02", "ноутбук", "- запись с ноутбука"),
    sampleAutoEntry("2026-11-03 09:10"),
  ]);
  const merged = mergeJournal(local, remote);
  assert.equal(merged.added, 2);
  assert.equal(merged.conflicts.length, 0);
  assert.equal((merged.text.match(/старт/gu) ?? []).length, 1);
  assert.match(merged.text, /запись с ноутбука/u);
  assert.match(merged.text, /2026-11-03 09:10/u);
});

test("journal merge keeps local version when the same header has different bodies", () => {
  const local = sampleJournal([sampleEntry("2026-11-01", "старт", "- локальная правка")]);
  const remote = sampleJournal([sampleEntry("2026-11-01", "старт", "- чужая правка")]);
  const merged = mergeJournal(local, remote);
  assert.equal(merged.added, 0);
  assert.equal(merged.conflicts.length, 1);
  assert.match(merged.text, /локальная правка/u);
  assert.equal(merged.text.includes("чужая правка"), false);
});

test("decideSync matrix: template, fast-forward, conflict, journal", () => {
  const template = "# Грабли — Demo\n\n(не заполнено)\n";
  const localContent = new Map([
    ["GOTCHAS.md", "# Грабли\n\n- локальный факт\n"],
    ["INVARIANTS.md", "# Инварианты\n\n- нельзя трогать прод\n"],
    ["JOURNAL/2026-11.md", sampleJournal([sampleEntry("2026-11-01", "старт")])],
  ]);
  const remoteContent = new Map([
    ["GOTCHAS.md", "# Грабли\n\n- чужой факт\n"],
    ["INVARIANTS.md", "# Инварианты\n\n- нельзя трогать прод\n- новая норма\n"],
    ["JOURNAL/2026-11.md", sampleJournal([sampleEntry("2026-11-02", "ноутбук")])],
    ["PROJECT.md", "# Demo\n\n- стек\n"],
  ]);
  const baseHashes = {
    "INVARIANTS.md": sha256(localContent.get("INVARIANTS.md")),
    "GOTCHAS.md": sha256("# Грабли\n\n- old\n"),
  };
  const remoteBases = {
    "INVARIANTS.md": sha256(localContent.get("INVARIANTS.md")),
    "GOTCHAS.md": baseHashes["GOTCHAS.md"],
  };
  const decisions = decideSync({ localContent, remoteContent, baseHashes, remoteBases });
  const byPath = new Map(decisions.map((decision) => [decision.path, decision]));
  assert.equal(byPath.get("GOTCHAS.md").action, "conflict");
  assert.equal(byPath.get("INVARIANTS.md").action, "take-remote");
  assert.equal(byPath.get("JOURNAL/2026-11.md").action, "journal");
  assert.equal(byPath.get("PROJECT.md").action, "take-remote");

  const stale = decideSync({
    localContent: new Map([["INVARIANTS.md", "# Инварианты\n\n- новая норма\n"]]),
    remoteContent: new Map([["INVARIANTS.md", "# Инварианты\n\n- старая норма\n"]]),
    baseHashes: { "INVARIANTS.md": sha256("# Инварианты\n\n- новая норма\n") },
    remoteBases: { "INVARIANTS.md": sha256("# Инварианты\n\n- старая база\n") },
  });
  assert.equal(stale[0].action, "conflict", "stale remote ancestry must not fast-forward");

  const forced = decideSync({
    localContent: new Map([["INVARIANTS.md", "# Инварианты\n\n- локально\n"]]),
    remoteContent: new Map([["INVARIANTS.md", "# Инварианты\n\n- решено вручную\n"]]),
    baseHashes: { "INVARIANTS.md": sha256("# Инварианты\n\n- локально\n") },
    remoteBases: { "INVARIANTS.md": null },
    force: true,
  });
  assert.equal(forced[0].action, "take-remote");

  // A template-shaped file whose local hash no longer matches the base must
  // not bypass the base guard (audit regression).
  const templateText = "# Архитектура — Demo\n\n## Обзор\n(не заполнено)\n";
  const changedTemplate = decideSync({
    localContent: new Map([["ARCHITECTURE.md", templateText]]),
    remoteContent: new Map([["ARCHITECTURE.md", "# Архитектура — Demo\n\n## Обзор\nЧужая версия\n"]]),
    baseHashes: { "ARCHITECTURE.md": sha256("# Архитектура — Demo\n\n## Обзор\nСтарая база\n") },
    remoteBases: { "ARCHITECTURE.md": sha256("# Архитектура — Demo\n\n## Обзор\nСтарая база\n") },
  });
  assert.equal(changedTemplate[0].action, "conflict", "template-looking local file changed since base must conflict");

  const bootstrap = decideSync({
    localContent: new Map([["GOTCHAS.md", template]]),
    remoteContent: new Map([["GOTCHAS.md", "# Грабли\n\n- чужой факт\n"]]),
    baseHashes: {},
  });
  assert.equal(bootstrap[0].action, "take-remote");
});

test("section rewrite keeps the local AUTO-SCAN block", () => {
  const localRaw = "# Грабли\n\n<!-- AUTO-SCAN:START v1 -->\n## Автоскан\n- B-SCAN\n<!-- AUTO-SCAN:END -->\n";
  const remote = "# Грабли\n\n- общий факт\n";
  const next = composeSectionFromRemote(remote, localRaw);
  assert.match(next, /общий факт/u);
  assert.match(next, /B-SCAN/u);
  assert.equal(next.includes("AUTO-SCAN:START"), true);
});

test("syncableText strips scanner blocks from sections but not from journals", () => {
  const section = "# Ручной текст\n\n<!-- AUTO-SCAN:START v1 -->\n## Автоскан\n- скан\n<!-- AUTO-SCAN:END -->\n";
  assert.equal(syncableText("GOTCHAS.md", section), "# Ручной текст");
  const journal = sampleJournal([sampleEntry("2026-11-01", "старт")]);
  assert.equal(syncableText("JOURNAL/2026-11.md", journal), journal);
});
