/**
 * Package selection for the signed Linux update channel.
 *
 * The channel used to carry a single Debian package. With RPM distributions (RED OS, ALT Linux,
 * ROSA), Russian Debian derivatives (Astra Linux) and Arch Linux in the support matrix, one release
 * ships several artifacts and the application must pick the one for the machine it runs on:
 *
 * - `format` is the package family the OS installs, not the extension of some file;
 * - `arch` is the package architecture name that family uses (`amd64`/`arm64` for Debian, while
 *   RPM distributions and pacman spell the same machines `x86_64`/`aarch64`);
 * - the legacy top-level `deb` object stays in the manifest so an already installed release keeps
 *   updating against new manifests.
 *
 * Everything in this module is pure: no Electron, no filesystem. That makes the selection rules
 * testable with `node --test overlay/test/linux-update-packages.test.mjs` on any platform, which is
 * what the release pipeline runs before signing a manifest.
 */

/** Package families the update channel can install. */
export type PackageFormat = 'deb' | 'rpm' | 'pkg'

/** One signed package entry. */
export interface ReleasePackage {
  readonly format: PackageFormat
  readonly arch: string
  readonly name: string
  readonly size: number
  readonly sha256: string
  readonly url?: string
  /** ALT Linux gets its own RPM because its apt-rpm cannot resolve capability Requires. */
  readonly variant?: 'alt'
}

/** Package family detected for the running machine. */
export type DetectedFamily = PackageFormat | 'unknown'

/** Distributions whose rpm package manager cannot resolve SONAME capability Requires. */
const ALT_DISTRO_IDS = new Set(['alt', 'altlinux', 'alt-linux'])

const DEB_ARCHES = new Set(['amd64', 'arm64', 'i386'])
const RPM_ARCHES = new Set(['x86_64', 'aarch64', 'i686'])
const PKG_ARCHES = new Set(['x86_64', 'aarch64'])

/** Package architectures per family and the file extension each family installs. */
const PACKAGE_ARCHES = { deb: DEB_ARCHES, rpm: RPM_ARCHES, pkg: PKG_ARCHES }
const PACKAGE_EXTENSIONS = { deb: '.deb', rpm: '.rpm', pkg: '.pkg.tar.zst' }

/** Debian architecture for a Node.js `process.arch` value. */
export function debArchFor(nodeArch: string): string {
  if (nodeArch === 'x64') return 'amd64'
  if (nodeArch === 'arm64') return 'arm64'
  if (nodeArch === 'ia32') return 'i386'
  return nodeArch
}

/** RPM architecture for a Node.js `process.arch` value. */
export function rpmArchFor(nodeArch: string): string {
  if (nodeArch === 'x64') return 'x86_64'
  if (nodeArch === 'arm64') return 'aarch64'
  if (nodeArch === 'ia32') return 'i686'
  return nodeArch
}

/** Architecture name one format uses for a Node.js `process.arch` value. */
export function archFor(format: PackageFormat, nodeArch: string): string {
  return format === 'deb' ? debArchFor(nodeArch) : rpmArchFor(nodeArch)
}

/** Parse the `packages` array of a manifest; throws a user-safe error on schema drift. */
export function parsePackages(value: unknown): ReleasePackage[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('manifest: invalid package list')
  const packages: ReleasePackage[] = []
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error('manifest: invalid package entry')
    }
    const record = entry as Record<string, unknown>
    const format = record.format
    if (format !== 'deb' && format !== 'rpm' && format !== 'pkg') {
      throw new Error('manifest: invalid package format')
    }
    const { arch, name, size, sha256, url, variant } = record
    if (variant !== undefined && (variant !== 'alt' || format !== 'rpm')) {
      throw new Error('manifest: invalid package variant')
    }
    if (typeof arch !== 'string' || !PACKAGE_ARCHES[format].has(arch)) {
      throw new Error('manifest: invalid package architecture')
    }
    if (typeof name !== 'string' || name.length === 0 || name.includes('/') || name.includes('\\')) {
      throw new Error('manifest: invalid package name')
    }
    const extension = PACKAGE_EXTENSIONS[format]
    if (!name.endsWith(extension)) throw new Error('manifest: invalid package name')
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0) {
      throw new Error('manifest: invalid package size')
    }
    if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(sha256)) {
      throw new Error('manifest: invalid checksum')
    }
    if (url !== undefined && typeof url !== 'string') throw new Error('manifest: invalid package URL')
    packages.push({
      format,
      arch,
      name,
      size,
      sha256,
      ...(typeof url === 'string' ? { url } : {}),
      ...(variant === 'alt' ? { variant } : {}),
    })
  }
  return packages
}

/**
 * Pick the package for one family and architecture.
 *
 * Returning `undefined` is the honest answer when a release has no artifact for this machine; the
 * caller shows "no package for your platform" instead of downloading something that cannot install.
 */
