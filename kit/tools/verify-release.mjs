/**
 * Verify the published artifact, not just the local tarball.
 * Usage: node tools/verify-release.mjs 2.31.0
 *
 * The hardcoded "2.23.17" check from the first version is gone: every
 * assertion below derives from the version argument, so a release of 2.31.0
 * cannot pass on a README that still says 2.29.0.
 */
const version = process.argv[2];
if (!version) {
  console.error("usage: node tools/verify-release.mjs <version>");
  process.exit(2);
}
const base = "https://registry.npmjs.org/dsh-desktop-kit";

async function fetchText(url) {
  try {
    const response = await fetch(url);
    return { ok: response.ok, status: response.status, text: response.ok ? await response.text() : "" };
  } catch (error) {
    return { ok: false, status: 0, text: "", error: String(error) };
  }
}

const meta = await fetch(`${base}`).then((response) => response.json());
const latest = meta?.["dist-tags"]?.latest;
const versionResponse = await fetch(`${base}/${version}`);
const readme = await fetchText(`https://cdn.jsdelivr.net/npm/dsh-desktop-kit@${version}/README.md`);
const readmeEn = await fetchText(`https://cdn.jsdelivr.net/npm/dsh-desktop-kit@${version}/README.en.md`);
const measured = await fetchText(`https://cdn.jsdelivr.net/npm/dsh-desktop-kit@${version}/docs/measured.json`);
let measuredJson = null;
try {
  measuredJson = JSON.parse(measured.text);
} catch {
  measuredJson = null;
}

const checks = [
  ["version endpoint", versionResponse.status === 200, `HTTP ${versionResponse.status}`],
  ["latest tag", latest === version, `latest=${latest}`],
  ["README.md H1", readme.ok && readme.text.includes(`# DSH Desktop Kit ${version}`), `HTTP ${readme.status}`],
  ["README.md sections", readme.ok && readme.text.includes("## Быстрый старт") && readme.text.includes("## Миссия качества"), `HTTP ${readme.status}`],
  ["README.en.md H1", readmeEn.ok && readmeEn.text.includes(`# DSH Desktop Kit ${version}`), `HTTP ${readmeEn.status}`],
  ["measured.json", measured.ok && measuredJson?.version === version, `HTTP ${measured.status} version=${measuredJson?.version ?? "?"}`],
  ["measured metrics", measuredJson?.metrics && Object.keys(measuredJson.metrics).length >= 5, `${Object.keys(measuredJson?.metrics ?? {}).length} metrics`],
];
let failed = false;
for (const [name, ok, detail] of checks) {
  console.log(`${ok ? "OK" : "FAIL"}  ${name}: ${detail}`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);

