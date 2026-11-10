import { BubbleMenu } from '@tiptap/react/menus'
import { useEditorState, type Editor } from '@tiptap/react'
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Columns2,
  Rows2,
  Merge,
  Split,
  Trash2,
  PanelTop
} from 'lucide-react'

/** Comandi della tabella, sopra la tabella in cui si trova il cursore. */
export function TableBar({ editor }: { editor: Editor }) {
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      merge: e.can().mergeCells(),
      split: e.can().splitCell()
    })
  })

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableBar"
      className="bubble table-bar"
      options={{ placement: 'top-start', offset: 6, flip: false, shift: { padding: 8 } }}
      shouldShow={({ editor: e }) => e.isEditable && e.isActive('table') && e.state.selection.empty}
      getReferencedVirtualElement={() => {
        const { view, state } = editor
        const dom = view.domAtPos(state.selection.from).node as HTMLElement
        const el = (dom.nodeType === 1 ? dom : dom.parentElement)?.closest('.tableWrapper, table') as HTMLElement | null
        if (!el) return null
        return { getBoundingClientRect: () => el.getBoundingClientRect() }
      }}
    >
      <div className="format-buttons" onMouseDown={(e) => e.preventDefault()}>
        <button title="Riga sopra" onClick={() => editor.chain().focus().addRowBefore().run()}>
          <ArrowUpToLine size={15} />
        </button>
        <button title="Riga sotto" onClick={() => editor.chain().focus().addRowAfter().run()}>
          <ArrowDownToLine size={15} />
        </button>
        <button title="Colonna a sinistra" onClick={() => editor.chain().focus().addColumnBefore().run()}>
          <ArrowLeftToLine size={15} />
        </button>
        <button title="Colonna a destra" onClick={() => editor.chain().focus().addColumnAfter().run()}>
          <ArrowRightToLine size={15} />
        </button>
        <span className="sep" />
        <button title="Elimina la riga" onClick={() => editor.chain().focus().deleteRow().run()}>
          <Rows2 size={15} />
          <span className="minus">−</span>
        </button>
        <button title="Elimina la colonna" onClick={() => editor.chain().focus().deleteColumn().run()}>
          <Columns2 size={15} />
          <span className="minus">−</span>
        </button>
        <button title="Riga di intestazione" onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
          <PanelTop size={15} />
        </button>
        {can.merge && (
          <button title="Unisci le celle" onClick={() => editor.chain().focus().mergeCells().run()}>
            <Merge size={15} />
          </button>
        )}
        {can.split && (
          <button title="Dividi la cella" onClick={() => editor.chain().focus().splitCell().run()}>
            <Split size={15} />
          </button>
        )}
        <span className="sep" />
        <button title="Elimina la tabella" className="danger" onClick={() => editor.chain().focus().deleteTable().run()}>
          <Trash2 size={15} />
        </button>
      </div>
    </BubbleMenu>
  )
}
