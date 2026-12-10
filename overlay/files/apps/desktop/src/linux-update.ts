/**
 * Signed in-app updates for the Linux packages (.deb on Debian/Ubuntu/Astra, .rpm on RED OS/ALT/ROSA).
 *
 * The official updater covers Windows and macOS only: a Linux artifact carries no update feed,
 * no embedded policy channel and no electron-updater platform integration. This module adds a
 * Linux channel with the same security properties as the built-in one:
 *
 * - releases are described by a Ed25519-signed JSON manifest whose signature covers the manifest
 *   bytes; a manifest that does not verify is rejected before any field is used;
 * - the downloaded package must match the size and SHA-256 pinned by the signed manifest, and the
 *   manifest itself selects the artifact for the running distribution family and architecture;
 * - installation is explicit, never silent: the user confirms, and the package manager runs
 *   through PolicyKit (`pkexec apt-get install`) with an absolute file path and no shell;
 * - feeds must be HTTPS (or a local `file:` directory for air-gapped machines); plain HTTP is
 *   rejected so a network attacker cannot substitute a manifest for a different signed release.
 *
 * The feed is configurable through `/etc/dsh-desktop/update.json`,
 * `~/.config/dsh-desktop/update.json`, `$XDG_CONFIG_HOME/dsh-desktop/update.json` or
 * `$DSH_DESKTOP_LINUX_UPDATE_CONFIG`. The default source is the project's GitHub Releases page.
 */
import { spawn } from 'node:child_process'
import { createHash, createPublicKey, verify as verifyEd25519 } from 'node:crypto'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { chmod, copyFile, mkdir, mkdtemp, open, readFile, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, Notification, shell, type MessageBoxOptions } from 'electron'
import { gt, valid } from 'semver'
import { LINUX_UPDATE_CURRENT_RELEASE, LINUX_UPDATE_PUBLIC_KEY } from './linux-update-key.ts'
import {
  FAMILY_PROBES,
  distroIdFromOsRelease,
  familyFromOsRelease,
  installCommands,
  parsePackages,
  selectPackage,
  type DetectedFamily,
  type ReleasePackage,
} from './linux-update-packages.ts'

const DEFAULT_GITHUB_OWNER = 'Bulavackii'
const DEFAULT_GITHUB_REPO = 'dsh-desktop-linux'
const MAX_MANIFEST_BYTES = 1024 * 1024
const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024
const OS_RELEASE_FILE = '/etc/os-release'
const USER_AGENT = `dsh-desktop-linux/${app.getVersion()}`
const DISABLE_ENV = 'DSH_DESKTOP_LINUX_UPDATE_DISABLE'
const CONFIG_ENV = 'DSH_DESKTOP_LINUX_UPDATE_CONFIG'
const FEED_ENV = 'DSH_DESKTOP_LINUX_UPDATE_FEED'
const TOKEN_ENV = 'DSH_DESKTOP_LINUX_UPDATE_TOKEN'

/** One GitHub Releases source; `token` is optional and only needed for private repositories. */
interface GitHubSource {
  readonly kind: 'github'
  readonly owner: string
  readonly repo: string
  readonly token?: string
}

/** One static feed URL; `file:` URLs address an air-gapped directory. */
interface UrlSource {
  readonly kind: 'url'
  readonly url: string
  readonly token?: string
}

/** Where the signed manifest and the packages live. */
type UpdateSource = GitHubSource | UrlSource

/** A validated local feed configuration. */
interface UpdateConfig {
  readonly source: UpdateSource
  readonly channel: string
  readonly autoCheck: boolean
  readonly intervalHours: number
}

/** The signed release manifest written by `tools/sign-release.mjs`. */
interface ReleaseManifest {
  readonly schema: 1
  readonly release: string
  readonly upstreamVersion: string
  readonly channel: string
  readonly publishedAt: string
  readonly notes: string
  /**
   * Legacy single-package field. It stays in every manifest that ships a Debian package so a
   * client installed before multi-format releases keeps updating; new code reads `packages`.
   */
  readonly deb?: {
    readonly name: string
    readonly size: number
    readonly sha256: string
    readonly url?: string
  }
  /** Every package this release ships, at least one entry. */
  readonly packages: readonly ReleasePackage[]
}

