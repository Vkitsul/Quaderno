import { useEffect, useState } from 'react'
import { FolderOpen, FolderSync, Monitor, Moon, Sun } from 'lucide-react'
import type { VaultInfo } from '@shared/types'
import { useSettings, type ThemeMode } from '@/store/settings'
import { useUi } from '@/store/ui'
import { storage } from '@/lib/storage'
import { Modal } from './Modal'
import { flushAll } from '@/store/content'
import { flushWorkspace } from '@/store/workspace'
import { toast } from '@/store/ui'
import { isMac, kbd } from '@/lib/platform'

/**
 * Moves the notebook to another folder (for example into Google Drive to have
 * it on several computers). The app restarts to read the data from there.
 */
async function changeVault(): Promise<void> {
  await Promise.all([flushAll(), flushWorkspace()])
  let res: { path: string; existing: boolean } | null | undefined
  try {
    res = await storage.chooseVault?.()
  } catch (err) {
    toast(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Operation failed', 'error')
    return
  }
  if (!res) return
  toast(
    res.existing
      ? 'Found a notebook in the chosen folder: restarting to open it…'
      : 'Notebook copied to the new folder: restarting…',
    'success'
  )
  setTimeout(() => void storage.relaunch?.(), 1200)
}

const THEMES: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'Same as system', icon: Monitor },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon }
]

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen)
  const s = useSettings()
  const [vault, setVault] = useState<VaultInfo | null>(null)

  useEffect(() => {
    if (open) void storage.info().then(setVault)
  }, [open])

  return (
    <Modal open={open} onClose={() => useUi.getState().set({ settingsOpen: false })} title="Settings" className="settings-dialog">
      <div className="modal-body settings">
        <section>
          <h3>Appearance</h3>
          <div className="seg">
            {THEMES.map((t) => {
              const Icon = t.icon
              return (
                <button key={t.id} className={s.theme === t.id ? 'on' : ''} onClick={() => s.set({ theme: t.id })}>
                  <Icon size={15} /> {t.label}
                </button>
              )
            })}
          </div>
        </section>

        <section>
          <h3>Note text</h3>
          <div className="settings-row">
            <span>Font</span>
            <div className="seg">
              <button className={s.editorFont === 'sans' ? 'on' : ''} onClick={() => s.set({ editorFont: 'sans' })}>
                Modern
              </button>
              <button
                className={s.editorFont === 'serif' ? 'on' : ''}
                style={{ fontFamily: 'var(--font-serif)' }}
                onClick={() => s.set({ editorFont: 'serif' })}
              >
                Classic
              </button>
            </div>
          </div>
          <div className="settings-row">
            <span>Size</span>
            <input
              type="range"
              className="slider"
              min={13}
              max={22}
              step={1}
              value={s.editorSize}
              style={{ ['--fill' as string]: `${((s.editorSize - 13) / 9) * 100}%` }}
              onChange={(e) => s.set({ editorSize: Number(e.target.value) })}
            />
            <output>{s.editorSize}px</output>
          </div>
        </section>

        <section>
          <h3>Data</h3>
          {vault?.kind === 'disk' ? (
            <>
              <p className="muted">
                Pages, images and PDFs are saved as normal files in this folder. To make a backup, just copy it.
                Keep it inside Google Drive (or OneDrive, iCloud Drive) and choose it on every computer, Windows and
                Mac alike, and Quaderno stays in sync: what you change on one shows up on the others by itself after
                a few seconds.
              </p>
              <div className="vault-path">
                <code>{vault.path}</code>
                <button className="btn small" onClick={() => void storage.openVaultFolder?.()}>
                  <FolderOpen size={14} /> Open
                </button>
                <button className="btn small" onClick={() => void changeVault()}>
                  <FolderSync size={14} /> Change…
                </button>
              </div>
            </>
          ) : (
            <p className="muted">
              You are using the web version: the data stays in this computer's browser. The desktop app instead saves
              everything in a folder on disk.
            </p>
          )}
        </section>

        <section>
          <h3>Shortcuts</h3>
          <div className="shortcuts">
            {[
              ['Ctrl K', 'Search'],
              ['Ctrl N', 'New note'],
              ['Ctrl \\', 'Show/hide sidebar'],
              [isMac ? '⌘[ / ⌘]' : 'Alt ← / →', 'Back / forward'],
              ['/', 'Block menu'],
              ['Ctrl M', 'Inline formula'],
              ['Ctrl Shift M', 'Formula on its own line'],
              ['Ctrl D', 'Duplicate block'],
              ['Ctrl Shift ↑ / ↓', 'Move block'],
              ['Ctrl F', 'Search in PDF'],
              ['Ctrl + / −', 'PDF zoom']
            ].map(([k, v]) => (
              <div key={k} className="shortcut">
                <kbd>{kbd(k)}</kbd>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  )
}
