import { useEffect, useState } from 'react'
import type { AppCommand, SyncMessage } from '@shared/types'
import { useWorkspace, flushWorkspace, pageTitle } from './store/workspace'
import { useSettings } from './store/settings'
import { contentChangedElsewhere, flushAll } from './store/content'
import { useUi } from './store/ui'
import { useSystemDark } from './lib/hooks'
import { storage, isDesktop } from './lib/storage'
import { isDesktopWin, isMac } from './lib/platform'
import { canOpenWindows, onSync, openWindow } from './lib/windows'
import { importPdfs, openExternalPdfs } from './lib/actions'
import { isPdf } from './lib/files'
import { Sidebar } from './components/Sidebar'
import { Topbar } from './components/Topbar'
import { TabBar, installTabDropTarget } from './components/TabBar'
import { PageHost } from './components/PageHost'
import { QuickSearch } from './components/QuickSearch'
import { CHEAT_KEY, CheatSheetOverlay, toggleCheatSheet } from './components/CheatSheet'
import { TrashDialog } from './components/TrashDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { ImportDialog } from './components/ImportDialog'
import { NewSubjectDialog } from './components/NewSubjectDialog'
import { useStats } from './store/stats'
import { useTimer } from './store/timer'
import { Toasts } from './components/Toasts'
import { Lightbox } from './components/Lightbox'
import { MathPopover } from './editor/MathPopover'

function useTheme(): 'light' | 'dark' {
  const mode = useSettings((s) => s.theme)
  const systemDark = useSystemDark()
  const theme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    // On Windows the window buttons sit on the tab strip: same colors.
    void storage.setTitleBar?.(
      theme === 'dark'
        ? { background: '#202020', symbol: '#d4d4d4' }
        : { background: '#f8f8f7', symbol: '#37352f' }
    )
  }, [theme])
  return theme
}

export async function flushEverything(): Promise<void> {
  await Promise.all([flushAll(), flushWorkspace()])
}

/**
 * Closing the window saves everything. A running timer stops (and the time
 * is recorded) only when quitting the app: otherwise it continues in the other windows.
 */
async function shutdown(info: { last: boolean } = { last: true }): Promise<void> {
  useTimer.getState().windowClosing(info.last)
  await flushEverything()
}

function runCommand(command: AppCommand): void {
  const ws = useWorkspace.getState()
  if (command === 'newTab') ws.newTab()
  else if (command === 'closeTab') ws.closeTab()
  else if (command === 'reopenTab') ws.reopenClosedTab()
  else if (command === 'nextTab') ws.cycleTab(1)
  else if (command === 'prevTab') ws.cycleTab(-1)
  else if (command === 'newWindow' && canOpenWindows) void openWindow({ tabs: [null], active: 0 })
}

/** Messages from the other windows: each goes to the state it concerns. */
function handleSync(msg: SyncMessage): void {
  switch (msg.type) {
    case 'content':
      contentChangedElsewhere(msg.id)
      break
    case 'settings':
      useSettings.getState().receive(msg.settings)
      break
    case 'session':
      useStats.getState().receive(msg.session)
      break
    case 'pdftext': {
      const { id, text } = msg
      void import('./lib/pdfIndex').then((m) => m.receivePdfText(id, text))
      break
    }
    case 'timer':
      useTimer.getState().receive(msg.state)
      break
    case 'command':
      runCommand(msg.command)
      break
    default:
      useWorkspace.getState().applySync(msg)
  }
}

function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.ctrlKey || e.metaKey
      const ws = useWorkspace.getState()
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (e.key === CHEAT_KEY && !mod && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        if (!e.repeat) toggleCheatSheet()
        return
      }
      // --- Tabs and windows ---
      if (mod && !e.altKey && key === 't') {
        e.preventDefault()
        if (e.shiftKey) ws.reopenClosedTab()
        else ws.newTab()
        return
      }
      if (mod && !e.shiftKey && !e.altKey && key === 'w') {
        e.preventDefault()
        ws.closeTab()
        return
      }
      if (mod && e.shiftKey && !e.altKey && key === 'n') {
        e.preventDefault()
        runCommand('newWindow')
        return
      }
      const next =
        (e.ctrlKey && e.key === 'Tab') ||
        (mod && (e.key === 'PageDown' || e.key === 'PageUp')) ||
        (isMac && e.metaKey && e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) ||
        (isMac && e.metaKey && e.shiftKey && (e.code === 'BracketRight' || e.code === 'BracketLeft'))
      if (next) {
        e.preventDefault()
        const back = (e.key === 'Tab' && e.shiftKey) || e.key === 'PageUp' || e.key === 'ArrowLeft' || e.code === 'BracketLeft'
        ws.cycleTab(back ? -1 : 1)
        return
      }
      if (mod && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault()
        const n = Number(e.key)
        ws.activateTab(n === 9 ? ws.tabs.length - 1 : n - 1)
        return
      }
      if (mod && !e.shiftKey && (e.key === 'k' || e.key === 'K' || e.key === 'p' || e.key === 'P')) {
        e.preventDefault()
        useUi.getState().set({ searchOpen: true })
      } else if (mod && !e.shiftKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault()
        const page = ws.createPage('note', null)
        ws.openPage(page.id)
      } else if (mod && e.key === '\\') {
        e.preventDefault()
        const s = useSettings.getState()
        s.set({ sidebarOpen: !s.sidebarOpen })
      } else if (isMac ? e.metaKey && e.key === '[' : e.altKey && e.key === 'ArrowLeft') {
        // On Mac ⌥← moves the cursor by one word: back/forward are ⌘[ and ⌘].
        e.preventDefault()
        ws.goBack()
      } else if (isMac ? e.metaKey && e.key === ']' : e.altKey && e.key === 'ArrowRight') {
        e.preventDefault()
        ws.goForward()
      } else if (mod && e.key === 's') {
        // Saving is automatic: Ctrl+S just forces it.
        e.preventDefault()
        void flushEverything()
      }
    }
    // Side buttons of the mouse: back and forward.
    const onMouse = (e: MouseEvent): void => {
      if (e.button === 3) useWorkspace.getState().goBack()
      if (e.button === 4) useWorkspace.getState().goForward()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [])
}

