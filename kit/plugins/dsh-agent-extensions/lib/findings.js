/**
 * Structured findings contract for project agents.
 *
 * Agents with `output: findings` must return one JSON object with a verdict,
 * findings, test evidence and unknowns. Parsing is tolerant (raw JSON or a
 * fenced block); validation is strict enough to reject hand-waving.
 */
const SEVERITIES = new Set(["blocker", "high", "medium", "low", "info"]);
const VERDICTS = new Set(["PASS", "FAIL", "UNKNOWN"]);

export function parseFindings(text) {
  const source = String(text ?? "");
  const fenced = source.match(/```(?:json)?\s*([\s\S]*?)```/iu);
  const candidate = fenced ? fenced[1] : source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1);
  if (!candidate || candidate.trim().length === 0) return { ok: false, value: null, error: "JSON findings block not found" };
  try {
    return { ok: true, value: JSON.parse(candidate), error: "" };
  } catch (error) {
    return { ok: false, value: null, error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function validateFindings(value) {
  const errors = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, errors: ["findings root must be an object"], value: null };
  if (!VERDICTS.has(value.verdict)) errors.push(`verdict must be one of ${[...VERDICTS].join(", ")}`);
  if (typeof value.summary !== "string" || value.summary.trim().length < 10) errors.push("summary must be a non-empty string (>= 10 chars)");
  if (!Array.isArray(value.findings)) errors.push("findings must be an array");
  const findings = Array.isArray(value.findings) ? value.findings : [];
  findings.forEach((finding, index) => {
    if (!finding || typeof finding !== "object") {
      errors.push(`findings[${index}] must be an object`);
      return;
    }
    if (!SEVERITIES.has(finding.severity)) errors.push(`findings[${index}].severity is invalid`);
    if (typeof finding.location !== "string" || finding.location.trim().length === 0) errors.push(`findings[${index}].location is required`);
    if (typeof finding.evidence !== "string" || finding.evidence.trim().length === 0) errors.push(`findings[${index}].evidence is required`);
    if (typeof finding.impact !== "string" || finding.impact.trim().length === 0) errors.push(`findings[${index}].impact is required`);
    if (typeof finding.fix !== "string" || finding.fix.trim().length === 0) errors.push(`findings[${index}].fix is required`);
  });
  if (value.tests !== undefined && !Array.isArray(value.tests)) errors.push("tests must be an array");
  if (value.unknowns !== undefined && !Array.isArray(value.unknowns)) errors.push("unknowns must be an array");
  return {
    ok: errors.length === 0,
    errors,
    value: errors.length === 0 ? {
      verdict: value.verdict,
      summary: value.summary.trim(),
      findings: findings.map((finding) => ({
        severity: finding.severity,
        location: String(finding.location).trim(),
        evidence: String(finding.evidence).trim(),
        impact: String(finding.impact).trim(),
        fix: String(finding.fix).trim(),
      })),
      tests: (value.tests ?? []).map((test) => ({
        command: typeof test?.command === "string" ? test.command.trim() : "",
        result: typeof test?.result === "string" ? test.result.trim() : "",
      })),
      unknowns: (value.unknowns ?? []).map((item) => String(item).trim()).filter(Boolean),
    } : null,
  };
}

export function findingsPrompt() {
  return '<findings-output>Return ONE JSON object: {"verdict":"PASS|FAIL|UNKNOWN","summary":"...","findings":[{"severity":"blocker|high|medium|low|info","location":"file:line or URL","evidence":"command/result or quote","impact":"...","fix":"..."}],"tests":[{"command":"...","result":"..."}],"unknowns":["..."]}. No prose outside the JSON block.</findings-output>';
}
