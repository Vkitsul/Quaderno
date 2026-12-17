import { app, BrowserWindow, dialog, Menu, net, protocol, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ASSET_SCHEME, CHANNELS } from '@shared/ipc'
import { Vault } from './vault'
import { registerIpc } from './ipc'
import { WindowManager } from './windows'
import { deviceId, readConfig, resolveVaultPath, writeConfig } from './config'
import { startSync } from './sync'
import { registerPdfAssociation } from './fileAssociation'

/**
 * In production the interface is not loaded from file:// but from a protocol
 * of its own (`app://quaderno/`). With file:// Chromium treats every file as an
 * opaque origin and blocks pdf.js module workers and fetches to the vault's
 * files; with a "real" origin everything works as on the web.
 */
const APP_SCHEME = 'app'

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  },
  {
    scheme: ASSET_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
])

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream'
}

async function serveFile(file: string, extraHeaders: Record<string, string> = {}): Promise<Response> {
  try {
    const res = await net.fetch(pathToFileURL(file).toString())
    if (!res.ok) return new Response('Not found', { status: 404 })
    const headers = new Headers(extraHeaders)
    headers.set('Content-Type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
    return new Response(res.body, { status: 200, headers })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}

// --- Startup ---------------------------------------------------------------------

let windows: WindowManager | null = null

const IS_MAC = process.platform === 'darwin'

/**
 * On Mac the editing shortcuts (⌘C, ⌘V, ⌘Z…) go through the application
 * menu: without a menu they would not work in text fields.
 */
function macMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'Quaderno',
      submenu: [
        { role: 'about', label: 'About Quaderno' },
        { type: 'separator' },
        { role: 'services', label: 'Services' },
        { type: 'separator' },
        { role: 'hide', label: 'Hide Quaderno' },
        { role: 'hideOthers', label: 'Hide Others' },
        { role: 'unhide', label: 'Show All' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit Quaderno' }
      ]
    },
    {
      label: 'File',
      submenu: [
        // The window handles the shortcuts: here they are only shown.
        { label: 'New Tab', accelerator: 'Cmd+T', registerAccelerator: false, click: () => windows?.command('newTab') },
        {
          label: 'New Window',
          accelerator: 'Shift+Cmd+N',
          registerAccelerator: false,
          click: () => windows?.command('newWindow')
        },
        {
          label: 'Reopen Closed Tab',
          accelerator: 'Shift+Cmd+T',
          registerAccelerator: false,
          click: () => windows?.command('reopenTab')
        },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'Cmd+W', registerAccelerator: false, click: () => windows?.command('closeTab') }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo', label: 'Undo' },
        { role: 'redo', label: 'Redo' },
        { type: 'separator' },
        { role: 'cut', label: 'Cut' },
        { role: 'copy', label: 'Copy' },
        { role: 'paste', label: 'Paste' },
        { role: 'pasteAndMatchStyle', label: 'Paste and Match Style' },
        { role: 'delete', label: 'Delete' },
        { role: 'selectAll', label: 'Select All' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen', label: 'Enter Full Screen' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Developer Tools' }
      ]
    },
    {
      label: 'Window',
      role: 'window',
      submenu: [
        { role: 'minimize', label: 'Minimize' },
        { role: 'zoom', label: 'Zoom' },
        { type: 'separator' },
        {
          label: 'Next Tab',
          accelerator: 'Ctrl+Tab',
          registerAccelerator: false,
          click: () => windows?.command('nextTab')
        },
        {
          label: 'Previous Tab',
          accelerator: 'Ctrl+Shift+Tab',
          registerAccelerator: false,
          click: () => windows?.command('prevTab')
        },
        { type: 'separator' },
        { role: 'front', label: 'Bring All to Front' }
      ]
    }
  ])
}

/** Asks the last used window to take the pending PDFs (or opens one, on Mac). */
function deliverPendingFiles(): void {
  if (!app.isReady() || !windows) return
  const win = windows.focused()
  if (win && !win.isDestroyed()) {
    win.webContents.send(CHANNELS.openFiles, [])
    if (win.isMinimized()) win.restore()
    win.focus()
  } else {
    windows.restore()
  }
}

/** PDFs passed on the command line (double click or "Open with" from File Explorer). */
function pdfArgs(argv: string[]): string[] {
  return argv.filter((a) => /\.pdf$/i.test(a) && fs.existsSync(a))
}

let pendingOpen: string[] = pdfArgs(process.argv.slice(1))

/**
 * Folder of the notebook. If the chosen one is missing (Google Drive not
 * started yet, external disk unplugged) no other folder is opened in its
 * place: wait a few seconds, then ask what to do. null = quit.
 */
async function openVaultPath(): Promise<string | null> {
  // Google Drive and similar services mount their folder a few seconds after signing in to the computer.
  for (let i = 0; i < 8 && resolveVaultPath().missing; i++) await new Promise((r) => setTimeout(r, 1000))
  for (;;) {
    const { path: root, missing } = resolveVaultPath()
    if (!missing) return root
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: 'Quaderno',
      message: "Can't find the notebook folder",
      detail: `${root}\n\nIf it is in Google Drive (or another cloud service), make sure it is running and connected, then try again.`,
      buttons: ['Try Again', 'Choose Another Folder…', 'Quit'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    })
    if (response === 2) return null
    if (response === 1) {
      await chooseVaultFolder()
    }
  }
}

