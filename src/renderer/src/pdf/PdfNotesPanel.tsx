import { useMemo } from 'react'
import type { Editor } from '@tiptap/react'
import { ExternalLink, X } from 'lucide-react'
import type { DocJSON, PageMeta } from '@shared/types'
import { NoteEditor } from '@/editor/NoteEditor'
import { isInTrash, pageTitle, useWorkspace } from '@/store/workspace'
import { updateContent } from '@/store/content'
import { usePageContent } from '@/pages/usePageContent'

/**
 * Pannello delle note accanto al PDF. Di norma contiene gli appunti propri di
 * questo PDF, ma si può scegliere una qualsiasi nota del quaderno (per esempio
 * gli appunti del corso) e scriverci mentre si legge.
 */

interface Props {
  page: PageMeta
  notes: DocJSON | undefined
  sideNoteId: string | null | undefined
  onNotesChange(doc: DocJSON): void
  onSideNote(id: string | null): void
  onEditor(e: Editor | null): void
  onClose(): void
}

export function PdfNotesPanel({ page, notes, sideNoteId, onNotesChange, onSideNote, onEditor, onClose }: Props) {
  const pages = useWorkspace((s) => s.pages)
  const noteOptions = useMemo(
    () =>
      Object.values(pages)
        .filter((p) => p.kind === 'note' && !isInTrash(pages, p.id))
        .sort((a, b) => pageTitle(a).localeCompare(pageTitle(b))),
    [pages]
  )
  const linked = sideNoteId && pages[sideNoteId] && !isInTrash(pages, sideNoteId) ? pages[sideNoteId] : null

  return (
    <div className="pdf-notes">
      <div className="pdf-notes-head">
        <select
          value={linked ? linked.id : ''}
          title="Dove scrivere gli appunti"
          onChange={(e) => onSideNote(e.target.value || null)}
        >
          <option value="">Note di questo PDF</option>
          <optgroup label="Scrivi in un'altra nota">
            {noteOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.icon ? `${p.icon} ` : ''}
                {pageTitle(p)}
              </option>
            ))}
          </optgroup>
        </select>
        {linked && (
          <button
            className="icon-btn small"
            title="Apri la nota in una nuova scheda (Maiusc+clic: in una nuova finestra)"
            onClick={(e) =>
              e.shiftKey ? useWorkspace.getState().openInNewWindow(linked.id) : useWorkspace.getState().openInNewTab(linked.id)
            }
          >
            <ExternalLink size={15} />
          </button>
        )}
        <button className="icon-btn small" title="Chiudi le note" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="pdf-notes-body">
        {linked ? (
          <LinkedNote key={linked.id} noteId={linked.id} onEditor={onEditor} />
        ) : (
          <NoteEditor
            key={`own-${page.id}`}
            pageId={page.id}
            initial={notes}
            variant="side"
            placeholder="Prendi appunti mentre leggi… Seleziona del testo nel PDF per citarlo qui."
            onReady={onEditor}
            onChange={(doc, editor) => {
              onNotesChange(doc)
              useWorkspace.getState().setSearchText(page.id, editor.getText({ blockSeparator: '\n' }))
            }}
          />
        )}
      </div>
    </div>
  )
}

function LinkedNote({ noteId, onEditor }: { noteId: string; onEditor(e: Editor | null): void }) {
  const content = usePageContent(noteId)
  if (!content) return <div className="page-loading" />
  return (
    <NoteEditor
      pageId={noteId}
      initial={content.doc}
      initialHtml={content.html}
      variant="side"
      onReady={onEditor}
      onChange={(doc, editor) => {
        updateContent(noteId, { doc, html: undefined })
        useWorkspace.getState().setSearchText(noteId, editor.getText({ blockSeparator: '\n' }))
      }}
    />
  )
}