/** A manifest that passed signature validation, plus the package chosen for this machine. */
interface ResolvedUpdate {
  readonly manifest: ReleaseManifest
  readonly package: ReleasePackage
  readonly packageUrl: string
  readonly packageHeaders: Record<string, string>
}

/** Resolved state used by dialogs and notifications. */
interface AvailableUpdate {
  readonly release: string
  readonly upstreamVersion: string
  readonly notes: string
  readonly stub: ResolvedUpdate
}

/** Localized user-visible copy for the updater's dialogs. */
interface UpdateMessages {
  readonly title: string
  readonly checking: string
  readonly current: string
  readonly currentDetail: string
  readonly available: string
  readonly availableDetail: string
  readonly download: string
  readonly later: string
  readonly downloading: string
  readonly install: string
  readonly installTitle: string
  readonly installDetail: string
  readonly installNow: string
  readonly installed: string
  readonly restartDetail: string
  readonly failed: string
  readonly failedDetail: string
  readonly notConfigured: string
  readonly notConfiguredDetail: string
  readonly openConfig: string
  readonly configSaved: string
  readonly superseded: string
  readonly notesTitle: string
}

const MESSAGES_EN: UpdateMessages = {
  title: 'Check for Updates',
  checking: 'Checking for updates…',
  current: 'You are up to date',
  currentDetail: 'Installed release: {release}',
  available: 'Update available: {release}',
  availableDetail: 'Upstream version {upstream}. {notes}',
  download: 'Download and install',
  later: 'Later',
  downloading: 'Downloading update…',
  install: 'Install update',
  installTitle: 'Update downloaded',
  installDetail: 'The package is verified. Installing replaces the current application and asks for your system password.',
  installNow: 'Install and restart',
  installed: 'Update installed',
  restartDetail: 'The application will restart now.',
  failed: 'Update failed',
  failedDetail: '{detail}',
  notConfigured: 'Updates are not configured',
  notConfiguredDetail:
    'No update feed is configured. Create {path} with a GitHub source or a signed feed URL, then check again.',
  openConfig: 'Open configuration',
  configSaved: 'Configuration file created',
  superseded: 'This update is no longer the current release; check again.',
  notesTitle: 'Release notes',
}

const MESSAGES_RU: UpdateMessages = {
  title: 'Проверить обновления',
  checking: 'Проверяю обновления…',
  current: 'Обновлений нет',
  currentDetail: 'Установленный выпуск: {release}',
  available: 'Доступно обновление: {release}',
  availableDetail: 'Версия ядра {upstream}. {notes}',
  download: 'Скачать и установить',
  later: 'Позже',
  downloading: 'Скачиваю обновление…',
  install: 'Установить обновление',
  installTitle: 'Обновление скачано',
  installDetail: 'Пакет проверен. Установка заменит текущее приложение и запросит системный пароль.',
  installNow: 'Установить и перезапустить',
  installed: 'Обновление установлено',
  restartDetail: 'Приложение сейчас перезапустится.',
  failed: 'Не удалось обновить',
  failedDetail: '{detail}',
  notConfigured: 'Обновления не настроены',
  notConfiguredDetail:
    'Источник обновлений не задан. Создайте {path} с GitHub-источником или ссылкой на подписанный манифест и проверьте снова.',
  openConfig: 'Открыть настройки',
  configSaved: 'Файл настроек создан',
  superseded: 'Это обновление уже не актуально; проверьте ещё раз.',
  notesTitle: 'Что нового',
}

/** Build a localized message table; unsupported locales fall back to English. */
function updateMessages(localeId: string): UpdateMessages {
  const id = localeId.toLowerCase()
  return id.startsWith('ru') ? MESSAGES_RU : MESSAGES_EN
}

/** Substitute `{name}` placeholders without evaluating anything. */
function format(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/gu, (_match, name: string) => values[name] ?? '')
}

