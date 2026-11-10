import { useState } from 'react'
import { FileText, FileType, FolderInput, Loader2 } from 'lucide-react'
import { useUi, toast } from '@/store/ui'
import { pickFiles, pickFolder } from '@/lib/files'
import { importPdfs } from '@/lib/actions'
import { importFiles } from '@/lib/importer'
import { Modal } from './Modal'

export function ImportDialog() {
  const open = useUi((s) => s.importOpen)
  const [busy, setBusy] = useState<string | null>(null)
  const close = (): void => {
    if (!busy) useUi.getState().set({ importOpen: false })
  }

  const run = async (job: () => Promise<string | null>): Promise<void> => {
    setBusy('Importazione in corso…')
    try {
      const msg = await job()
      if (msg) toast(msg, 'success')
      useUi.getState().set({ importOpen: false })
    } catch (err) {
      console.error(err)
      toast('Importazione non riuscita', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal open={open} onClose={close} title="Importa nel quaderno" className="import-dialog">
      <div className="modal-body">
        {busy ? (
          <div className="import-busy">
            <Loader2 size={20} className="spin" /> {busy}
          </div>
        ) : (
          <div className="import-options">
            <button
              className="import-card"
              onClick={() =>
                void pickFiles('application/pdf,.pdf').then((files) =>
                  files.length
                    ? run(async () => {
                        // importPdfs avvisa già da sé quanti PDF ha importato.
                        await importPdfs(files, null)
                        return null
                      })
                    : undefined
                )
              }
            >
              <FileText size={22} />
              <strong>PDF</strong>
              <span>Dispense, slide, libri: si aprono nel lettore con modalità notte ed evidenziatori.</span>
            </button>
            <button
              className="import-card"
              onClick={() =>
                void pickFiles('.md,.markdown,.csv,text/markdown').then((files) =>
                  files.length
                    ? run(async () => {
                        const r = await importFiles(files, null, setBusy)
                        return `${r.pages} pagine importate`
                      })
                    : undefined
                )
              }
            >
              <FileType size={22} />
              <strong>File Markdown</strong>
              <span>Note in .md (Obsidian, Typora, ChatGPT…): titoli, elenchi, tabelle e formule LaTeX.</span>
            </button>
            <button
              className="import-card"
              onClick={() =>
                void pickFolder().then((files) =>
                  files.length
                    ? run(async () => {
                        const r = await importFiles(files, null, setBusy)
                        const extra = [r.images && `${r.images} immagini`, r.pdfs && `${r.pdfs} PDF`].filter(Boolean).join(', ')
                        return `${r.pages} pagine importate${extra ? ` (${extra})` : ''}`
                      })
                    : undefined
                )
              }
            >
              <FolderInput size={22} />
              <strong>Cartella da Notion</strong>
              <span>
                In Notion: Impostazioni → Esporta tutto il contenuto → “Markdown e CSV”. Estrai lo .zip e scegli la cartella:
                pagine, sottopagine, immagini e database vengono ricreati qui.
              </span>
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
