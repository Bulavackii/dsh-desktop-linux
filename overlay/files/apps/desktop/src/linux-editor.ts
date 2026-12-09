/**
 * Optional in-app code editor for the Linux desktop shell.
 *
 * The DSH client side does not ship an editing surface: the Files/Document Preview tabs read
 * workspace files through a read-only API, and the terminal is a separate process. This window
 * adds a real editor without touching the Host: it loads a local trusted page with Node
 * integration, talks to the filesystem directly, and confines every operation to a folder the
 * user picked through the native dialog. The window never loads network content, disables
 * navigation and popups, and keeps unsaved-changes confirmation in the main process.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'

const CHOOSE_ROOT = 'dsh-linux-editor:choose-root'
const DIRTY = 'dsh-linux-editor:dirty'
const SAVE = 'dsh-linux-editor:save'
const OPEN_ROOT = 'dsh-linux-editor:open-root'
const THEME = 'dsh-linux-editor:theme'

/** Copy for the native window and menu. */
interface EditorCopy {
  readonly title: string
  readonly openFolder: string
  readonly save: string
  readonly close: string
  readonly fileMenu: string
  readonly editMenu: string
  readonly viewMenu: string
  readonly quitDirtyTitle: string
  readonly quitDirtyBody: string
  readonly discard: string
  readonly cancel: string
  readonly devTools: string
  readonly reload: string
}

const COPY_EN: EditorCopy = {
  title: 'DSH Code Editor',
  openFolder: 'Open Folder…',
  save: 'Save',
  close: 'Close',
  fileMenu: 'File',
  editMenu: 'Edit',
  viewMenu: 'View',
  quitDirtyTitle: 'Discard unsaved changes?',
  quitDirtyBody: 'The editor has unsaved changes. Closing discards them.',
  discard: 'Discard and close',
  cancel: 'Cancel',
  devTools: 'Developer Tools',
  reload: 'Reload',
}
const COPY_RU: EditorCopy = {
  title: 'Редактор кода DSH',
  openFolder: 'Открыть папку…',
  save: 'Сохранить',
  close: 'Закрыть',
  fileMenu: 'Файл',
  editMenu: 'Правка',
  viewMenu: 'Вид',
  quitDirtyTitle: 'Отменить несохранённые изменения?',
  quitDirtyBody: 'В редакторе есть несохранённые изменения. Закрытие отменит их.',
  discard: 'Отменить и закрыть',
  cancel: 'Отмена',
  devTools: 'Инструменты разработчика',
  reload: 'Перезагрузить',
}

/** Dependencies supplied by the desktop main process. */
export interface LinuxEditorDeps {
  readonly currentLocaleId: () => string
  readonly log?: (message: string) => void
}

/** The editor surface the application menu uses. */
export interface LinuxEditor {
  /** Show the editor window, creating it on first use. */
  open(): void
  /** Close and dispose the window at application quit. */
  dispose(): void
}

/** Label for the application-menu entry in the current UI language. */
export function linuxEditorMenuLabel(localeId: string): string {
  return localeId.toLowerCase().startsWith('ru') ? 'Редактор кода…' : 'Code Editor…'
}

/** Resolve the packaged editor assets directory. */
function editorAssets(): string {
  return app.isPackaged ? join(process.resourcesPath, 'editor') : join(app.getAppPath(), 'resources', 'editor')
}

/**
 * Create the Linux editor controller.
 * @param deps - locale and logging hooks owned by the desktop shell.
 * @returns the editor surface.
 */