/** A narrow JSON object check for values that arrive from a feed. */
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Validate one parsed manifest; throws a user-safe error on schema drift. */
function parseManifest(value: unknown): ReleaseManifest {
  if (!record(value) || value.schema !== 1) throw new Error('manifest: unsupported schema')
  const { release, upstreamVersion, channel, publishedAt, notes, deb } = value
  if (typeof release !== 'string' || valid(release) === null) throw new Error('manifest: invalid release')
  if (typeof upstreamVersion !== 'string') throw new Error('manifest: invalid upstream version')
  if (typeof channel !== 'string') throw new Error('manifest: invalid channel')
  if (typeof publishedAt !== 'string') throw new Error('manifest: invalid publication time')
  if (typeof notes !== 'string') throw new Error('manifest: invalid notes')
  const packages = parsePackages(value.packages)
  let legacyDeb: ReleaseManifest['deb']
  if (record(deb)) {
    const { name, size, sha256, url } = deb
    if (typeof name !== 'string' || !name.endsWith('.deb') || basename(name) !== name) {
      throw new Error('manifest: invalid package name')
    }
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0 || size > MAX_PACKAGE_BYTES) {
      throw new Error('manifest: invalid package size')
    }
    if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(sha256)) throw new Error('manifest: invalid checksum')
    if (url !== undefined && typeof url !== 'string') throw new Error('manifest: invalid package URL')
    legacyDeb = { name, size, sha256, ...(typeof url === 'string' ? { url } : {}) }
  }
  for (const entry of packages) {
    if (entry.size > MAX_PACKAGE_BYTES) throw new Error('manifest: invalid package size')
  }
  /* A manifest written before multi-format releases carries only the top-level `deb` object. */
  if (packages.length === 0 && legacyDeb !== undefined) {
    packages.push({
      format: 'deb',
      arch: 'amd64',
      name: legacyDeb.name,
      size: legacyDeb.size,
      sha256: legacyDeb.sha256,
      ...(legacyDeb.url === undefined ? {} : { url: legacyDeb.url }),
    })
  }
  if (packages.length === 0) throw new Error('manifest: missing package')
  return {
    schema: 1, release, upstreamVersion, channel, publishedAt, notes,
    ...(legacyDeb === undefined ? {} : { deb: legacyDeb }),
    packages,
  }
}

/** Validate one parsed configuration object. */
function parseConfig(value: unknown): UpdateConfig {
  if (!record(value)) throw new Error('config: expected an object')
  const channel = typeof value.channel === 'string' && value.channel !== '' ? value.channel : 'stable'
  const autoCheck = value.autoCheck !== false
  const intervalHours = typeof value.intervalHours === 'number' && Number.isFinite(value.intervalHours)
    && value.intervalHours >= 1 ? Math.min(value.intervalHours, 24 * 30) : 24
  const rawSource = value.source
  if (!record(rawSource)) throw new Error('config: missing source')
  if (rawSource.kind === 'github') {
    const { owner, repo, token } = rawSource
    if (typeof owner !== 'string' || !/^[A-Za-z0-9-]+$/u.test(owner)) throw new Error('config: invalid GitHub owner')
    if (typeof repo !== 'string' || !/^[A-Za-z0-9._-]+$/u.test(repo)) throw new Error('config: invalid GitHub repository')
    if (token !== undefined && typeof token !== 'string') throw new Error('config: invalid GitHub token')
    return { source: { kind: 'github', owner, repo, ...(typeof token === 'string' && token !== '' ? { token } : {}) },
      channel, autoCheck, intervalHours }
  }
  if (rawSource.kind === 'url') {
    const { url, token } = rawSource
    if (typeof url !== 'string') throw new Error('config: invalid feed URL')
    assertSafeFeedUrl(url)
    if (token !== undefined && typeof token !== 'string') throw new Error('config: invalid feed token')
    return { source: { kind: 'url', url, ...(typeof token === 'string' && token !== '' ? { token } : {}) },
      channel, autoCheck, intervalHours }
  }
  throw new Error('config: unknown source kind')
}

