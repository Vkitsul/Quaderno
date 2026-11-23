import { useMemo } from 'react'
import type { Editor } from '@tiptap/react'
import { ExternalLink, X } from 'lucide-react'
import type { DocJSON, PageMeta } from '@shared/types'
import { NoteEditor } from '@/editor/NoteEditor'
import { isInTrash, pageTitle, useWorkspace } from '@/store/workspace'
import { updateContent } from '@/store/content'
import { usePageContent } from '@/pages/usePageContent'

/**
 * Notes panel next to the PDF. It normally holds this PDF's own notes, but any
 * note of the notebook can be chosen (for example the course notes) to write
 * in it while reading.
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
          title="Where to write the notes"
          onChange={(e) => onSideNote(e.target.value || null)}
        >
          <option value="">Notes of this PDF</option>
          <optgroup label="Write in another note">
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
            title="Open the note in a new tab (Shift+click: in a new window)"
            onClick={(e) =>
              e.shiftKey ? useWorkspace.getState().openInNewWindow(linked.id) : useWorkspace.getState().openInNewTab(linked.id)
            }
          >
            <ExternalLink size={15} />
          </button>
        )}
        <button className="icon-btn small" title="Close notes" onClick={onClose}>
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
            placeholder="Take notes while you read… Select text in the PDF to quote it here."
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
