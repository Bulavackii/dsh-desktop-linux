/**
 * DSH Linux code editor renderer.
 *
 * Runs in a trusted local BrowserWindow with Node integration enabled. The window only ever
 * loads this packaged page; every path is resolved against a folder the user picked through the
 * native dialog, and navigation/popups are blocked by the main process. Files above 5 MiB or
 * containing NUL bytes are refused rather than truncated.
 */
'use strict'

const fs = require('node:fs')
const fsp = fs.promises
const path = require('node:path')
const { ipcRenderer } = require('electron')

const MAX_FILE_BYTES = 5 * 1024 * 1024
const IGNORED_DIRS = new Set(['.git'])
const HIDDEN_DIRS = new Set(['node_modules'])
const CHANNEL = {
  chooseRoot: 'dsh-linux-editor:choose-root',
  dirty: 'dsh-linux-editor:dirty',
  save: 'dsh-linux-editor:save',
  openRoot: 'dsh-linux-editor:open-root',
  theme: 'dsh-linux-editor:theme',
}

const query = new URLSearchParams(window.location.search)
const state = {
  theme: query.get('theme') === 'light' ? 'light' : 'dark',
  locale: (query.get('locale') || 'en').toLowerCase(),
  userData: query.get('userData') || '',
  root: null,
  tabs: [],
  active: -1,
  showHidden: false,
  recent: [],
}

const COPY = {
  en: {
    openFolder: 'Open Folder', save: 'Save', noFolder: 'No folder opened',
    showHidden: 'Include hidden folders', recent: 'Recent folders',
    welcomeTitle: 'DSH Code Editor',
    welcomeBody: 'Open a project folder to browse and edit its files. Nothing leaves this machine.',
    hintOpen: 'open a folder', hintSave: 'save the active file', hintClose: 'close the editor window',
    unsaved: 'Unsaved', empty: 'This folder has no files.', loadFailed: 'Could not open the file.',
    saveFailed: 'Could not save the file.', binary: 'Binary files are not editable here.',
    tooLarge: 'Files larger than 5 MB are not opened here.', outside: 'That path is outside the opened folder.',
    saved: 'Saved', lines: 'lines', col: 'Col', refresh: 'Refresh',
  },
  ru: {
    openFolder: 'Открыть папку', save: 'Сохранить', noFolder: 'Папка не выбрана',
    showHidden: 'Показывать скрытые папки', recent: 'Недавние папки',
    welcomeTitle: 'Редактор кода DSH',
    welcomeBody: 'Откройте папку проекта, чтобы просматривать и редактировать файлы. Данные не покидают компьютер.',
    hintOpen: 'открыть папку', hintSave: 'сохранить активный файл', hintClose: 'закрыть окно редактора',
    unsaved: 'Не сохранено', empty: 'В этой папке нет файлов.', loadFailed: 'Не удалось открыть файл.',
    saveFailed: 'Не удалось сохранить файл.', binary: 'Двоичные файлы здесь не редактируются.',
    tooLarge: 'Файлы больше 5 МБ здесь не открываются.', outside: 'Этот путь вне открытой папки.',
    saved: 'Сохранено', lines: 'строк', col: 'Кол', refresh: 'Обновить',
  },
}

function copy() {
  return COPY[state.locale.startsWith('ru') ? 'ru' : 'en']
}

const dom = {
  rootName: document.getElementById('root-name'),
  tree: document.getElementById('tree'),
  tabs: document.getElementById('tabs'),
  welcome: document.getElementById('welcome'),
  welcomeTitle: document.querySelector('.welcome-inner h1'),
  editorHost: document.getElementById('editor-host'),
  crumbs: document.getElementById('crumbs'),
  save: document.getElementById('save'),
  dirtyBadge: document.getElementById('dirty-badge'),
  statusPath: document.getElementById('status-path'),
  statusMeta: document.getElementById('status-meta'),
  recentWrap: document.getElementById('recent-wrap'),
  recent: document.getElementById('recent'),
  showHidden: document.getElementById('show-hidden'),
  openFolder: document.getElementById('open-folder'),
  openFolder2: document.getElementById('open-folder-2'),
  refresh: document.getElementById('refresh'),
}

function applyCopy() {
  const table = copy()
  for (const node of document.querySelectorAll('[data-i18n]')) {
    const key = node.getAttribute('data-i18n')
    if (table[key] !== undefined) node.textContent = table[key]
  }
  dom.rootName.textContent = table.noFolder
  dom.rootName.title = ''
  dom.showHidden.checked = state.showHidden
  dom.refresh.title = table.refresh
  dom.refresh.setAttribute('aria-label', table.refresh)
}