/** Dragging PDFs into the window (outside a note) imports them as pages. */
function useFileDrop(): boolean {
  const [over, setOver] = useState(false)
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const onEnter = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      depth++
      setOver(true)
    }
    const onLeave = (e: DragEvent): void => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setOver(false)
    }
    const onOver = (e: DragEvent): void => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent): void => {
      depth = 0
      setOver(false)
      if (!hasFiles(e)) return
      // Notes, canvases and the page tree handle the files they receive by
      // themselves (and say so by preventing the default behavior).
      const handled = e.defaultPrevented
      e.preventDefault()
      if (handled) return
      const files = Array.from(e.dataTransfer?.files ?? []).filter(isPdf)
      if (files.length) void importPdfs(files, null)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])
  return over
}

/** The window title (taskbar, ⌘` on Mac) is the one of the active tab. */
function useWindowTitle(): void {
  const title = useWorkspace((s) => (s.activeId ? pageTitle(s.pages[s.activeId]) : 'Home'))
  useEffect(() => {
    document.title = `${title} – Quaderno`
  }, [title])
}

export function App() {
  const ready = useWorkspace((s) => s.ready)
  const loaded = useSettings((s) => s.loaded)
  const sidebarOpen = useSettings((s) => s.sidebarOpen)
  const editorFont = useSettings((s) => s.editorFont)
  const editorSize = useSettings((s) => s.editorSize)
  useTheme()
  useGlobalShortcuts()
  useWindowTitle()
  const dropping = useFileDrop()

  useEffect(() => {
    void useSettings.getState().load()
    void useStats.getState().load()
    // Messages from the other windows arriving during startup are applied afterwards.
    let early: SyncMessage[] | null = []
    const offSync = onSync((msg) => {
      if (early) early.push(msg)
      else handleSync(msg)
    })
    const offTabDrop = installTabDropTarget()
    // PDFs opened from File Explorer ("Open with → Quaderno").
    const takeFiles = (): void => {
      void window.quaderno?.takeOpenFiles().then((files) => files.length && openExternalPdfs(files))
    }
    const offFiles = window.quaderno?.onOpenFiles(() => takeFiles())
    void useWorkspace.getState().init().then((info) => {
      const queued = early ?? []
      early = null
      if (info.timer) useTimer.getState().receive(info.timer)
      for (const msg of queued) handleSync(msg)
      takeFiles()
      // Calmly, after startup: text of PDFs not yet indexed (done by one window only).
      if (info.id === Math.min(info.id, ...info.windows)) {
        setTimeout(() => void import('./lib/pdfIndex').then((m) => m.indexMissingPdfs()), 4000)
      }
    })
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') void flushEverything()
    }
    const onUnload = (): void => void shutdown()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    const off = window.quaderno?.onBeforeClose?.(shutdown)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      off?.()
      offFiles?.()
      offSync()
      offTabDrop()
    }
  }, [])

  if (!ready || !loaded) {
    return <div className="app-loading">Quaderno</div>
  }

  return (
    <div
      className={[
        'app',
        isDesktop ? 'is-desktop' : 'is-web',
        isMac ? 'is-mac' : '',
        isDesktopWin ? 'has-overlay' : '',
        sidebarOpen ? '' : 'no-sidebar',
        dropping ? 'is-dropping' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        ['--editor-font' as string]: editorFont === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)',
        ['--editor-size' as string]: `${editorSize}px`
      }}
    >
      {sidebarOpen && <Sidebar />}
      <main className="main">
        <TabBar />
        <Topbar />
        <PageHost />
        <CheatSheetOverlay />
      </main>
      <QuickSearch />
      <TrashDialog />
      <SettingsDialog />
      <ImportDialog />
      <NewSubjectDialog />
      <Toasts />
      <Lightbox />
      <MathPopover />
      {dropping && <div className="drop-hint">Drop the PDFs to import them into the notebook</div>}
    </div>
  )
}

