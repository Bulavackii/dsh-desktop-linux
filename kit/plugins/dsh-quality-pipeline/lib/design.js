/**
 * Art direction: the brief and the variants that must be chosen before UI work.
 *
 * The gate is intentionally cheap: it does not judge taste, it only refuses to
 * let implementation start while the direction is implicit. A brief names the
 * palette, typefaces, scale, rhythm, radii, motion and references; variants are
 * two or three written directions with one chosen by the owner.
 */

export const BRIEF_FIELDS = ["palette", "typefaces", "scale", "rhythm", "radii", "motion", "tone", "references"];

export const PREMIUM = /(?:премиаль|premium|редизайн|redesign|новый сайт|new site|лендинг|landing)/iu;

export function normalizeBrief(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const palette = Array.isArray(raw.palette)
    ? raw.palette
        .map((item) => (typeof item === "string" ? { name: item, value: "" } : item))
        .filter((item) => item && typeof item === "object" && typeof item.name === "string")
        .map((item) => ({ name: String(item.name).slice(0, 40), value: String(item.value ?? "").slice(0, 40), role: String(item.role ?? "").slice(0, 40) }))
        .slice(0, 12)
    : [];
  const typefaces = Array.isArray(raw.typefaces) ? raw.typefaces.map((item) => String(item).slice(0, 60)).filter(Boolean).slice(0, 4) : [];
  const references = Array.isArray(raw.references)
    ? raw.references
        .filter((item) => item && typeof item === "object")
        .map((item) => ({ url: String(item.url ?? "").slice(0, 300), date: String(item.date ?? "").slice(0, 20), take: String(item.take ?? "").slice(0, 300) }))
        .filter((item) => item.url.length > 0)
        .slice(0, 6)
    : [];
  return {
    palette,
    typefaces,
    scale: String(raw.scale ?? "").slice(0, 40),
    rhythm: String(raw.rhythm ?? "").slice(0, 60),
    radii: String(raw.radii ?? "").slice(0, 60),
    motion: String(raw.motion ?? "").slice(0, 60),
    tone: String(raw.tone ?? "").slice(0, 200),
    references,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeVariants(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === "object")
    .map((item, index) => ({
      id: typeof item.id === "string" && /^[a-z0-9-]{1,20}$/u.test(item.id) ? item.id : `v${index + 1}`,
      title: String(item.title ?? `Вариант ${index + 1}`).slice(0, 120),
      summary: String(item.summary ?? "").slice(0, 600),
      chosen: item.chosen === true,
    }))
    .slice(0, 5);
}

/** What a brief must contain to count as a decision. */
export function briefMissing(brief) {
  if (!brief) return ["бриф не заполнен"];
  const missing = [];
  if ((brief.palette ?? []).length < 3) missing.push("палитра (минимум 3 цвета с семантикой)");
  if ((brief.typefaces ?? []).length < 1) missing.push("шрифты (1–2 семейства)");
  if (!brief.rhythm) missing.push("ритм отступов (4/8 и --section-y)");
  if (!brief.scale) missing.push("типографическая шкала");
  if ((brief.references ?? []).length < 2) missing.push("2+ референса с датой и «что берём»");
  return missing;
}

/**
 * Two-variant trigger (option 2): a premium task, a turnkey profile or the
 * first page unit in the system/build phase. Small edits stay single-variant.
 */
export function variantsRequired(mission) {
  const reasons = [];
  if (!mission) return reasons;
  if (String(mission.profile) === "turnkey") reasons.push("профиль turnkey");
  if (PREMIUM.test(String(mission.task ?? ""))) reasons.push("задача про премиум/редизайн");
  const phase = String(mission.phase ?? "");
  if ((phase === "system" || phase === "build") && (mission.units ?? []).some((unit) => unit.kind === "page")) {
    reasons.push("первая страница в фазе " + phase);
  }
  return reasons;
}

export function chosenVariant(mission) {
  const variants = mission?.design?.variants ?? [];
  return variants.find((variant) => variant.chosen === true) ?? null;
}

/**
 * Gate G3 precondition: a brief is mandatory for any profile except `fast`;
 * variants are mandatory when the trigger fires.
 */
export function briefGateCheck(mission) {
  const profile = String(mission?.profile ?? "standard");
  if (profile === "fast") return { ok: true, missing: [] };
  const missing = briefMissing(mission?.design?.brief);
  const reasons = variantsRequired(mission);
  if (reasons.length > 0) {
    const variants = mission?.design?.variants ?? [];
    if (variants.length < 2) missing.push(`2–3 варианта направления (${reasons.join(", ")})`);
    else if (!chosenVariant(mission)) missing.push("выбранный вариант (choose=<id>)");
  }
  return { ok: missing.length === 0, missing, reasons };
}

export function formatBrief(mission) {
  const brief = mission?.design?.brief;
  const variants = mission?.design?.variants ?? [];
  const chosen = chosenVariant(mission);
  const lines = [];
  if (!brief) lines.push("Бриф: не заполнен");
  else {
    lines.push(`Бриф: палитра ${brief.palette.length} · шрифты ${brief.typefaces.join(", ") || "—"} · шкала ${brief.scale || "—"} · ритм ${brief.rhythm || "—"}`);
    lines.push(`  тон: ${brief.tone || "—"} · референсов ${brief.references.length}`);
  }
  lines.push(`Варианты: ${variants.length}${chosen ? ` · выбран ${chosen.id} «${chosen.title}»` : " · не выбран"}`);
  const reasons = variantsRequired(mission);
  if (reasons.length > 0) lines.push(`Триггер вариантов: ${reasons.join(", ")}`);
  const check = briefGateCheck(mission);
  lines.push(check.ok ? "G3-брифинг: PASS" : `G3-брифинг: не хватает — ${check.missing.join("; ")}`);
  return lines.join("\n");
}
