import { useRef, useState } from 'react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useEditorState, type Editor } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'
import {
  Bold,
  ChevronDown,
  Code,
  Highlighter,
  Italic,
  Link2,
  Sigma,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  Baseline,
  Check,
  Unlink
} from 'lucide-react'
import { Menu, Popover } from '@/components/Popover'
import { kbd } from '@/lib/platform'

/**
 * Barra di formattazione che compare selezionando del testo.
 */

export const HIGHLIGHTS: [string, string][] = [
  ['Giallo', 'var(--hl-yellow)'],
  ['Verde', 'var(--hl-green)'],
  ['Azzurro', 'var(--hl-blue)'],
  ['Rosa', 'var(--hl-pink)'],
  ['Arancione', 'var(--hl-orange)'],
  ['Viola', 'var(--hl-purple)']
]

export const TEXT_COLORS: [string, string][] = [
  ['Rosso', 'var(--tc-red)'],
  ['Arancione', 'var(--tc-orange)'],
  ['Verde', 'var(--tc-green)'],
  ['Blu', 'var(--tc-blue)'],
  ['Viola', 'var(--tc-purple)'],
  ['Grigio', 'var(--tc-gray)']
]

function blockLabel(editor: Editor): string {
  if (editor.isActive('heading', { level: 1 })) return 'Titolo 1'
  if (editor.isActive('heading', { level: 2 })) return 'Titolo 2'
  if (editor.isActive('heading', { level: 3 })) return 'Titolo 3'
  if (editor.isActive('taskList')) return 'Da fare'
  if (editor.isActive('bulletList')) return 'Elenco'
  if (editor.isActive('orderedList')) return 'Numerato'
  if (editor.isActive('blockquote')) return 'Citazione'
  return 'Testo'
}