function toast(message, kind) {
  const node = document.createElement('div')
  node.className = `toast ${kind || ''}`
  node.setAttribute('role', 'status')
  node.textContent = message
  document.body.appendChild(node)
  requestAnimationFrame(() => { node.classList.add('shown') })
  setTimeout(() => {
    node.classList.remove('shown')
    setTimeout(() => { node.remove() }, 200)
  }, 3200)
}

function withinRoot(target) {
  if (state.root === null) throw new Error(copy().outside)
  const root = path.resolve(state.root)
  const full = path.resolve(root, target)
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error(copy().outside)
  return full
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('width', '13')
  svg.setAttribute('height', '13')
  svg.setAttribute('aria-hidden', 'true')
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  shape.setAttribute('fill', 'currentColor')
  shape.setAttribute('d', name === 'file'
    ? 'M4 1h5l3 3v11H4V1Zm1 1v12h6V4.8L9.2 3H5Zm1.2 6.2h3.6v1H6.2v-1Zm0 2.4h3.6v1H6.2v-1Z'
    : 'M1.5 3.5h4l1.5 2h7.5v7a1 1 0 0 1-1 1h-12a1 1 0 0 1-1-1v-9Zm1 1v1h11v-1H7.3L5.8 4.5H2.5Z')
  svg.appendChild(shape)
  return svg
}

function twisty() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('class', 'twisty')
  svg.setAttribute('aria-hidden', 'true')
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  shape.setAttribute('fill', 'currentColor')
  shape.setAttribute('d', 'M6 3.5 10.5 8 6 12.5V3.5Z')
  svg.appendChild(shape)
  return svg
}

function sortEntries(entries) {
  return entries.slice().sort((left, right) => {
    const leftDir = left.kind === 'dir' ? 0 : 1
    const rightDir = right.kind === 'dir' ? 0 : 1
    if (leftDir !== rightDir) return leftDir - rightDir
    return left.name.localeCompare(right.name, undefined, { sensitivity: 'base', numeric: true })
  })
}

async function listDirectory(directory) {
  const full = withinRoot(directory)
  const raw = await fsp.readdir(full, { withFileTypes: true })
  const entries = []
  for (const entry of raw) {
    if (entry.isSymbolicLink() || raw.length > 2000) continue
    const isDir = entry.isDirectory()
    if (IGNORED_DIRS.has(entry.name)) continue
    if (!state.showHidden && (entry.name.startsWith('.') || HIDDEN_DIRS.has(entry.name))) continue
    entries.push({ name: entry.name, kind: isDir ? 'dir' : 'file', path: path.join(directory, entry.name) })
  }
  return sortEntries(entries)
}

const expanded = new Set()

async function renderTree() {
  dom.tree.textContent = ''
  if (state.root === null) return
  const rows = document.createElement('div')
  dom.tree.appendChild(rows)
  let entries
  try {
    entries = await listDirectory('.')
  } catch (error) {
    const empty = document.createElement('div')
    empty.className = 'empty-tree'
    empty.textContent = error instanceof Error ? error.message : copy().loadFailed
    dom.tree.appendChild(empty)
    return
  }
  if (entries.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty-tree'
    empty.textContent = copy().empty
    dom.tree.appendChild(empty)
  }
  const renderLevel = (container, level) => {
    for (const entry of level) {
      const row = document.createElement('button')
      row.type = 'button'
      row.className = `tree-row ${entry.kind}`
      row.style.paddingLeft = `${8 + Number(container.dataset.depth || 0) * 14}px`
      row.setAttribute('role', 'treeitem')
      if (entry.kind === 'dir') {
        row.classList.toggle('open', expanded.has(entry.path))
        row.appendChild(twisty())
      }
      const glyph = document.createElement('span')
      glyph.className = 'glyph'
      glyph.appendChild(icon(entry.kind === 'dir' ? 'dir' : 'file'))
      row.appendChild(glyph)
      const label = document.createElement('span')
      label.className = 'label'
      label.textContent = entry.name
      row.appendChild(label)
      const activeTab = state.tabs[state.active]
      if (entry.kind === 'file' && activeTab !== undefined && activeTab.path === entry.path) row.classList.add('active')
      container.appendChild(row)
      if (entry.kind === 'dir') {
        const child = document.createElement('div')
        child.dataset.depth = String(Number(container.dataset.depth || 0) + 1)
        child.hidden = !expanded.has(entry.path)
        container.appendChild(child)
        row.addEventListener('click', () => {
          if (expanded.has(entry.path)) expanded.delete(entry.path)
          else expanded.add(entry.path)
          void renderTree()
        })
      } else {
        row.addEventListener('click', () => { void openFile(entry.path) })
      }
    }
  }
  renderLevel(rows, entries)
}

