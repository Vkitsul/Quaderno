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
 * Sposta il quaderno in un'altra cartella (per esempio dentro Google Drive per
 * averlo su più computer). L'app si riavvia per leggere i dati da lì.
 */
async function changeVault(): Promise<void> {
  await Promise.all([flushAll(), flushWorkspace()])
  let res: { path: string; existing: boolean } | null | undefined
  try {
    res = await storage.chooseVault?.()
  } catch (err) {
    toast(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Operazione non riuscita', 'error')
    return
  }
  if (!res) return
  toast(
    res.existing
      ? 'Trovato un quaderno nella cartella scelta: riavvio per aprirlo…'
      : 'Quaderno copiato nella nuova cartella: riavvio…',
    'success'
  )
  setTimeout(() => void storage.relaunch?.(), 1200)
}

const THEMES: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'Come il sistema', icon: Monitor },
  { id: 'light', label: 'Chiaro', icon: Sun },
  { id: 'dark', label: 'Scuro', icon: Moon }
]

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen)
  const s = useSettings()
  const [vault, setVault] = useState<VaultInfo | null>(null)

  useEffect(() => {
    if (open) void storage.info().then(setVault)
  }, [open])

  return (
    <Modal open={open} onClose={() => useUi.getState().set({ settingsOpen: false })} title="Impostazioni" className="settings-dialog">
      <div className="modal-body settings">
        <section>
          <h3>Aspetto</h3>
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
          <h3>Testo delle note</h3>
          <div className="settings-row">
            <span>Carattere</span>
            <div className="seg">
              <button className={s.editorFont === 'sans' ? 'on' : ''} onClick={() => s.set({ editorFont: 'sans' })}>
                Moderno
              </button>
              <button
                className={s.editorFont === 'serif' ? 'on' : ''}
                style={{ fontFamily: 'var(--font-serif)' }}
                onClick={() => s.set({ editorFont: 'serif' })}
              >
                Classico
              </button>
            </div>
          </div>
          <div className="settings-row">
            <span>Dimensione</span>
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
          <h3>Dati</h3>
          {vault?.kind === 'disk' ? (
            <>
              <p className="muted">
                Le pagine, le immagini e i PDF sono salvati come file normali in questa cartella. Per fare un backup basta
                copiarla. Tenendola dentro Google Drive (o OneDrive, iCloud Drive) e scegliendola su ogni computer, anche
                fra Windows e Mac, Quaderno resta sincronizzato: ciò che cambi su uno compare da solo sugli altri dopo
                pochi secondi.
              </p>
              <div className="vault-path">
                <code>{vault.path}</code>
                <button className="btn small" onClick={() => void storage.openVaultFolder?.()}>
                  <FolderOpen size={14} /> Apri
                </button>
                <button className="btn small" onClick={() => void changeVault()}>
                  <FolderSync size={14} /> Cambia…
                </button>
              </div>
            </>
          ) : (
            <p className="muted">
              Stai usando la versione web: i dati restano nel browser di questo computer. L'app desktop salva invece tutto in
              una cartella sul disco.
            </p>
          )}
        </section>

        <section>
          <h3>Scorciatoie</h3>
          <div className="shortcuts">
            {[
              ['Ctrl K', 'Cerca'],
              ['Ctrl N', 'Nuova nota'],
              ['Ctrl \\', 'Mostra/nascondi barra laterale'],
              [isMac ? '⌘[ / ⌘]' : 'Alt ← / →', 'Indietro / avanti'],
              ['/', 'Menu dei blocchi'],
              ['Ctrl M', 'Formula nel testo'],
              ['Ctrl Maiusc M', 'Formula su riga a sé'],
              ['Ctrl D', 'Duplica il blocco'],
              ['Ctrl Maiusc ↑ / ↓', 'Sposta il blocco'],
              ['Ctrl F', 'Cerca nel PDF'],
              ['Ctrl + / −', 'Zoom del PDF']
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
