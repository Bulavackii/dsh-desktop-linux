#!/usr/bin/env node
/**
 * Verify a signed update channel exactly as the desktop updater does.
 *
 * Confirms the detached Ed25519 signature over `latest.json`, then the size and SHA-256 of the
 * package it names. Exits non-zero on the first mismatch.
 *
 * Usage:
 *   node tools/verify-update.mjs --dir dist/update --pubkey secrets/linux-update-public.pem
 *   node tools/verify-update.mjs --dir dist/update --deb dist/artifacts/custom.deb --pubkey ...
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
  },
})

const manifestBytes = await readFile(join(values.dir, 'latest.json'))
const signature = Buffer.from((await readFile(join(values.dir, 'latest.json.sig'), 'utf8')).trim(), 'base64')
const key = createPublicKey(LINUX_UPDATE_PUBLIC_KEY)
if (!verify(null, manifestBytes, key, signature)) {
  console.error('FAIL: manifest signature does not verify')
  process.exit(1)
}

const manifest = JSON.parse(manifestBytes.toString('utf8'))
if (manifest.schema !== 1 || typeof manifest.release !== 'string' || !manifest.deb) {
  console.error('FAIL: manifest schema is invalid')
  process.exit(1)
}

const debPath = values.deb ?? join(values.dir, manifest.deb.name)
const bytes = await readFile(debPath)
if (bytes.byteLength !== manifest.deb.size) {
  console.error(`FAIL: size mismatch (${bytes.byteLength} != ${manifest.deb.size})`)
  process.exit(1)
}
const digest = createHash('sha256').update(bytes).digest('hex')
if (digest !== manifest.deb.sha256) {
  console.error(`FAIL: sha256 mismatch (${digest})`)
  process.exit(1)
}
const info = await stat(debPath)
console.log(`OK ${manifest.release} ${manifest.deb.name} ${info.size} bytes ${digest}`)