export function createLinuxEditor(deps: LinuxEditorDeps): LinuxEditor {
  const copy = (): EditorCopy => deps.currentLocaleId().toLowerCase().startsWith('ru') ? COPY_RU : COPY_EN
  const log = (message: string): void => { deps.log?.(message) }
  let window: BrowserWindow | undefined
  let dirty = false
  let chosenRoot: string | undefined

  const isEditorSender = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => {
    const current = window
    return current !== undefined && !current.isDestroyed() && event.sender === current.webContents
  }

  const chooseFolder = async (): Promise<void> => {
    const current = window
    if (current === undefined || current.isDestroyed()) return
    const result = await dialog.showOpenDialog(current, {
      title: copy().openFolder,
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return
    const root = result.filePaths[0]
    if (root === undefined) return
    chosenRoot = root
    current.webContents.send(OPEN_ROOT, root)
  }

  ipcMain.handle(CHOOSE_ROOT, async (event) => {
    if (!isEditorSender(event)) return undefined
    await chooseFolder()
    return chosenRoot
  })
  ipcMain.on(DIRTY, (event, value: unknown) => {
    if (!isEditorSender(event)) return
    if (typeof value === 'boolean') dirty = value
  })

  const buildMenu = (): Menu => {
    const table = copy()
    const current = window
    return Menu.buildFromTemplate([
      {
        label: table.fileMenu,
        submenu: [
          { label: table.openFolder, accelerator: 'CmdOrCtrl+O', click: () => { void chooseFolder() } },
          { label: table.save, accelerator: 'CmdOrCtrl+S', click: () => { current?.webContents.send(SAVE) } },
          { type: 'separator' },
          { label: table.close, accelerator: 'CmdOrCtrl+Shift+W', click: () => { current?.close() } },
        ],
      },
      {
        label: table.editMenu,
        submenu: [
          { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
          { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        ],
      },
      {
        label: table.viewMenu,
        submenu: [
          { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
          { role: 'togglefullscreen' },
          ...(app.isPackaged ? [] : [{ type: 'separator' as const }, { role: 'reload' as const },
            { role: 'toggleDevTools' as const }]),
        ],
      },
    ])
  }

  const openWindow = (): void => {
    if (window !== undefined && !window.isDestroyed()) {
      window.show()
      window.focus()
      return
    }
    const table = copy()
    const dark = nativeTheme.shouldUseDarkColors
    const current = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 720,
      minHeight: 480,
      show: false,
      title: table.title,
      backgroundColor: dark ? '#16181d' : '#ffffff',
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
        sandbox: false,
        spellcheck: false,
        webviewTag: false,
        devTools: !app.isPackaged,
      },
    })
    window = current
    dirty = false
    current.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    current.webContents.on('will-navigate', (event) => { event.preventDefault() })
    current.webContents.on('will-attach-webview', (event) => { event.preventDefault() })
    current.setMenu(buildMenu())
    current.once('ready-to-show', () => {
      current.show()
      current.focus()
    })
    current.on('close', (event) => {
      if (!dirty) return
      event.preventDefault()
      const parent = current.isDestroyed() ? undefined : current
      const options = {
        type: 'warning' as const,
        title: table.title,
        message: table.quitDirtyTitle,
        detail: table.quitDirtyBody,
        buttons: [table.discard, table.cancel],
        defaultId: 1,
        cancelId: 1,
      }
      const decision = parent === undefined ? dialog.showMessageBox(options) : dialog.showMessageBox(parent, options)
      void decision.then((result) => {
        if (result.response !== 0) return
        dirty = false
        current.close()
      })
    })
    current.on('closed', () => {
      if (window === current) window = undefined
      dirty = false
    })
    // Packaging smoke tests and scripted desktop launches may preselect a folder.
    const initialRoot = process.env.DSH_DESKTOP_EDITOR_ROOT
    void current.loadFile(join(editorAssets(), 'index.html'), {
      query: { theme: dark ? 'dark' : 'light', locale: deps.currentLocaleId(), userData: app.getPath('userData') },
    }).then(() => {
      if (initialRoot !== undefined && initialRoot !== '') current.webContents.send(OPEN_ROOT, initialRoot)
    }).catch((error: unknown) => { log(`editor page failed: ${String(error)}`) })
  }

  const themeListener = (): void => {
    window?.webContents.send(THEME, nativeTheme.shouldUseDarkColors ? 'dark' : 'light')
  }
  nativeTheme.on('updated', themeListener)

  return {
    open: openWindow,
    dispose(): void {
      nativeTheme.removeListener('updated', themeListener)
      if (window !== undefined && !window.isDestroyed()) {
        dirty = false
        window.close()
      }
      window = undefined
      ipcMain.removeHandler(CHOOSE_ROOT)
    },
  }
}