/** Reject non-HTTPS network feeds; local `file:` manifests remain valid for air-gapped installs. */
function assertSafeFeedUrl(url: string): void {
  const parsed = (() => { try { return new URL(url) } catch { return null } })()
  if (parsed === null) throw new Error('config: invalid feed URL')
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'file:') {
    throw new Error('config: only https and file feeds are allowed')
  }
}

/** Read the first existing configuration file, or `undefined` when none exists. */
async function readConfig(): Promise<{ config: UpdateConfig; path: string } | undefined> {
  if (process.env[DISABLE_ENV] === '1') return undefined
  const candidates = [
    process.env[CONFIG_ENV],
    join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'dsh-desktop', 'update.json'),
    join(homedir(), '.config', 'dsh-desktop', 'update.json'),
    '/etc/dsh-desktop/update.json',
  ].filter((value): value is string => typeof value === 'string' && value !== '')
  for (const path of candidates) {
    let text: string
    try {
      text = await readFile(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw new Error(`config: cannot read ${path}`)
    }
    const parsed: unknown = JSON.parse(text)
    const config = parseConfig(parsed)
    const feed = process.env[FEED_ENV]
    if (typeof feed === 'string' && feed !== '') {
      assertSafeFeedUrl(feed)
      return { config: { ...config, source: { kind: 'url', url: feed } }, path }
    }
    return { config, path }
  }
  const feed = process.env[FEED_ENV]
  const token = process.env[TOKEN_ENV]
  if (typeof feed === 'string' && feed !== '') {
    assertSafeFeedUrl(feed)
    return { config: { source: { kind: 'url', url: feed, ...(typeof token === 'string' && token !== '' ? { token } : {}) },
      channel: 'stable', autoCheck: true, intervalHours: 24 }, path: '(environment)' }
  }
  return undefined
}

/** Path of the default user configuration, used by the "Open configuration" action. */
function defaultConfigPath(): string {
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'dsh-desktop', 'update.json')
}

