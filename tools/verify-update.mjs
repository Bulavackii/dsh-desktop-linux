#!/usr/bin/env node
/**
 * Verify a signed update channel exactly as the desktop updater does.
 *
 * Confirms the detached Ed25519 signature over `latest.json`, then the size and SHA-256 of every
 * package it names (both the release-named and the stable version-free copy). Exits non-zero on the
 * first mismatch.
 *
 * Usage:
 *   node tools/verify-update.mjs --dir dist/update
 *   node tools/verify-update.mjs --dir dist/update --deb dist/artifacts/custom.deb
 *   node tools/verify-update.mjs --dir dist/update --pkg dist/artifacts/custom.pkg.tar.zst
 *   node tools/verify-update.mjs --dir out --pubkey test-public.pem   # tests with a throwaway key
 */
import { createHash, createPublicKey, verify } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { LINUX_UPDATE_PUBLIC_KEY } from '../keys/linux-update-public.mjs'

const { values } = parseArgs({
  options: {
    dir: { type: 'string', default: 'dist/update' },
    deb: { type: 'string' },
    rpm: { type: 'string' },
    pkg: { type: 'string' },
    pubkey: { type: 'string' },
  },
})

const manifestBytes = await readFile(join(values.dir, 'latest.json'))
const signature = Buffer.from((await readFile(join(values.dir, 'latest.json.sig'), 'utf8')).trim(), 'base64')
const key = values.pubkey === undefined
  ? createPublicKey(LINUX_UPDATE_PUBLIC_KEY)
  : createPublicKey(await readFile(values.pubkey, 'utf8'))
if (!verify(null, manifestBytes, key, signature)) {
  console.error('FAIL: manifest signature does not verify')
  process.exit(1)
}

const manifest = JSON.parse(manifestBytes.toString('utf8'))
if (manifest.schema !== 1 || typeof manifest.release !== 'string') {
  console.error('FAIL: manifest schema is invalid')
  process.exit(1)
}

/** Every package the manifest names, with the legacy single-deb manifest mapped onto the same shape. */
function manifestPackages(value) {
  if (Array.isArray(value.packages) && value.packages.length > 0) {
    return value.packages.map(entry => ({
      format: entry.format,
      name: entry.name,
      size: entry.size,
      sha256: entry.sha256,
    }))
  }
  if (value.deb !== undefined) {
    return [{ format: 'deb', name: value.deb.name, size: value.deb.size, sha256: value.deb.sha256 }]
  }
  return []
}

const packages = manifestPackages(manifest)
if (packages.length === 0) {
  console.error('FAIL: manifest names no packages')
  process.exit(1)
}

/** Resolve an explicit override for one format, if the caller passed it. */
function overrideFor(format) {
  if (format === 'deb' && values.deb !== undefined) return values.deb
  if (format === 'rpm' && values.rpm !== undefined) return values.rpm
  if (format === 'pkg' && values.pkg !== undefined) return values.pkg
  return undefined
}

const verified = []
for (const entry of packages) {
  const packagePath = overrideFor(entry.format) ?? join(values.dir, entry.name)
  const bytes = await readFile(packagePath).catch(() => null)
  if (bytes === null) {
    console.error(`FAIL: ${entry.format} package is missing: ${packagePath}`)
    process.exit(1)
  }
  if (bytes.byteLength !== entry.size) {
    console.error(`FAIL: ${entry.format} size mismatch (${bytes.byteLength} != ${entry.size})`)
    process.exit(1)
  }
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (digest !== entry.sha256) {
    console.error(`FAIL: ${entry.format} sha256 mismatch (${digest})`)
    process.exit(1)
  }
  const info = await stat(packagePath)
  verified.push(`${entry.format}/${entry.name} ${info.size} bytes ${digest}`)
}

console.log(`OK ${manifest.release} (${packages.map(entry => entry.format).join(' + ')})`)
for (const line of verified) console.log(`  ${line}`)
