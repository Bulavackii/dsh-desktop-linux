#!/usr/bin/env node
/**
 * Sign one release's Linux packages into the update channel.
 *
 * Writes a canonical `latest.json` manifest, its detached Ed25519 `latest.json.sig`, release-named
 * copies of every package and version-free stable copies for the one-command installers. The
 * updater verifies the signature over the exact manifest bytes and then the SHA-256/size of the
 * package it picks, so both files must be published unchanged.
 *
 * A release carries packages for exactly one architecture: Debian/Ubuntu/Astra machines fetch the
 * `.deb`, RED OS/ALT/ROSA machines fetch the `.rpm`, Arch Linux machines fetch the `.pkg.tar.zst`.
 * All of them live in the same signed manifest, and the legacy top-level `deb` field stays for
 * clients installed before multi-format releases.
 *
 * Usage:
 *   node tools/sign-release.mjs \
 *     --deb  dist/artifacts/deepseek-harness-0.2.3-linux.2-linux-amd64.deb \
 *     --rpm  dist/artifacts/deepseek-harness-0.2.3-linux.2-linux-x86_64.rpm \
 *     --pkg  dist/artifacts/deepseek-harness-0.2.3-linux.2-linux-x86_64.pkg.tar.zst \
 *     --release 0.2.3-alpha.4-linux.2 --upstream 0.2.3-alpha.4 \
 *     --notes-file docs/release-notes/0.2.3-alpha.4-linux.2.md \
 *     --key secrets/linux-update-private.pem --out dist/update
 *
 * Explicit form (any package, used by tests):
 *   node tools/sign-release.mjs --package deb:amd64:path/pkg.deb --package rpm:x86_64:path/pkg.rpm \
 *     --release 1.0.0 --upstream 1.0.0 --key key.pem --out out
 */
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    deb: { type: 'string' },
    rpm: { type: 'string' },
    'rpm-alt': { type: 'string' },
    pkg: { type: 'string' },
    appimage: { type: 'string' },
    package: { type: 'string', multiple: true },
    arch: { type: 'string' },
    release: { type: 'string' },
    upstream: { type: 'string' },
    channel: { type: 'string', default: 'stable' },
    notes: { type: 'string', default: '' },
    'notes-file': { type: 'string' },
    key: { type: 'string' },
    out: { type: 'string', default: 'dist/update' },
    name: { type: 'string' },
  },
})

for (const required of ['release', 'upstream', 'key', 'out']) {
  if (values[required] === undefined) {
    console.error(`missing --${required}`)
    process.exit(2)
  }
}

const EXTENSIONS = { deb: 'deb', rpm: 'rpm', pkg: 'pkg.tar.zst' }
const KNOWN_ARCHES = {
  deb: new Set(['amd64', 'arm64']),
  rpm: new Set(['x86_64', 'aarch64']),
  pkg: new Set(['x86_64', 'aarch64']),
}
const DEFAULT_ARCH = { deb: 'amd64', rpm: 'x86_64', pkg: 'x86_64' }
/** One machine architecture has two package-manager spellings; a manifest carries one machine. */
const MACHINE_ARCH = { amd64: 'x64', x86_64: 'x64', arm64: 'arm64', aarch64: 'arm64' }

/** Convert the one-command `--arch amd64|arm64` spelling to the name an RPM uses. */
function normalizeArch(format, arch) {
  if (format === 'deb') return arch
  if (format === 'pkg') {
    // pacman spells the same machines the way RPM does.
    if (arch === 'amd64') return 'x86_64'
    if (arch === 'arm64') return 'aarch64'
    return arch
  }
  if (arch === 'amd64') return 'x86_64'
  if (arch === 'arm64') return 'aarch64'
  return arch
}

/** Turn `--package format:arch:path` into one package request. */
function parsePackageSpec(spec) {
  const first = spec.indexOf(':')
  const second = spec.indexOf(':', first + 1)
  if (first < 0 || second < 0) {
    console.error(`--package must be format:arch:path, got ${spec}`)
    process.exit(2)
  }
  const rawFormat = spec.slice(0, first)
  const format = rawFormat === 'rpm-alt' ? 'rpm' : rawFormat
  return {
    format,
    arch: spec.slice(first + 1, second),
    path: spec.slice(second + 1),
    ...(rawFormat === 'rpm-alt' ? { variant: 'alt' } : {}),
  }
}