/** Create a discoverable template configuration when the user asks for settings. */
async function ensureConfigTemplate(): Promise<string> {
  const path = defaultConfigPath()
  try {
    await readFile(path, 'utf8')
    return path
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFile(path, `${JSON.stringify({
    source: { kind: 'github', owner: DEFAULT_GITHUB_OWNER, repo: DEFAULT_GITHUB_REPO },
    channel: 'stable',
    autoCheck: true,
    intervalHours: 24,
  }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  await chmod(path, 0o600)
  return path
}

/** Fetch a bounded response body as bytes with a timeout. */
async function fetchBytes(url: string, headers: Record<string, string>, limit: number): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT, ...headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) throw new Error(`feed request failed: HTTP ${response.status}`)
  if (response.body === null) throw new Error('feed request failed: empty response')
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  try {
    for (;;) {
      const next = await reader.read()
      if (next.done) break
      const value = next.value
      total += value.byteLength
      if (total > limit) throw new Error('feed request failed: response too large')
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks)
}

/** Require a raw Ed25519 signature over the exact manifest bytes. */
function verifyManifest(manifestBytes: Buffer, signature: Buffer): void {
  if (!verifyEd25519(null, manifestBytes, createPublicKey(LINUX_UPDATE_PUBLIC_KEY), signature)) {
    throw new Error('release signature is invalid')
  }
}

/** Decode a detached signature file (base64, whitespace tolerated). */
function decodeSignature(text: string): Buffer {
  const compact = text.replace(/\s+/gu, '')
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(compact)) throw new Error('release signature is invalid')
  const signature = Buffer.from(compact, 'base64')
  if (signature.byteLength !== 64) throw new Error('release signature is invalid')
  return signature
}

/** GitHub request headers, with an optional token for private repositories. */
function githubHeaders(token: string | undefined): Record<string, string> {
  return {
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
  }
}

/** Resolve the newest release through the GitHub API. */
async function resolveGithub(source: GitHubSource): Promise<ResolvedUpdate> {
  const base = `https://api.github.com/repos/${source.owner}/${source.repo}`
  const headers = githubHeaders(source.token)
  const body: unknown = JSON.parse((await fetchBytes(`${base}/releases/latest`, headers, MAX_MANIFEST_BYTES)).toString('utf8'))
  const rawAssets: unknown = record(body) ? body.assets : undefined
  if (!Array.isArray(rawAssets)) throw new Error('release feed: unexpected GitHub response')
  const assets = rawAssets.filter((asset): asset is Record<string, unknown> => record(asset)
    && typeof asset.name === 'string' && typeof asset.url === 'string')
  const manifestAsset = assets.find(asset => asset.name === 'latest.json')
  const signatureAsset = assets.find(asset => asset.name === 'latest.json.sig')
  if (manifestAsset === undefined || signatureAsset === undefined) {
    throw new Error('release feed: latest.json or latest.json.sig is missing')
  }
  const assetHeaders = { ...githubHeaders(source.token), accept: 'application/octet-stream' }
  const manifestBytes = await fetchBytes(String(manifestAsset.url), assetHeaders, MAX_MANIFEST_BYTES)
  const signature = decodeSignature((await fetchBytes(String(signatureAsset.url), assetHeaders, 64 * 1024)).toString('utf8'))
  verifyManifest(manifestBytes, signature)
  const manifestValue: unknown = JSON.parse(manifestBytes.toString('utf8'))
  const manifest = parseManifest(manifestValue)
  // Releases also carry the raw build artifact beside the release-named copy; only the exact
  // package named by the signed manifest may be downloaded.
  const chosen = choosePackage(manifest)
  const packageAsset = assets.find(asset => asset.name === chosen.name)
  if (packageAsset === undefined) throw new Error('release feed: the package named by the manifest is missing')
  return { manifest, package: chosen, packageUrl: String(packageAsset.url), packageHeaders: assetHeaders }
}

/** Resolve a static signed feed, including relative package URLs beside the manifest. */
async function resolveUrlFeed(source: UrlSource): Promise<ResolvedUpdate> {
  const feedUrl = new URL(source.url)
  const auth = source.token === undefined ? {} : { authorization: `Bearer ${source.token}` }
  const read = (target: URL): Promise<Buffer> => {
    if (target.protocol === 'file:') return readFile(fileURLToPath(target))
    return fetchBytes(target.href, auth, MAX_MANIFEST_BYTES)
  }
  const manifestBytes = await read(feedUrl)
  const signatureUrl = new URL(feedUrl.href)
  signatureUrl.pathname = `${signatureUrl.pathname}.sig`
  const signature = decodeSignature((await read(signatureUrl)).toString('utf8'))
  verifyManifest(manifestBytes, signature)
  const manifestValue: unknown = JSON.parse(manifestBytes.toString('utf8'))
  const manifest = parseManifest(manifestValue)
  const chosen = choosePackage(manifest)
  let packageUrl: string
  if (chosen.url !== undefined) {
    packageUrl = new URL(chosen.url, feedUrl).href
  } else if (feedUrl.protocol === 'file:') {
    packageUrl = new URL(chosen.name, feedUrl).href
  } else {
    throw new Error('release feed: manifest has no package URL')
  }
  if (!/^https:/u.test(packageUrl) && !/^file:/u.test(packageUrl)) {
    throw new Error('release feed: package URL must be https or file')
  }
  return { manifest, package: chosen, packageUrl, packageHeaders: auth }
}

/** Download a verified package into a private temporary directory. */
async function downloadPackage(update: AvailableUpdate, onProgress: (fraction: number) => void): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-desktop-update-'))
  const chosen = update.stub.package
  const path = join(directory, chosen.name)
  if (update.stub.packageUrl.startsWith('file:')) {
    await copyFile(fileURLToPath(update.stub.packageUrl), path)
    const hash = createHash('sha256')
    let total = 0
    for await (const chunk of createReadStream(path)) {
      const value = chunk as Buffer
      total += value.byteLength
      hash.update(value)
    }
    if (total !== chosen.size) throw new Error('package download failed: size mismatch')
    if (hash.digest('hex') !== chosen.sha256) throw new Error('package checksum mismatch')
    return path
  }
  const handle = await open(path, 'w', 0o600)
  const hash = createHash('sha256')
  let total = 0
  try {
    const response = await fetch(update.stub.packageUrl, {
      headers: { 'user-agent': USER_AGENT, ...update.stub.packageHeaders },
      redirect: 'follow',
      signal: AbortSignal.timeout(30 * 60_000),
    })
    if (!response.ok || response.body === null) throw new Error(`package download failed: HTTP ${response.status}`)
    const reader = response.body.getReader()
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) break
        const value = next.value
        total += value.byteLength
        if (total > chosen.size) throw new Error('package download failed: size mismatch')
        hash.update(value)
        await handle.write(value)
        onProgress(Math.min(1, total / chosen.size))
      }
    } finally {
      reader.releaseLock()
    }
  } finally {
    await handle.close()
  }
  if (total !== chosen.size) throw new Error('package download failed: incomplete file')
  if (hash.digest('hex') !== chosen.sha256) throw new Error('package checksum mismatch')
  return path
}