export function selectPackage(
  packages: readonly ReleasePackage[],
  family: DetectedFamily,
  nodeArch: string,
  distroId?: string,
): ReleasePackage | undefined {
  if (family === 'unknown') return undefined
  const wanted = archFor(family, nodeArch)
  const candidates = packages.filter(entry => entry.format === family && entry.arch === wanted)
  if (family === 'rpm' && distroId !== undefined && ALT_DISTRO_IDS.has(distroId.toLowerCase())) {
    return candidates.find(entry => entry.variant === 'alt') ?? candidates.find(entry => entry.variant === undefined)
  }
  return candidates.find(entry => entry.variant === undefined) ?? candidates[0]
}

/** Parse an os-release document into its identity fields. */
export function parseOsRelease(text: string): { id: string; idLike: string[]; name: string } {
  const values = new Map<string, string>()
  for (const line of text.split(/\r?\n/u)) {
    const match = /^([A-Za-z0-9_]+)=(.*)$/u.exec(line)
    if (match === null) continue
    let value = match[2]?.trim() ?? ''
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1)
    }
    values.set(match[1] ?? '', value)
  }
  const id = (values.get('ID') ?? '').toLowerCase()
  const idLike = (values.get('ID_LIKE') ?? '')
    .toLowerCase()
    .split(/\s+/u)
    .filter(Boolean)
  return { id, idLike, name: values.get('PRETTY_NAME') ?? values.get('NAME') ?? id }
}

/** Distribution families that install Debian packages. */
const DEB_FAMILY_IDS = new Set([
  'debian',
  'ubuntu',
  'astra',
  'mos',
  'moses',
  'linuxmint',
  'pop',
  'parrot',
  'kali',
  'astra-linux',
])

/** Distribution families that install RPM packages. */
const RPM_FAMILY_IDS = new Set([
  'rhel',
  'redhat',
  'redos',
  'red-os',
  'fedora',
  'centos',
  'almalinux',
  'rocky',
  'ol',
  'altlinux',
  'alt',
  'rosa',
  'opensuse',
  'opensuse-leap',
  'opensuse-tumbleweed',
  'suse',
  'basalt',
  'mos-rpm',
])

/** Arch Linux and its derivatives install pacman packages. */
const ARCH_FAMILY_IDS = new Set([
  'arch',
  'archlinux',
  'manjaro',
  'endeavouros',
  'garuda',
  'artix',
  'cachyos',
  'arcolinux',
])

/** Distribution ID from os-release, lower-cased (used to pick the ALT rpm variant). */
export function distroIdFromOsRelease(text: string): string {
  return parseOsRelease(text).id
}

/**
 * Detect the package family from an os-release document.
 *
 * `ID_LIKE` wins over the primary `ID` because derivatives describe their base there, while known
 * Russian distributions also appear in the primary-ID lists for releases that omit `ID_LIKE`.
 */
export function familyFromOsRelease(text: string): DetectedFamily {
  const { id, idLike } = parseOsRelease(text)
  for (const token of [...idLike, id]) {
    if (DEB_FAMILY_IDS.has(token)) return 'deb'
    if (RPM_FAMILY_IDS.has(token)) return 'rpm'
    if (ARCH_FAMILY_IDS.has(token)) return 'pkg'
  }
  return 'unknown'
}

/** Absolute paths of package manager binaries that decide the family as a last resort. */
export const FAMILY_PROBES: ReadonlyArray<{ readonly family: PackageFormat; readonly paths: readonly string[] }> = [
  { family: 'deb', paths: ['/usr/bin/dpkg', '/usr/bin/apt-get'] },
  { family: 'rpm', paths: ['/usr/bin/rpm', '/usr/bin/dnf', '/usr/bin/yum'] },
  { family: 'pkg', paths: ['/usr/bin/pacman'] },
]

/** Command candidates that install one downloaded package, most specific first. */
export function installCommands(
  family: PackageFormat,
  path: string,
  commandExists: (command: string) => boolean,
): string[][] {
  if (family === 'deb') {
    return [['apt-get', 'install', '-y', '--reinstall', '--allow-downgrades', path]]
  }
  if (family === 'pkg') {
    // `pacman -U` installs a local archive and upgrades the same package name in place. The bytes
    // were verified against the signed manifest, so no separate signature gate is involved here.
    return [['pacman', '-U', '--noconfirm', path]].filter(candidate => commandExists(candidate[0] ?? ''))
  }
  const candidates: string[][] = [
    // The RPM version tracks the upstream application version, so consecutive Linux releases have
    // the same NEVRA. A plain `dnf install` would be a no-op; reinstall/--replacepkgs force the swap.
    ['dnf', 'reinstall', '-y', '--nogpgcheck', path],
    ['yum', 'reinstall', '-y', '--nogpgcheck', path],
    ['apt-get', 'install', '-y', '--reinstall', path],
    ['rpm', '-Uvh', '--replacepkgs', '--oldpackage', path],
  ]
  return candidates.filter(candidate => commandExists(candidate[0] ?? ''))
}