function updateChrome() {
  const table = copy()
  const active = state.tabs[state.active]
  const anyDirty = state.tabs.some(tab => tab.dirty)
  dom.save.disabled = active === undefined
  dom.dirtyBadge.hidden = !anyDirty
  dom.dirtyBadge.textContent = table.unsaved
  dom.statusPath.textContent = active === undefined ? '' : active.path
  dom.welcome.hidden = state.tabs.length > 0
  dom.editorHost.hidden = state.tabs.length === 0
  dom.tabs.textContent = ''
  for (const [index, tab] of state.tabs.entries()) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `tab ${index === state.active ? 'active' : ''}`
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-selected', String(index === state.active))
    button.title = tab.path
    const name = document.createElement('span')
    name.className = 'tab-name'
    name.textContent = tab.name
    button.appendChild(name)
    if (tab.dirty) {
      const dot = document.createElement('span')
      dot.className = 'tab-dot'
      button.appendChild(dot)
    }
    const close = document.createElement('span')
    close.className = 'tab-close'
    close.setAttribute('role', 'button')
    close.setAttribute('aria-label', `Close ${tab.name}`)
    close.textContent = '×'
    close.addEventListener('click', (event) => {
      event.stopPropagation()
      closeTab(index)
    })
    button.appendChild(close)
    button.addEventListener('click', () => { activateTab(index) })
    button.addEventListener('auxclick', (event) => {
      if (event.button === 1) closeTab(index)
    })
    dom.tabs.appendChild(button)
  }
  dom.crumbs.textContent = ''
  if (state.root !== null) {
    const rootName = path.basename(state.root)
    const parts = [{ label: rootName, title: state.root }]
    if (active !== undefined) {
      const relative = path.relative(state.root, active.path)
      if (relative !== '') {
        for (const part of relative.split(path.sep)) parts.push({ label: part, title: part })
      }
    }
    for (const [index, part] of parts.entries()) {
      if (index > 0) {
        const separator = document.createElement('span')
        separator.className = 'sep'
        separator.textContent = '/'
        dom.crumbs.appendChild(separator)
      }
      const crumb = document.createElement('span')
      crumb.className = `crumb ${index === parts.length - 1 ? 'last' : ''}`
      crumb.textContent = part.label
      crumb.title = part.title
      dom.crumbs.appendChild(crumb)
    }
  }
  document.title = active === undefined ? table.welcomeTitle : `${active.dirty ? '● ' : ''}${active.name} — ${table.welcomeTitle}`
  ipcRenderer.send(CHANNEL.dirty, anyDirty)
}

function createTab(filePath, content) {
  const host = document.createElement('div')
  host.className = 'tab-surface'
  host.hidden = true
  host.style.position = 'absolute'
  host.style.inset = '0'
  dom.editorHost.appendChild(host)
  const tab = {
    path: filePath,
    name: path.basename(filePath),
    saved: content,
    content,
    dirty: false,
    host,
    editor: null,
    cursor: { line: 1, column: 1 },
  }
  state.tabs.push(tab)
  return tab
}

function activateTab(index) {
  state.active = index
  for (const [position, tab] of state.tabs.entries()) {
    tab.host.hidden = position !== index
  }
  const tab = state.tabs[index]
  if (tab === undefined) { updateChrome(); return }
  if (tab.editor === null) {
    tab.editor = window.DshEditorKit.createEditor({
      parent: tab.host,
      doc: tab.content,
      filename: tab.name,
      theme: state.theme,
      onChange: (value) => {
        tab.content = value
        setDirty(tab, value !== tab.saved)
      },
      onCursor: (line, column) => {
        tab.cursor = { line, column }
        updateStatus()
      },
    })
  }
  tab.editor.focus()
  updateChrome()
  updateStatus()
  void renderTree()
}

function updateStatus() {
  const tab = state.tabs[state.active]
  if (tab === undefined) { dom.statusMeta.textContent = ''; return }
  const lines = tab.content.split('\n').length
  const table = copy()
  dom.statusMeta.textContent = `${lines} ${table.lines} · ${table.col} ${tab.cursor.column} · ${tab.cursor.line}`
}

function setDirty(tab, dirty) {
  if (tab.dirty === dirty) return
  tab.dirty = dirty
  updateChrome()
}

function closeTab(index) {
  const tab = state.tabs[index]
  if (tab === undefined) return
  if (tab.dirty && !window.confirm(`${copy().unsaved}: ${tab.name}`)) return
  if (tab.editor !== null) tab.editor.destroy()
  tab.host.remove()
  state.tabs.splice(index, 1)
  if (state.tabs.length === 0) state.active = -1
  else state.active = Math.max(0, Math.min(index, state.tabs.length - 1))
  if (state.active >= 0) activateTab(state.active)
  else { updateChrome(); void renderTree() }
}

