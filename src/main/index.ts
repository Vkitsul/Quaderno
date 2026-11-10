import { app, BrowserWindow, dialog, Menu, net, protocol } from 'electron'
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
 * In produzione l'interfaccia non si carica da file:// ma da un protocollo
 * proprio (`app://quaderno/`). Con file:// Chromium tratta ogni file come
 * origine opaca e blocca i worker modulo di pdf.js e le fetch verso i file
 * dell'archivio; con un'origine "vera" tutto funziona come sul web.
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
    if (!res.ok) return new Response('Non trovato', { status: 404 })
    const headers = new Headers(extraHeaders)
    headers.set('Content-Type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
    return new Response(res.body, { status: 200, headers })
  } catch {
    return new Response('Non trovato', { status: 404 })
  }
}

// --- Avvio -----------------------------------------------------------------------

let windows: WindowManager | null = null

const IS_MAC = process.platform === 'darwin'

/**
 * Su Mac le scorciatoie di modifica (⌘C, ⌘V, ⌘Z…) passano dal menu
 * dell'applicazione: senza menu non funzionerebbero nei campi di testo.
 */
function macMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'Quaderno',
      submenu: [
        { role: 'about', label: 'Informazioni su Quaderno' },
        { type: 'separator' },
        { role: 'services', label: 'Servizi' },
        { type: 'separator' },
        { role: 'hide', label: 'Nascondi Quaderno' },
        { role: 'hideOthers', label: 'Nascondi altre' },
        { role: 'unhide', label: 'Mostra tutte' },
        { type: 'separator' },
        { role: 'quit', label: 'Esci da Quaderno' }
      ]
    },
    {
      label: 'File',
      submenu: [
        // Le scorciatoie le gestisce la finestra: qui si mostrano e basta.
        { label: 'Nuova scheda', accelerator: 'Cmd+T', registerAccelerator: false, click: () => windows?.command('newTab') },
        {
          label: 'Nuova finestra',
          accelerator: 'Shift+Cmd+N',
          registerAccelerator: false,
          click: () => windows?.command('newWindow')
        },
        {
          label: 'Riapri la scheda chiusa',
          accelerator: 'Shift+Cmd+T',
          registerAccelerator: false,
          click: () => windows?.command('reopenTab')
        },
        { type: 'separator' },
        { label: 'Chiudi scheda', accelerator: 'Cmd+W', registerAccelerator: false, click: () => windows?.command('closeTab') }
      ]
    },
    {
      label: 'Modifica',
      submenu: [
        { role: 'undo', label: 'Annulla' },
        { role: 'redo', label: 'Ripeti' },
        { type: 'separator' },
        { role: 'cut', label: 'Taglia' },
        { role: 'copy', label: 'Copia' },
        { role: 'paste', label: 'Incolla' },
        { role: 'pasteAndMatchStyle', label: 'Incolla e adatta lo stile' },
        { role: 'delete', label: 'Elimina' },
        { role: 'selectAll', label: 'Seleziona tutto' }
      ]
    },
    {
      label: 'Vista',
      submenu: [
        { role: 'togglefullscreen', label: 'Schermo intero' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Strumenti per sviluppatori' }
      ]
    },
    {
      label: 'Finestra',
      role: 'window',
      submenu: [
        { role: 'minimize', label: 'Contrai' },
        { role: 'zoom', label: 'Ingrandisci' },
        { type: 'separator' },
        {
          label: 'Scheda successiva',
          accelerator: 'Ctrl+Tab',
          registerAccelerator: false,
          click: () => windows?.command('nextTab')
        },
        {
          label: 'Scheda precedente',
          accelerator: 'Ctrl+Shift+Tab',
          registerAccelerator: false,
          click: () => windows?.command('prevTab')
        },
        { type: 'separator' },
        { role: 'front', label: 'Porta tutto in primo piano' }
      ]
    }
  ])
}

/** Chiede alla finestra usata per ultima di prendere i PDF in attesa (o ne apre una, su Mac). */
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

/** PDF passati sulla riga di comando (doppio clic o "Apri con" da Esplora risorse). */
function pdfArgs(argv: string[]): string[] {
  return argv.filter((a) => /\.pdf$/i.test(a) && fs.existsSync(a))
}

let pendingOpen: string[] = pdfArgs(process.argv.slice(1))

/**
 * Cartella del quaderno. Se quella scelta non c'è (Google Drive non ancora
 * partito, disco esterno staccato) non se ne apre un'altra al suo posto: si
 * aspetta qualche secondo e poi si chiede cosa fare. null = uscire.
 */
async function openVaultPath(): Promise<string | null> {
  // Google Drive e simili collegano la loro cartella qualche secondo dopo l'accesso al computer.
  for (let i = 0; i < 8 && resolveVaultPath().missing; i++) await new Promise((r) => setTimeout(r, 1000))
  for (;;) {
    const { path: root, missing } = resolveVaultPath()
    if (!missing) return root
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: 'Quaderno',
      message: 'Non trovo la cartella del quaderno',
      detail: `${root}\n\nSe è in Google Drive (o in un altro servizio cloud), controlla che sia aperto e collegato, poi riprova.`,
      buttons: ['Riprova', "Scegli un'altra cartella…", 'Esci'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    })
    if (response === 2) return null
    if (response === 1) {
      const res = await dialog.showOpenDialog({
        title: 'Scegli la cartella del quaderno',
        buttonLabel: 'Usa questa cartella',
        properties: ['openDirectory', 'createDirectory']
      })
      if (!res.canceled && res.filePaths[0]) writeConfig({ ...readConfig(), vaultPath: res.filePaths[0] })
    }
  }
}

/** Carica l'interfaccia in una finestra. */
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

  // Su Mac i file aperti dal Finder ("Apri con", doppio clic, trascinati sull'icona
  // nel Dock) arrivano con questo evento, anche prima che l'app sia pronta.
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
    // Necessario perché Windows mostri le notifiche (fine del Pomodoro, tempo scaduto).
    if (process.platform === 'win32') app.setAppUserModelId('it.quaderno.app')

    const root = await openVaultPath()
    if (!root) {
      app.quit()
      return
    }
    const vault = new Vault(root, deviceId())
    await vault.init()

    const rendererDir = path.join(__dirname, '../renderer')
    protocol.handle(APP_SCHEME, (req) => {
      const { pathname } = new URL(req.url)
      const file = path.normalize(path.join(rendererDir, decodeURIComponent(pathname)))
      if (!file.startsWith(rendererDir)) return new Response('Vietato', { status: 403 })
      return serveFile(file)
    })

    protocol.handle(ASSET_SCHEME, async (req) => {
      const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''))
      const file = await vault.waitForAsset(id)
      if (!file) return new Response('Non trovato', { status: 404 })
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
    // Modifiche arrivate da un altro computer attraverso Google Drive & co.
    const stopSync = startSync(vault, windows)

    // "Apri con → Quaderno" deve puntare a dove l'app si trova adesso (con calma, dopo l'avvio).
    setTimeout(() => void registerPdfAssociation().catch((err) => console.error('Associazione dei PDF', err)), 3000)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) windows?.restore()
    })

    // Uscendo: sessione delle finestre e scritture in attesa.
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
