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
    setBusy('Importing…')
    try {
      const msg = await job()
      if (msg) toast(msg, 'success')
      useUi.getState().set({ importOpen: false })
    } catch (err) {
      console.error(err)
      toast('Import failed', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal open={open} onClose={close} title="Import into the notebook" className="import-dialog">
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
                        // importPdfs already reports by itself how many PDFs it imported.
                        await importPdfs(files, null)
                        return null
                      })
                    : undefined
                )
              }
            >
              <FileText size={22} />
              <strong>PDF</strong>
              <span>Lecture notes, slides, books: they open in the reader with night mode and highlighters.</span>
            </button>
            <button
              className="import-card"
              onClick={() =>
                void pickFiles('.md,.markdown,.csv,text/markdown').then((files) =>
                  files.length
                    ? run(async () => {
                        const r = await importFiles(files, null, setBusy)
                        return `${r.pages} pages imported`
                      })
                    : undefined
                )
              }
            >
              <FileType size={22} />
              <strong>Markdown files</strong>
              <span>Notes in .md (Obsidian, Typora, ChatGPT…): headings, lists, tables and LaTeX formulas.</span>
            </button>
            <button
              className="import-card"
              onClick={() =>
                void pickFolder().then((files) =>
                  files.length
                    ? run(async () => {
                        const r = await importFiles(files, null, setBusy)
                        const extra = [r.images && `${r.images} images`, r.pdfs && `${r.pdfs} PDFs`].filter(Boolean).join(', ')
                        return `${r.pages} pages imported${extra ? ` (${extra})` : ''}`
                      })
                    : undefined
                )
              }
            >
              <FolderInput size={22} />
              <strong>Folder from Notion</strong>
              <span>
                In Notion: Settings → Export all workspace content → “Markdown & CSV”. Extract the .zip and choose the folder:
                pages, subpages, images and databases are recreated here.
              </span>
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