/** Run one process without a shell and report its exit status. */
function run(command: string, args: readonly string[]): Promise<{ readonly code: number | null; readonly error?: string }> {
  return new Promise((resolveStatus) => {
    const child = spawn(command, [...args], { stdio: 'ignore' })
    child.on('error', (error: Error) => { resolveStatus({ code: null, error: error.message }) })
    child.on('close', (code: number | null) => { resolveStatus({ code }) })
  })
}

/** Install the downloaded package through PolicyKit; fall back to opening it in the package manager. */
async function installPackage(path: string): Promise<{ readonly ok: boolean; readonly detail: string }> {
  const family = detectPackageFamily()
  if (family === 'unknown') {
    return { ok: false, detail: `unsupported Linux distribution: no package manager for ${path}` }
  }
  // The Debian branch keeps --reinstall because the package version tracks the upstream application
  // version: consecutive Linux releases share it, and dpkg would otherwise consider the update a
  // no-op. --nogpgcheck on RPM branches is safe here: the bytes were verified against the signed
  // manifest above, and the packages themselves are unsigned community builds.
  const commands = installCommands(family, path, commandExists)
  if (commands.length === 0) {
    return { ok: false, detail: `no package manager found for ${family} packages` }
  }
  // PolicyKit is the supported path; `sudo -n` is a fallback for systems where the policy agent is
  // missing but passwordless sudo is configured (common on minimal server images used as desktops).
  const privilege = commandExists('pkexec') ? ['pkexec'] : commandExists('sudo') ? ['sudo', '-n'] : []
  if (privilege.length === 0) {
    return { ok: false, detail: 'pkexec (PolicyKit) and sudo are both unavailable, so the package cannot be installed automatically' }
  }
  let lastFailure = ''
  for (const [command, ...args] of commands) {
    const result = await run(privilege[0] ?? 'pkexec', [...privilege.slice(1), command ?? '', ...args])
    if (result.code === 0) return { ok: true, detail: '' }
    if (result.error !== undefined) return { ok: false, detail: `${privilege[0]} could not start: ${result.error}` }
    lastFailure = `${command} exited with status ${String(result.code)}`
  }
  return { ok: false, detail: lastFailure }
}

/** Resolve a command through PATH, mirroring what the package manager invocation needs. */
function commandExists(command: string): boolean {
  const pathValue = process.env.PATH ?? ''
  return pathValue.split(':').some(directory => {
    if (directory.length === 0) return false
    return existsSync(join(directory, command))
  })
}

/** Detect the package family of the running distribution, with binary probes as the last resort. */
function detectPackageFamily(): DetectedFamily {
  try {
    const family = familyFromOsRelease(readFileSync(OS_RELEASE_FILE, 'utf8'))
    if (family !== 'unknown') return family
  } catch {
    /* os-release is absent on a few images; binary probes below still decide. */
  }
  for (const probe of FAMILY_PROBES) {
    if (probe.paths.some(path => existsSync(path))) return probe.family
  }
  return 'unknown'
}

