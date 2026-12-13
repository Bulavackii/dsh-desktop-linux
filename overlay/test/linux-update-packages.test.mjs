/**
 * Unit tests for the pure package-selection rules of the signed Linux update channel.
 *
 * The file under test is TypeScript, but it contains only erasable syntax, so Node 24 runs it
 * directly with type stripping. Run from the repository root:
 *
 *   node --test overlay/test/linux-update-packages.test.mjs
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  archFor,
  debArchFor,
  familyFromOsRelease,
  installCommands,
  parseOsRelease,
  parsePackages,
  rpmArchFor,
  selectPackage,
} from '../files/apps/desktop/src/linux-update-packages.ts'

const sha = 'a'.repeat(64)

/** A full package entry with overridable fields. */
function pkg(overrides = {}) {
  return { format: 'deb', arch: 'amd64', name: 'dsh.deb', size: 10, sha256: sha, ...overrides }
}

test('parseOsRelease reads quoted and unquoted fields', () => {
  const text = [
    'NAME="Astra Linux Special Edition"',
    'ID=astra',
    'ID_LIKE="debian ubuntu"',
    'PRETTY_NAME="Astra Linux SE 1.8"',
  ].join('\n')
  assert.deepEqual(parseOsRelease(text), {
    id: 'astra',
    idLike: ['debian', 'ubuntu'],
    name: 'Astra Linux SE 1.8',
  })
})

test('familyFromOsRelease recognises Debian, Ubuntu and Russian Debian derivatives', () => {
  assert.equal(familyFromOsRelease('ID=debian\n'), 'deb')
  assert.equal(familyFromOsRelease('ID=ubuntu\nID_LIKE=debian\n'), 'deb')
  assert.equal(familyFromOsRelease('ID=astra\n'), 'deb')
  assert.equal(familyFromOsRelease('ID=astra\nID_LIKE=debian\n'), 'deb')
})

test('familyFromOsRelease recognises RPM distributions', () => {
  assert.equal(familyFromOsRelease('ID=fedora\n'), 'rpm')
  assert.equal(familyFromOsRelease('ID=redos\nID_LIKE="rhel fedora"\n'), 'rpm')
  assert.equal(familyFromOsRelease('ID=altlinux\n'), 'rpm')
  assert.equal(familyFromOsRelease('ID=rosa\nID_LIKE=fedora\n'), 'rpm')
  assert.equal(familyFromOsRelease('ID="opensuse-leap"\n'), 'rpm')
})

test('familyFromOsRelease recognises Arch Linux and its derivatives', () => {
  assert.equal(familyFromOsRelease('NAME="Arch Linux"\nID=arch\n'), 'pkg')
  assert.equal(familyFromOsRelease('ID=manjaro\nID_LIKE=arch\n'), 'pkg')
  assert.equal(familyFromOsRelease('ID=endeavouros\nID_LIKE="arch"\n'), 'pkg')
  assert.equal(familyFromOsRelease('ID=cachyos\n'), 'pkg')
})

test('familyFromOsRelease leaves unknown distributions unknown', () => {
  assert.equal(familyFromOsRelease('ID=alpine\n'), 'unknown')
  assert.equal(familyFromOsRelease(''), 'unknown')
  assert.equal(familyFromOsRelease('NAME="no id here"\n'), 'unknown')
})

test('architecture names follow each package family', () => {
  assert.equal(debArchFor('x64'), 'amd64')
  assert.equal(debArchFor('arm64'), 'arm64')
  assert.equal(rpmArchFor('x64'), 'x86_64')
  assert.equal(rpmArchFor('arm64'), 'aarch64')
  assert.equal(archFor('deb', 'arm64'), 'arm64')
  assert.equal(archFor('rpm', 'arm64'), 'aarch64')
  assert.equal(archFor('pkg', 'x64'), 'x86_64')
  assert.equal(archFor('pkg', 'arm64'), 'aarch64')
})

test('parsePackages accepts a valid mixed list', () => {
  const packages = parsePackages([
    pkg(),
    pkg({ format: 'rpm', arch: 'x86_64', name: 'dsh.rpm' }),
    pkg({ format: 'pkg', arch: 'x86_64', name: 'dsh.pkg.tar.zst' }),
  ])
  assert.equal(packages.length, 3)
  assert.equal(packages[1].format, 'rpm')
  assert.equal(packages[2].format, 'pkg')
})

