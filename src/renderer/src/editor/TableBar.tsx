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

/** Table commands, above the table the cursor is in. */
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
        <button title="Row above" onClick={() => editor.chain().focus().addRowBefore().run()}>
          <ArrowUpToLine size={15} />
        </button>
        <button title="Row below" onClick={() => editor.chain().focus().addRowAfter().run()}>
          <ArrowDownToLine size={15} />
        </button>
        <button title="Column on the left" onClick={() => editor.chain().focus().addColumnBefore().run()}>
          <ArrowLeftToLine size={15} />
        </button>
        <button title="Column on the right" onClick={() => editor.chain().focus().addColumnAfter().run()}>
          <ArrowRightToLine size={15} />
        </button>
        <span className="sep" />
        <button title="Delete row" onClick={() => editor.chain().focus().deleteRow().run()}>
          <Rows2 size={15} />
          <span className="minus">−</span>
        </button>
        <button title="Delete column" onClick={() => editor.chain().focus().deleteColumn().run()}>
          <Columns2 size={15} />
          <span className="minus">−</span>
        </button>
        <button title="Header row" onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
          <PanelTop size={15} />
        </button>
        {can.merge && (
          <button title="Merge cells" onClick={() => editor.chain().focus().mergeCells().run()}>
            <Merge size={15} />
          </button>
        )}
        {can.split && (
          <button title="Split cell" onClick={() => editor.chain().focus().splitCell().run()}>
            <Split size={15} />
          </button>
        )}
        <span className="sep" />
        <button title="Delete table" className="danger" onClick={() => editor.chain().focus().deleteTable().run()}>
          <Trash2 size={15} />
        </button>
      </div>
    </BubbleMenu>
  )
}