/** Choose the package this machine should download, or explain why none fits. */
function choosePackage(manifest: ReleaseManifest): ReleasePackage {
  const family = detectPackageFamily()
  let distroId: string | undefined
  try {
    distroId = distroIdFromOsRelease(readFileSync(OS_RELEASE_FILE, 'utf8'))
  } catch {
    /* os-release is optional; the generic rpm variant is the fallback. */
  }
  const chosen = selectPackage(manifest.packages, family, process.arch, distroId)
  if (chosen !== undefined) return chosen
  throw new Error(
    `release feed: no package for ${family} (${process.arch}); ` +
    `the release ships ${manifest.packages.map(entry => `${entry.format}/${entry.arch}`).join(', ')}`,
  )
}

/** Dependencies supplied by the desktop main process. */
export interface LinuxUpdaterDeps {
  readonly currentWindow: () => BrowserWindow | undefined
  readonly currentLocaleId: () => string
  readonly relaunch: () => void
  readonly isQuitting: () => boolean
  readonly userData: string
  readonly log?: (message: string) => void
}

/** The updater surface the desktop shell uses. */
export interface LinuxUpdater {
  /** Manual or automatic check; `manual` controls dialogs and failure visibility. */
  prompt(manual: boolean): Promise<void>
  /** Background check used by the power-resume hook. */
  checkInBackground(): void
  /** Schedule the first and subsequent background checks. */
  start(): void
  /** Clear timers on quit. */
  dispose(): void
}

/**
 * Create the Linux updater.
 * @param deps - desktop-owned window, locale, lifecycle and relaunch hooks.
 * @returns the updater.
 */
