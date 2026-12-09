#!/usr/bin/env node
/**
 * Sign one built .deb into the Linux update channel.
 *
 * Writes a canonical `latest.json` manifest, its detached Ed25519 `latest.json.sig`, and a
 * release-named copy of the package. The updater verifies the signature over the exact manifest
 * bytes and then the SHA-256/size of the package, so both files must be published unchanged.
 *
 * Usage:
 *   node tools/sign-release.mjs --deb dist/artifacts/foo.deb \
 *     --release 0.2.3-alpha.4-linux.2 --upstream 0.2.3-alpha.4 \
 *     --notes-file docs/release-notes/0.2.3-alpha.4-linux.2.md \
 *     --key secrets/linux-update-private.pem --out dist/update
 */
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    deb: { type: 'string' },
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

for (const required of ['deb', 'release', 'upstream', 'key', 'out']) {
  if (values[required] === undefined) {
    console.error(`missing --${required}`)
    process.exit(2)
  }
}

const debPath = values.deb
if (!debPath.endsWith('.deb')) {
  console.error('--deb must point at a .deb file')
  process.exit(2)
}

const notes = values['notes-file'] !== undefined
  ? (await readFile(values['notes-file'], 'utf8')).trim()
  : values.notes.trim()

const bytes = await readFile(debPath)
const sha256 = createHash('sha256').update(bytes).digest('hex')
const size = (await stat(debPath)).size
const assetName = values.name ?? `deepseek-harness-${values.release}-linux-amd64.deb`

const manifest = {
  schema: 1,
  release: values.release,
  upstreamVersion: values.upstream,
  channel: values.channel,
  publishedAt: new Date().toISOString(),
  notes,
  deb: { name: assetName, size, sha256 },
}
const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

const key = createPrivateKey(await readFile(values.key, 'utf8'))
const signature = sign(null, manifestBytes, key)

await mkdir(values.out, { recursive: true })
await writeFile(join(values.out, 'latest.json'), manifestBytes, { mode: 0o644 })
await writeFile(join(values.out, 'latest.json.sig'), `${signature.toString('base64')}\n`, { mode: 0o644 })
await copyFile(debPath, join(values.out, assetName))
// A stable, version-free asset name gives users one permanent download URL
// (/releases/latest/download/deepseek-harness-linux-amd64.deb) with a checksum beside it.
if (assetName.includes('amd64')) {
  const stableName = 'deepseek-harness-linux-amd64.deb'
  await copyFile(debPath, join(values.out, stableName))
  await writeFile(join(values.out, `${stableName}.sha256`), `${sha256}  ${stableName}\n`, { mode: 0o644 })
}
await writeFile(join(values.out, 'SHA256SUMS'), `${sha256}  ${assetName}\n`, { mode: 0o644 })

console.log(JSON.stringify({ release: values.release, assetName, size, sha256, out: values.out }, null, 2))