async function openFile(filePath) {
  const existing = state.tabs.findIndex(tab => tab.path === filePath)
  if (existing >= 0) { activateTab(existing); return }
  const full = withinRoot(filePath)
  try {
    const info = await fsp.stat(full)
    if (!info.isFile()) return
    if (info.size > MAX_FILE_BYTES) { toast(copy().tooLarge, 'error'); return }
    const buffer = await fsp.readFile(full)
    if (buffer.includes(0)) { toast(copy().binary, 'error'); return }
    createTab(filePath, buffer.toString('utf8'))
    activateTab(state.tabs.length - 1)
  } catch (error) {
    toast(`${copy().loadFailed} ${error instanceof Error ? error.message : ''}`, 'error')
  }
}

async function saveActive() {
  const tab = state.tabs[state.active]
  if (tab === undefined) return
  try {
    const full = withinRoot(tab.path)
    const mode = (await fsp.stat(full)).mode
    await fsp.writeFile(full, tab.content, { encoding: 'utf8', mode })
    tab.saved = tab.content
    setDirty(tab, false)
    toast(copy().saved, 'success')
    updateChrome()
  } catch (error) {
    toast(`${copy().saveFailed} ${error instanceof Error ? error.message : ''}`, 'error')
  }
}

function readRecent() {
  if (state.userData === '') return
  try {
    const raw = fs.readFileSync(path.join(state.userData, 'linux-editor.json'), 'utf8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed.recent)) {
      state.recent = parsed.recent.filter(value => typeof value === 'string').slice(0, 8)
    }
  } catch {
    // A missing or unreadable history file is not an error.
  }
}

function writeRecent() {
  if (state.userData === '') return
  try {
    fs.mkdirSync(state.userData, { recursive: true })
    fs.writeFileSync(path.join(state.userData, 'linux-editor.json'),
      JSON.stringify({ recent: state.recent.slice(0, 8) }), { mode: 0o600 })
  } catch {
    // History persistence must never block editing.
  }
}

function renderRecent() {
  dom.recent.textContent = ''
  dom.recentWrap.hidden = state.recent.length === 0
  for (const root of state.recent) {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = root
    button.title = root
    button.addEventListener('click', () => { void setRoot(root) })
    item.appendChild(button)
    dom.recent.appendChild(item)
  }
}

async function setRoot(root) {
  try {
    const info = await fsp.stat(root)
    if (!info.isDirectory()) return
  } catch {
    return
  }
  state.root = root
  expanded.clear()
  for (const tab of state.tabs) {
    if (tab.editor !== null) tab.editor.destroy()
    tab.host.remove()
  }
  state.tabs = []
  state.active = -1
  state.recent = [root, ...state.recent.filter(value => value !== root)].slice(0, 8)
  writeRecent()
  renderRecent()
  dom.rootName.textContent = path.basename(root) || root
  dom.rootName.title = root
  updateChrome()
  await renderTree()
}

async function chooseFolder() {
  try {
    const root = await ipcRenderer.invoke(CHANNEL.chooseRoot)
    if (typeof root === 'string' && root !== '') await setRoot(root)
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error), 'error')
  }
}

function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark'
  document.body.classList.toggle('dark', state.theme === 'dark')
  for (const tab of state.tabs) {
    if (tab.editor !== null) tab.editor.setTheme(state.theme)
  }
}

function bootstrap() {
  applyCopy()
  applyTheme(state.theme)
  readRecent()
  renderRecent()
  updateChrome()
  dom.openFolder.addEventListener('click', () => { void chooseFolder() })
  dom.openFolder2.addEventListener('click', () => { void chooseFolder() })
  dom.refresh.addEventListener('click', () => { void renderTree() })
  dom.save.addEventListener('click', () => { void saveActive() })
  dom.showHidden.addEventListener('change', () => { state.showHidden = dom.showHidden.checked; void renderTree() })
  ipcRenderer.on(CHANNEL.save, () => { void saveActive() })
  ipcRenderer.on(CHANNEL.openRoot, (_event, root) => {
    if (typeof root === 'string') void setRoot(root)
  })
  ipcRenderer.on(CHANNEL.theme, (_event, theme) => { if (typeof theme === 'string') applyTheme(theme) })
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 's') {
      event.preventDefault()
      void saveActive()
    }
    if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'w') {
      event.preventDefault()
      if (state.active >= 0) closeTab(state.active)
    }
  })
  updateChrome()
}

bootstrap()