export function FormatBar({ editor }: { editor: Editor }) {
  const [linkMode, setLinkMode] = useState(false)
  const [linkValue, setLinkValue] = useState('')
  const [menu, setMenu] = useState<null | 'block' | 'highlight' | 'color'>(null)
  const anchorRef = useRef<{ block: HTMLButtonElement | null; hl: HTMLButtonElement | null; color: HTMLButtonElement | null }>({
    block: null,
    hl: null,
    color: null
  })

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      highlight: e.isActive('highlight'),
      sub: e.isActive('subscript'),
      sup: e.isActive('superscript'),
      block: blockLabel(e),
      href: (e.getAttributes('link').href as string | undefined) ?? ''
    })
  })

  const applyLink = (): void => {
    const url = linkValue.trim()
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: /^[a-z]+:/i.test(url) ? url : `https://${url}` }).run()
    setLinkMode(false)
  }

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="formatBar"
      className="bubble format-bar"
      options={{ placement: 'top', offset: 8, flip: true, shift: { padding: 8 }, onHide: () => setLinkMode(false) }}
      shouldShow={({ editor: e, state, from, to }) => {
        if (!e.isEditable || from === to) return false
        if (state.selection instanceof NodeSelection) return false
        if (e.isActive('codeBlock')) return false
        return state.doc.textBetween(from, to, ' ').trim().length > 0
      }}
    >
      {linkMode ? (
        <div className="format-link">
          <input
            autoFocus
            value={linkValue}
            placeholder="Incolla o scrivi un indirizzo…"
            onChange={(e) => setLinkValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              }
              if (e.key === 'Escape') setLinkMode(false)
            }}
          />
          <button title="Applica" onClick={applyLink}>
            <Check size={15} />
          </button>
          {s.link && (
            <button
              title="Rimuovi il link"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run()
                setLinkMode(false)
              }}
            >
              <Unlink size={15} />
            </button>
          )}
        </div>
      ) : (
        <div className="format-buttons" onMouseDown={(e) => e.target instanceof HTMLInputElement || e.preventDefault()}>
          <button
            className="format-block"
            ref={(el) => {
              anchorRef.current.block = el
            }}
            onClick={() => setMenu(menu === 'block' ? null : 'block')}
          >
            {s.block} <ChevronDown size={13} />
          </button>
          <span className="sep" />
          <button className={s.bold ? 'on' : ''} title={kbd('Grassetto (Ctrl+B)')} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold size={15} />
          </button>
          <button className={s.italic ? 'on' : ''} title={kbd('Corsivo (Ctrl+I)')} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic size={15} />
          </button>
          <button
            className={s.underline ? 'on' : ''}
            title={kbd('Sottolineato (Ctrl+U)')}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline size={15} />
          </button>
          <button className={s.strike ? 'on' : ''} title="Barrato" onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough size={15} />
          </button>
          <button className={s.code ? 'on' : ''} title={kbd('Codice (Ctrl+E)')} onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code size={15} />
          </button>
          <button
            className={s.link ? 'on' : ''}
            title="Link"
            onClick={() => {
              setLinkValue(s.href)
              setLinkMode(true)
            }}
          >
            <Link2 size={15} />
          </button>
          <span className="sep" />
          <button title={kbd('Trasforma in formula (Ctrl+M)')} onClick={() => editor.chain().focus().selectionToMath().run()}>
            <Sigma size={15} />
          </button>
          <button className={s.sub ? 'on' : ''} title="Pedice" onClick={() => editor.chain().focus().toggleSubscript().run()}>
            <Subscript size={15} />
          </button>
          <button className={s.sup ? 'on' : ''} title="Apice" onClick={() => editor.chain().focus().toggleSuperscript().run()}>
            <Superscript size={15} />
          </button>
          <span className="sep" />
          <button
            className={s.highlight ? 'on' : ''}
            title="Evidenzia"
            ref={(el) => {
              anchorRef.current.hl = el
            }}
            onClick={() => setMenu(menu === 'highlight' ? null : 'highlight')}
          >
            <Highlighter size={15} />
          </button>
          <button
            title="Colore del testo"
            ref={(el) => {
              anchorRef.current.color = el
            }}
            onClick={() => setMenu(menu === 'color' ? null : 'color')}
          >
            <Baseline size={15} />
          </button>
        </div>
      )}

      {menu === 'block' && anchorRef.current.block && (
        <Menu
          anchor={anchorRef.current.block.getBoundingClientRect()}
          onClose={() => setMenu(null)}
          ignore={[anchorRef.current.block]}
          items={[
            { label: 'Testo', onClick: () => editor.chain().focus().setParagraph().run() },
            { label: 'Titolo 1', onClick: () => editor.chain().focus().setHeading({ level: 1 }).run() },
            { label: 'Titolo 2', onClick: () => editor.chain().focus().setHeading({ level: 2 }).run() },
            { label: 'Titolo 3', onClick: () => editor.chain().focus().setHeading({ level: 3 }).run() },
            { label: 'Elenco puntato', onClick: () => editor.chain().focus().toggleBulletList().run() },
            { label: 'Elenco numerato', onClick: () => editor.chain().focus().toggleOrderedList().run() },
            { label: 'Da fare', onClick: () => editor.chain().focus().toggleTaskList().run() },
            { label: 'Citazione', onClick: () => editor.chain().focus().toggleBlockquote().run() }
          ]}
        />
      )}
      {(menu === 'highlight' || menu === 'color') && (
        <Popover
          anchor={(menu === 'highlight' ? anchorRef.current.hl : anchorRef.current.color)!.getBoundingClientRect()}
          onClose={() => setMenu(null)}
          ignore={[anchorRef.current.hl, anchorRef.current.color]}
          className="swatches"
        >
          <div className="swatch-grid" onMouseDown={(e) => e.preventDefault()}>
            {(menu === 'highlight' ? HIGHLIGHTS : TEXT_COLORS).map(([name, value]) => (
              <button
                key={name}
                title={name}
                className="swatch-btn"
                onClick={() => {
                  if (menu === 'highlight') editor.chain().focus().setHighlight({ color: value }).run()
                  else editor.chain().focus().setColor(value).run()
                  setMenu(null)
                }}
              >
                <span
                  className="swatch-dot"
                  style={menu === 'highlight' ? { background: value } : { color: value }}
                >
                  {menu === 'color' ? 'A' : ''}
                </span>
              </button>
            ))}
            <button
              className="swatch-btn"
              title="Nessuno"
              onClick={() => {
                if (menu === 'highlight') editor.chain().focus().unsetHighlight().run()
                else editor.chain().focus().unsetColor().run()
                setMenu(null)
              }}
            >
              <span className="swatch-dot none">⌀</span>
            </button>
          </div>
        </Popover>
      )}
    </BubbleMenu>
  )
}
