/**
 * dsh-research-ledger — external claims with sources, dates and verification.
 */
import path from "node:path";

import { addClaim, buildResearchPlan, ledgerText, planText, readLedger, summarize, updatePlanProgress, verifyClaims, writeLedger, writeResearchPlan } from "./lib/ledger.js";

export const inject = ["tools", "systemPrompt"];

function rootOf(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return path.resolve(typeof cwd === "string" && cwd.length > 0 ? cwd : process.cwd());
}

function text(value, max = 24_000) {
  const result = String(value ?? "");
  return result.length <= max ? result : `${result.slice(0, max)}\n…`;
}

function summaryText(summary) {
  return [
    `claims: ${summary.total} · verified: ${summary.verified} · unverified: ${summary.unverified}`,
    ...(summary.warnings.length > 0 ? ["warnings:", ...summary.warnings.map((warning) => `- ${warning}`)] : ["warnings: нет"]),
  ].join("\n");
}

export function apply(ctx) {
  ctx.tools.register({
    name: "research_ledger",
    description:
      "Evidence ledger and search planner for web research. Plan multi-query searches; record every external claim with a public URL, source date and quote; verify links with TTL; summarize missing/stale/single-source/contested evidence before the final answer. Never store secrets or private URLs.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["plan", "progress", "record", "list", "verify", "summary", "clear"], description: "plan | progress | record | list | verify | summary | clear" },
        claim: { type: "string", description: "The factual claim being recorded (>= 8 chars)." },
        question: { type: "string", description: "Research question for action=plan." },
        node: { type: "string", description: "Plan node id for action=progress." },
        status: { type: "string", enum: ["pending", "in_progress", "done", "blocked"], description: "Plan node status." },
        evidence: { type: "string", description: "Evidence for plan progress." },
        freshness: { type: "string", enum: ["day", "week", "month", "year", "any"], description: "Freshness policy for plan, default month." },
        domains: { type: "array", items: { type: "string" }, description: "Optional source domains for plan." },
        force: { type: "boolean", description: "Verify even when the cached check is fresh." },
        url: { type: "string", description: "Public http(s) source URL." },
        sourceDate: { type: "string", description: "Source publication date (YYYY-MM-DD or ISO)." },
        quote: { type: "string", description: "Short supporting quote from the source." },
        topic: { type: "string", description: "Topic/group key for duplicate and single-source checks." },
        confidence: { type: "string", enum: ["low", "medium", "high"], description: "Author confidence, default medium." },
        contested: { type: "boolean", description: "Mark a claim as contested by sources." },
        tags: { type: "array", items: { type: "string" }, description: "Optional tags." },
        id: { type: "string", description: "Claim id for verify (prefix allowed); omit to verify all." },
        confirm: { type: "boolean", description: "Required for clear." },
      },
      required: ["action"],
    },
    timeoutMs: 120_000,
    output: {
      schema: { type: "object", additionalProperties: true },
      render(_args, value) {
        return [{ type: "text", text: text(typeof value?.text === "string" ? value.text : JSON.stringify(value)) }];
      },
    },
    async execute(args, exec) {
      const root = rootOf(exec);
      const action = String(args?.action ?? "summary");
      if (action === "plan") {
        try {
          const plan = buildResearchPlan(args?.question ?? "", { freshness: args?.freshness, domains: args?.domains });
          const file = writeResearchPlan(root, plan);
          return { ok: true, plan, file, text: `${planText(plan)}\n\nСохранено: ${file}` };
        } catch (error) {
          return { ok: false, text: `research_ledger plan: ${error instanceof Error ? error.message : String(error)}` };
        }
      }
      if (action === "progress") {
        try {
          const result = updatePlanProgress(root, args?.node ?? "", { status: args?.status, evidence: args?.evidence });
          return { ok: true, ...result, text: `plan ${result.node.id}: ${result.node.status} · осталось ${result.remaining}\n${planText(result.plan)}` };
        } catch (error) {
          return { ok: false, text: `research_ledger progress: ${error instanceof Error ? error.message : String(error)}` };
        }
      }
      if (action === "record") {
        try {
          const result = addClaim(root, args);
          const summary = summarize(result.ledger);
          return {
            ok: true,
            duplicate: result.duplicate,
            claim: result.claim,
            summary,
            text: `${result.duplicate ? "Уже записано" : "Записано"}: ${result.claim.id} · ${result.claim.claim}\n${summaryText(summary)}`,
          };
        } catch (error) {
          return { ok: false, text: `research_ledger record: ${error instanceof Error ? error.message : String(error)}` };
        }
      }
      if (action === "verify") {
        const result = await verifyClaims(root, String(args?.id ?? "").trim(), { force: args?.force === true });
        const summary = summarize(result.ledger);
        return {
          ok: true,
          checked: result.checked,
          skipped: result.skipped,
          summary,
          text: `Проверено: ${result.checked} · пропущено по TTL: ${result.skipped}\n${summaryText(summary)}`,
        };
      }
      if (action === "list") {
        const ledger = readLedger(root);
        return { ok: true, total: ledger.claims.length, text: ledgerText(ledger) };
      }
      if (action === "clear") {
        if (args?.confirm !== true) return { ok: false, text: "research_ledger clear: нужен confirm=true" };
        writeLedger(root, { schema: 1, root, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), claims: [] });
        return { ok: true, text: "Ledger очищен." };
      }
      const ledger = readLedger(root);
      const summary = summarize(ledger);
      return { ok: true, summary, text: `${ledgerText(ledger)}\n\n${summaryText(summary)}` };
    },
  });

  ctx.systemPrompt.context({
    name: "dsh-desktop-kit:research-ledger",
    order: 134,
    interpolate: false,
    required: false,
    text: (assemblyContext) => {
      try {
        const cwd = assemblyContext?.agent?.session?.header?.cwd;
        if (typeof cwd !== "string" || cwd.length === 0) return "";
        const ledger = readLedger(cwd);
        if (ledger.claims.length === 0) return "";
        const summary = summarize(ledger);
        const warnings = summary.warnings.length > 0 ? summary.warnings.join("; ") : "нет";
        return `<research-ledger claims="${summary.total}" verified="${summary.verified}" unverified="${summary.unverified}">${warnings}. Record claims with research_ledger; verify links; cite source date and URL in the final answer.</research-ledger>`;
      } catch {
        return "";
      }
    },
  });
  ctx.logger?.info?.("[research-ledger] tool + prompt context ready");
}