const requested = []
for (const spec of values.package ?? []) requested.push(parsePackageSpec(spec))
for (const format of ['deb', 'rpm', 'pkg', 'appimage']) {
  const file = values[format]
  if (file === undefined) continue
  const arch = normalizeArch(format, values.arch ?? DEFAULT_ARCH[format] ?? 'amd64')
  requested.push({ format, arch, path: file })
}
if (values['rpm-alt'] !== undefined) {
  // ALT's apt-rpm cannot resolve SONAME capability Requires: this second RPM names ALT packages.
  const arch = normalizeArch('rpm', values.arch ?? DEFAULT_ARCH.rpm ?? 'x86_64')
  requested.push({ format: 'rpm', arch, path: values['rpm-alt'], variant: 'alt' })
}
if (requested.length === 0) {
  console.error('nothing to sign: pass --deb, --rpm and/or --pkg (or explicit --package format:arch:path)')
  process.exit(2)
}

for (const request of requested) {
  if (!(request.format in EXTENSIONS)) {
    console.error(`unknown package format: ${request.format}`)
    process.exit(2)
  }
  const allowed = KNOWN_ARCHES[request.format]
  if (allowed !== undefined && !allowed.has(request.arch)) {
    console.error(`unsupported ${request.format} architecture: ${request.arch}`)
    process.exit(2)
  }
}

if (values.appimage !== undefined) {
  console.error('AppImage is not part of the signed channel yet; ship it as a plain release asset')
  process.exit(2)
}

// One signed manifest may carry both machine architectures: the updater selects by its own arch.

const notes = values['notes-file'] !== undefined
  ? (await readFile(values['notes-file'], 'utf8')).trim()
  : values.notes.trim()

const packages = []
for (const request of requested) {
  const bytes = await readFile(request.path)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const size = (await stat(request.path)).size
  const extension = EXTENSIONS[request.format]
  const assetName = request.format === 'deb' && values.name !== undefined
    ? values.name
    : request.variant === 'alt'
      ? `deepseek-harness-${values.release}-linux-alt-${request.arch}.${extension}`
      : `deepseek-harness-${values.release}-linux-${request.arch}.${extension}`
  if (!assetName.endsWith(`.${extension}`)) {
    console.error(`asset name does not end in .${extension}: ${assetName}`)
    process.exit(2)
  }
  packages.push({ format: request.format, arch: request.arch, assetName, source: request.path, size, sha256, variant: request.variant })
}

const legacyDeb = packages.find(entry => entry.format === 'deb')
const manifest = {
  schema: 1,
  release: values.release,
  upstreamVersion: values.upstream,
  channel: values.channel,
  publishedAt: new Date().toISOString(),
  notes,
  /* Legacy field: a Debian client released before multi-format manifests reads only this. */
  ...(legacyDeb === undefined
    ? {}
    : { deb: { name: legacyDeb.assetName, size: legacyDeb.size, sha256: legacyDeb.sha256 } }),
  packages: packages.map(entry => ({
    format: entry.format,
    arch: entry.arch,
    name: entry.assetName,
    size: entry.size,
    sha256: entry.sha256,
    ...(entry.variant === undefined ? {} : { variant: entry.variant }),
  })),
}
const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

const key = createPrivateKey(await readFile(values.key, 'utf8'))
const signature = sign(null, manifestBytes, key)

await mkdir(values.out, { recursive: true })
await writeFile(join(values.out, 'latest.json'), manifestBytes, { mode: 0o644 })
await writeFile(join(values.out, 'latest.json.sig'), `${signature.toString('base64')}\n`, { mode: 0o644 })
const checksums = []
for (const entry of packages) {
  await copyFile(entry.source, join(values.out, entry.assetName))
  checksums.push(`${entry.sha256}  ${entry.assetName}`)
  // A stable, version-free asset name gives users one permanent download URL
  // (/releases/latest/download/deepseek-harness-linux-amd64.deb) with a checksum beside it.
  const extension = EXTENSIONS[entry.format]
  const stableName = entry.variant === 'alt'
    ? `deepseek-harness-linux-alt-${entry.arch}.${extension}`
    : `deepseek-harness-linux-${entry.arch}.${extension}`
  await copyFile(entry.source, join(values.out, stableName))
  await writeFile(join(values.out, `${stableName}.sha256`), `${entry.sha256}  ${stableName}\n`, { mode: 0o644 })
  checksums.push(`${entry.sha256}  ${stableName}`)
}
await writeFile(join(values.out, 'SHA256SUMS'), `${checksums.join('\n')}\n`, { mode: 0o644 })

console.log(JSON.stringify({
  release: values.release,
  arch: [...new Set(requested.map(request => MACHINE_ARCH[request.arch] ?? request.arch))].join('+'),
  packages: packages.map(entry => ({ format: entry.format, name: entry.assetName, size: entry.size, variant: entry.variant })),
  out: values.out,
}, null, 2))