export function createLinuxUpdater(deps: LinuxUpdaterDeps): LinuxUpdater {
  let busy = false
  let disposed = false
  let timer: NodeJS.Timeout | undefined
  let notifiedRelease: string | undefined

  const log = (message: string): void => { deps.log?.(message) }
  const messages = (): UpdateMessages => updateMessages(deps.currentLocaleId())
  const window = (): BrowserWindow | undefined => {
    const current = deps.currentWindow()
    return current === undefined || current.isDestroyed() ? undefined : current
  }
  const show = async (options: MessageBoxOptions): Promise<number> => {
    const parent = window()
    const result = parent === undefined ? await dialog.showMessageBox(options) : await dialog.showMessageBox(parent, options)
    return result.response
  }
  const showError = async (messagesValue: UpdateMessages, detail: string): Promise<void> => {
    await show({
      type: 'error', title: messagesValue.failed,
      message: messagesValue.failed,
      detail: format(messagesValue.failedDetail, { detail }),
      buttons: [messagesValue.later], defaultId: 0, cancelId: 0,
    })
  }
  const showProgress = (text: string): void => {
    window()?.setProgressBar(2, { mode: 'indeterminate' })
    log(text)
  }
  const resetProgress = (): void => { window()?.setProgressBar(-1) }

  const check = async (): Promise<AvailableUpdate | null> => {
    const config = await readConfig()
    if (config === undefined) throw new Error('no update feed configured')
    const resolved = config.config.source.kind === 'github'
      ? await resolveGithub(config.config.source)
      : await resolveUrlFeed(config.config.source)
    if (resolved.manifest.channel !== config.config.channel) {
      throw new Error(`release feed: channel ${resolved.manifest.channel} does not match ${config.config.channel}`)
    }
    if (!gt(valid(resolved.manifest.release) ?? '0.0.0', valid(LINUX_UPDATE_CURRENT_RELEASE) ?? '0.0.0')) return null
    return {
      release: resolved.manifest.release,
      upstreamVersion: resolved.manifest.upstreamVersion,
      notes: resolved.manifest.notes,
      stub: resolved,
    }
  }

  const checkSilently = async (): Promise<AvailableUpdate | null> => {
    try {
      return await check()
    } catch (error) {
      log(`update check failed: ${error instanceof Error ? error.message : String(error)}`)
      return null
    }
  }

  const notify = (available: AvailableUpdate): void => {
    if (notifiedRelease === available.release) return
    notifiedRelease = available.release
    const table = messages()
    if (!Notification.isSupported()) return
    const notification = new Notification({
      title: format(table.available, { release: available.release }),
      body: available.notes.split('\n')[0] ?? '',
    })
    notification.on('click', () => { void prompt(true) })
    notification.show()
  }

  const install = async (path: string, table: UpdateMessages): Promise<void> => {
    const result = await installPackage(path)
    if (!result.ok) {
      const response = await show({
        type: 'error', title: table.failed, message: table.failed, detail: result.detail,
        buttons: ['Open folder', table.later], defaultId: 0, cancelId: 1,
      })
      if (response === 0) shell.showItemInFolder(path)
      return
    }
    await show({
      type: 'info', title: table.installed, message: table.installed,
      detail: table.restartDetail, buttons: ['OK'], defaultId: 0, cancelId: 0,
    })
    deps.relaunch()
  }

  const prompt = async (manual: boolean): Promise<void> => {
    if (busy || disposed || deps.isQuitting()) return
    log(manual ? 'update check requested' : 'update check opened')
    busy = true
    try {
      const table = messages()
      const available = await check()
      if (available === null) {
        if (manual) {
          await show({ type: 'info', title: table.title, message: table.current,
            detail: format(table.currentDetail, { release: LINUX_UPDATE_CURRENT_RELEASE }),
            buttons: ['OK'], defaultId: 0, cancelId: 0 })
        }
        return
      }
      const detail = [format(table.availableDetail, { upstream: available.upstreamVersion, notes: available.notes })]
        .filter(part => part !== '').join('\n\n')
      const decision = await show({
        type: 'info', title: table.title, message: format(table.available, { release: available.release }),
        detail, buttons: [table.download, table.later], defaultId: 0, cancelId: 1,
      })
      if (decision !== 0) return
      showProgress(table.downloading)
      let path: string
      try {
        path = await downloadPackage(available, fraction => {
          window()?.setProgressBar(fraction, { mode: 'normal' })
        })
      } finally {
        resetProgress()
      }
      const confirm = await show({
        type: 'info', title: table.installTitle, message: table.installTitle,
        detail: table.installDetail, buttons: [table.installNow, table.later], defaultId: 0, cancelId: 1,
      })
      if (confirm !== 0) return
      await install(path, table)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      log(`update failed: ${detail}`)
      if (manual) {
        const table = messages()
        if (detail === 'no update feed configured') {
          const path = await ensureConfigTemplate()
          const response = await show({
            type: 'info', title: table.notConfigured, message: table.notConfigured,
            detail: format(table.notConfiguredDetail, { path }), buttons: [table.openConfig, table.later],
            defaultId: 0, cancelId: 1,
          })
          if (response === 0) shell.showItemInFolder(path)
          return
        }
        await showError(table, detail)
      }
    } finally {
      busy = false
      resetProgress()
    }
  }

  const schedule = async (): Promise<void> => {
    if (disposed || deps.isQuitting()) return
    let hours = 6
    try {
      const configured = await readConfig()
      if (configured !== undefined) {
        if (!configured.config.autoCheck) return
        hours = configured.config.intervalHours
      }
    } catch (error) {
      log(`update schedule failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    timer = setTimeout(() => {
      void checkSilently().then(available => {
        if (available !== null) notify(available)
      }).finally(() => { void schedule() })
    }, hours * 60 * 60 * 1000)
  }

  return {
    prompt,
    checkInBackground(): void {
      if (busy || disposed || deps.isQuitting()) return
      void checkSilently().then(available => { if (available !== null) notify(available) })
    },
    start(): void {
      if (disposed) return
      timer = setTimeout(() => {
        void checkSilently().then(available => {
          if (available !== null) notify(available)
        }).finally(() => { void schedule() })
      }, 30_000)
    },
    dispose(): void {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
    },
  }
}