test('parsePackages rejects bad entries', () => {
  assert.deepEqual(parsePackages(undefined), [])
  assert.throws(() => parsePackages({}), /invalid package list/u)
  assert.throws(() => parsePackages([pkg({ format: 'appimage' })]), /invalid package format/u)
  assert.throws(() => parsePackages([pkg({ arch: 'x86_64' })]), /invalid package architecture/u)
  assert.throws(() => parsePackages([pkg({ format: 'pkg', arch: 'amd64', name: 'dsh.pkg.tar.zst' })]), /invalid package architecture/u)
  assert.throws(() => parsePackages([pkg({ name: 'dsh.rpm' })]), /invalid package name/u)
  assert.throws(() => parsePackages([pkg({ name: '../dsh.deb' })]), /invalid package name/u)
  assert.throws(() => parsePackages([pkg({ format: 'pkg', arch: 'x86_64', name: 'dsh.pkg' })]), /invalid package name/u)
  assert.throws(() => parsePackages([pkg({ size: 0 })]), /invalid package size/u)
  assert.throws(() => parsePackages([pkg({ sha256: 'zz' })]), /invalid checksum/u)
})

test('selectPackage matches the family and the architecture of the machine', () => {
  const packages = [
    pkg(),
    pkg({ format: 'rpm', arch: 'x86_64', name: 'dsh.rpm' }),
    pkg({ format: 'pkg', arch: 'x86_64', name: 'dsh.pkg.tar.zst' }),
    pkg({ arch: 'arm64', name: 'dsh-arm64.deb' }),
    pkg({ format: 'pkg', arch: 'aarch64', name: 'dsh-arm64.pkg.tar.zst' }),
  ]
  assert.equal(selectPackage(packages, 'deb', 'x64').name, 'dsh.deb')
  assert.equal(selectPackage(packages, 'rpm', 'x64').name, 'dsh.rpm')
  assert.equal(selectPackage(packages, 'pkg', 'x64').name, 'dsh.pkg.tar.zst')
  assert.equal(selectPackage(packages, 'deb', 'arm64').name, 'dsh-arm64.deb')
  assert.equal(selectPackage(packages, 'pkg', 'arm64').name, 'dsh-arm64.pkg.tar.zst')
  assert.equal(selectPackage(packages, 'rpm', 'arm64'), undefined)
  assert.equal(selectPackage(packages, 'unknown', 'x64'), undefined)
})

test('ALT gets its own rpm variant while EL/Fedora keep the capability rpm', () => {
  const variantPackages = [
    pkg({ format: 'rpm', arch: 'x86_64', name: 'dsh.rpm' }),
    pkg({ format: 'rpm', arch: 'x86_64', name: 'dsh-alt.rpm', variant: 'alt' }),
  ]
  const parsed = parsePackages(variantPackages)
  assert.equal(parsed.find(entry => entry.variant === 'alt')?.name, 'dsh-alt.rpm')
  assert.equal(selectPackage(parsed, 'rpm', 'x64', 'alt').name, 'dsh-alt.rpm')
  assert.equal(selectPackage(parsed, 'rpm', 'x64', 'altlinux').name, 'dsh-alt.rpm')
  assert.equal(selectPackage(parsed, 'rpm', 'x64', 'fedora').name, 'dsh.rpm')
  assert.equal(selectPackage(parsed, 'rpm', 'x64').name, 'dsh.rpm')
  assert.throws(() => parsePackages([pkg({ variant: 'alt' })]), /invalid package variant/u)
})

test('installCommands uses apt on Debian, prefers dnf on RPM systems and pacman on Arch', () => {
  const exists = command => ['dnf', 'rpm', 'pacman'].includes(command)
  assert.deepEqual(installCommands('deb', '/tmp/p.deb', exists), [
    ['apt-get', 'install', '-y', '--reinstall', '--allow-downgrades', '/tmp/p.deb'],
  ])
  assert.deepEqual(installCommands('rpm', '/tmp/p.rpm', exists), [
    ['dnf', 'reinstall', '-y', '--nogpgcheck', '/tmp/p.rpm'],
    ['rpm', '-Uvh', '--replacepkgs', '--oldpackage', '/tmp/p.rpm'],
  ])
  assert.deepEqual(installCommands('pkg', '/tmp/p.pkg.tar.zst', exists), [
    ['pacman', '-U', '--noconfirm', '/tmp/p.pkg.tar.zst'],
  ])
  assert.deepEqual(installCommands('pkg', '/tmp/p.pkg.tar.zst', () => false), [])
})
