import { useRef } from 'react'
import { pageLinkProps } from '@/lib/pageLinks'
import { useShallow } from 'zustand/react/shallow'
import type { Editor } from '@tiptap/react'
import type { PageMeta } from '@shared/types'
import { childrenOf, pageTitle, useWorkspace } from '@/store/workspace'
import { updateContent } from '@/store/content'
import { NoteEditor } from '@/editor/NoteEditor'
import { PageIcon } from '@/components/PageIcon'
import { PageHeader } from './PageHeader'
import { usePageContent } from './usePageContent'

/** Cursore all'inizio del testo, subito (senza aspettare il fotogramma successivo). */
function focusStart(editor: Editor | null): void {
  if (!editor || editor.isDestroyed) return
  editor.view.focus()
  editor.commands.setTextSelection(1)
}

export function NotePage({ page }: { page: PageMeta }) {
  const content = usePageContent(page.id)
  const editorRef = useRef<Editor | null>(null)
  const children = useWorkspace(useShallow((s) => childrenOf(s.pages, page.id)))

  return (
    <div className="page-scroll">
      <div className={`note-page ${page.fullWidth ? 'is-full' : ''}`}>
        <PageHeader page={page} onEnter={() => focusStart(editorRef.current)} />
        {content ? (
          <NoteEditor
            key={page.id}
            pageId={page.id}
            initial={content.doc}
            initialHtml={content.html}
            variant="page"
            onReady={(e) => (editorRef.current = e)}
            onChange={(doc, editor) => {
              updateContent(page.id, { doc, html: undefined })
              useWorkspace.getState().setSearchText(page.id, editor.getText({ blockSeparator: '\n' }))
            }}
          />
        ) : (
          <div className="page-loading" />
        )}
        {children.length > 0 && (
          <div className="subpages">
            <div className="subpages-title">Pagine in questa pagina</div>
            {children.map((c) => (
              <button key={c.id} className="subpage" {...pageLinkProps(c.id)}>
                <PageIcon page={c} size={16} />
                <span>{pageTitle(c)}</span>
              </button>
            ))}
          </div>
        )}
        {/* Clic nello spazio vuoto in fondo: il cursore va alla fine del testo. */}
        <div className="page-tail" onClick={() => editorRef.current?.commands.focus('end')} />
      </div>
    </div>
  )
}