/** Asks for another notebook folder and remembers it. null = cancelled. */
async function chooseVaultFolder(): Promise<string | null> {
  const res = await dialog.showOpenDialog({
    title: 'Choose the notebook folder',
    buttonLabel: 'Use This Folder',
    properties: ['openDirectory', 'createDirectory']
  })
  const folder = res.canceled ? undefined : res.filePaths[0]
  if (!folder) return null
  writeConfig({ ...readConfig(), vaultPath: folder })
  return folder
}

/**
 * Opens the notebook. The folder can exist and still be unreadable (macOS asks
 * for permission to use Documents or Google Drive): explain it instead of
 * quitting with an error. null = quit.
 */
async function openVault(root: string): Promise<Vault | null> {
  for (;;) {
    const vault = new Vault(root, deviceId())
    try {
      await vault.init()
      return vault
    } catch (err) {
      console.error('Notebook', err)
      const { code, message } = err as NodeJS.ErrnoException
      const denied = code === 'EPERM' || code === 'EACCES'
      const reason = !denied
        ? message
        : IS_MAC
          ? 'macOS is not letting Quaderno read this folder. Open System Settings › Privacy & Security › Files and Folders (and Full Disk Access) and allow Quaderno, or allow it when macOS asks about Google Drive. Then try again.'
          : 'Windows is not letting Quaderno read this folder. Check its permissions, then try again.'
      const buttons =
        IS_MAC && denied
          ? ['Try Again', 'Open Privacy Settings', 'Choose Another Folder…', 'Quit']
          : ['Try Again', 'Choose Another Folder…', 'Quit']
      const { response } = await dialog.showMessageBox({
        type: 'error',
        title: 'Quaderno',
        message: "Can't open the notebook folder",
        detail: `${root}\n\n${reason}`,
        buttons,
        defaultId: 0,
        cancelId: buttons.length - 1,
        noLink: true
      })
      const choice = buttons[response]
      if (choice === 'Quit') return null
      if (choice === 'Open Privacy Settings') {
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders')
      } else if (choice === 'Choose Another Folder…') {
        root = (await chooseVaultFolder()) ?? root
      }
    }
  }
}

/** Loads the interface in a window. */
function loadPage(win: BrowserWindow): void {
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadURL(`${APP_SCHEME}://quaderno/index.html`)
}

if (process.env.QUADERNO_USER_DATA) app.setPath('userData', path.resolve(process.env.QUADERNO_USER_DATA))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    const files = pdfArgs(argv.slice(1))
    if (files.length) pendingOpen.push(...files)
    deliverPendingFiles()
  })

  // On Mac files opened from Finder ("Open With", double click, dropped on the
  // Dock icon) arrive with this event, even before the app is ready.
  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    if (!/\.pdf$/i.test(filePath)) return
    pendingOpen.push(filePath)
    deliverPendingFiles()
  })

  app.on('before-quit', () => {
    if (windows) windows.quitting = true
  })

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(IS_MAC ? macMenu() : null)
    // Needed for Windows to show notifications (end of a Pomodoro, time is up).
    if (process.platform === 'win32') app.setAppUserModelId('it.quaderno.app')

    const root = await openVaultPath()
    if (!root) {
      app.quit()
      return
    }
    const vault = await openVault(root)
    if (!vault) {
      app.quit()
      return
    }

    const rendererDir = path.join(__dirname, '../renderer')
    protocol.handle(APP_SCHEME, (req) => {
      const { pathname } = new URL(req.url)
      const file = path.normalize(path.join(rendererDir, decodeURIComponent(pathname)))
      if (!file.startsWith(rendererDir)) return new Response('Forbidden', { status: 403 })
      return serveFile(file)
    })

    protocol.handle(ASSET_SCHEME, async (req) => {
      const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''))
      const file = await vault.waitForAsset(id)
      if (!file) return new Response('Not found', { status: 404 })
      return serveFile(file, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=31536000, immutable' })
    })

    windows = new WindowManager(loadPage)
    windows.registerIpc()
    registerIpc(vault, windows, () => {
      const files = pendingOpen
      pendingOpen = []
      return files
    })
    windows.restore()
    // Changes coming from another computer through Google Drive & co.
    const stopSync = startSync(vault, windows)

    // "Open with → Quaderno" must point to where the app is now (calmly, after startup).
    setTimeout(() => void registerPdfAssociation().catch((err) => console.error('PDF association', err)), 3000)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) windows?.restore()
    })

    // When quitting: window session and pending writes.
    let flushed = false
    app.on('will-quit', (event) => {
      windows?.saveSessionNow()
      if (flushed) return
      event.preventDefault()
      flushed = true
      stopSync()
      void vault.flush().finally(() => app.quit())
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
