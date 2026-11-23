import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'
import {
  Copy,
  Heading1,
  Heading2,
  Heading3,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  MessageSquareQuote,
  Pilcrow,
  Repeat2,
  Trash2,
  Code
} from 'lucide-react'
import type { DocJSON } from '@shared/types'
import { buildExtensions, type EditorVariant } from './extensions'
import { FormatBar } from './FormatBar'
import { TableBar } from './TableBar'
import { Menu } from '@/components/Popover'
import { registerFlusher } from '@/store/content'
import { kbd } from '@/lib/platform'

interface Props {
  /** Notebook page the text belongs to (for embedded PDFs). */
  pageId: string | null
  initial: DocJSON | null | undefined
  /** HTML to convert at the first load, if `initial` is missing. */
  initialHtml?: string
  variant: EditorVariant
  placeholder?: string
  editable?: boolean
  autofocus?: boolean
  className?: string
  onChange?(doc: DocJSON, editor: Editor): void
  onReady?(editor: Editor | null): void
}

const SAVE_DEBOUNCE = 250

/**
 * Rich text editor used everywhere: note pages, the notes panel next to the
 * PDF and the text cards of the canvas (in a reduced version).
 */
export function NoteEditor(props: Props) {
  const { variant, editable = true } = props
  const propsRef = useRef(props)
  propsRef.current = props
  const [blockMenu, setBlockMenu] = useState<{ pos: number; anchor: DOMRect } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const extensions = useMemo(
    () =>
      buildExtensions({
        variant,
        placeholder: props.placeholder,
        onBlockMenu: (pos, anchor) => setBlockMenu({ pos, anchor })
      }),
    // Extensions are built only once per editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const editor = useEditor({
    extensions,
    content: props.initial ?? props.initialHtml ?? '',
    editable,
    autofocus: props.autofocus ? 'end' : false,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: `prose prose-${variant}`,
        spellcheck: 'false'
      }
    },
    onCreate({ editor: e }) {
      ;(e.storage as unknown as { quadernoContext: { pageId: string | null } }).quadernoContext.pageId =
        propsRef.current.pageId
      // Content that arrived as HTML is saved right away in the final format.
      if (!propsRef.current.initial && propsRef.current.initialHtml) {
        propsRef.current.onChange?.(e.getJSON() as DocJSON, e)
      }
    },
    onUpdate({ editor: e }) {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        timer.current = null
        if (!e.isDestroyed) propsRef.current.onChange?.(e.getJSON() as DocJSON, e)
      }, SAVE_DEBOUNCE)
    }
  })

  // On leaving (or closing the app) the last pending change is delivered right away.
  useEffect(() => {
    if (!editor) return
    const flush = (): void => {
      if (!timer.current || editor.isDestroyed) return
      clearTimeout(timer.current)
      timer.current = null
      propsRef.current.onChange?.(editor.getJSON() as DocJSON, editor)
    }
    const off = registerFlusher(flush)
    return () => {
      off()
      flush()
    }
  }, [editor])

  // Changing editability is not a text change: no "update" event, otherwise
  // every opening would cause a useless save.
  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false)
  }, [editor, editable])

  // Whoever uses the editor always receives the current instance (even if recreated).
  useEffect(() => {
    if (!editor) return
    propsRef.current.onReady?.(editor)
    return () => propsRef.current.onReady?.(null)
  }, [editor])

  if (!editor) return null

  return (
    <div className={`note-editor note-editor-${variant} ${props.className ?? ''}`}>
      <EditorContent editor={editor} className="note-editor-content" />
      {editable && <FormatBar editor={editor} />}
      {editable && variant !== 'card' && <TableBar editor={editor} />}
      {blockMenu && (
        <BlockMenu editor={editor} pos={blockMenu.pos} anchor={blockMenu.anchor} onClose={() => setBlockMenu(null)} />
      )}
    </div>
  )
}

function BlockMenu({
  editor,
  pos,
  anchor,
  onClose
}: {
  editor: Editor
  pos: number
  anchor: DOMRect
  onClose(): void
}) {
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return null

  const select = (): void => {
    const cur = editor.state.doc.nodeAt(pos)
    if (!cur) return
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
  }
  const turnInto = (fn: (e: Editor) => void): void => {
    // Move the cursor inside the block and apply the transformation.
    editor.chain().focus().setTextSelection(pos + 1).run()
    fn(editor)
  }
  const isText = node.isTextblock || node.type.name === 'listItem' || node.type.name === 'taskItem'

  return (
    <Menu
      anchor={anchor}
      onClose={onClose}
      placement="below"
      items={[
        {
          label: 'Delete',
          icon: Trash2,
          danger: true,
          hint: 'Del',
          onClick: () => {
            select()
            editor.chain().focus().deleteSelection().run()
          }
        },
        {
          label: 'Duplicate',
          icon: Copy,
          hint: kbd('Ctrl+D'),
          onClick: () => {
            const cur = editor.state.doc.nodeAt(pos)
            if (!cur) return
            editor.chain().focus().insertContentAt(pos + cur.nodeSize, cur.toJSON()).run()
          }
        },
        ...(isText
          ? [
              { separator: true },
              {
                label: 'Turn into',
                icon: Repeat2,
                submenu: [
                  { label: 'Text', icon: Pilcrow, onClick: () => turnInto((e) => e.chain().focus().setParagraph().run()) },
                  { label: 'Heading 1', icon: Heading1, onClick: () => turnInto((e) => e.chain().focus().setHeading({ level: 1 }).run()) },
                  { label: 'Heading 2', icon: Heading2, onClick: () => turnInto((e) => e.chain().focus().setHeading({ level: 2 }).run()) },
                  { label: 'Heading 3', icon: Heading3, onClick: () => turnInto((e) => e.chain().focus().setHeading({ level: 3 }).run()) },
                  { label: 'Bulleted list', icon: List, onClick: () => turnInto((e) => e.chain().focus().toggleBulletList().run()) },
                  { label: 'Numbered list', icon: ListOrdered, onClick: () => turnInto((e) => e.chain().focus().toggleOrderedList().run()) },
                  { label: 'To-do list', icon: ListChecks, onClick: () => turnInto((e) => e.chain().focus().toggleTaskList().run()) },
                  { label: 'Quote', icon: MessageSquareQuote, onClick: () => turnInto((e) => e.chain().focus().toggleBlockquote().run()) },
                  { label: 'Callout', icon: Lightbulb, onClick: () => turnInto((e) => e.chain().focus().setCallout().run()) },
                  { label: 'Code', icon: Code, onClick: () => turnInto((e) => e.chain().focus().setCodeBlock().run()) }
                ]
              }
            ]
          : [])
      ]}
    />
  )
}
