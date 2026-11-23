import { InputRule, Node, mergeAttributes, type Editor } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'
import { renderMath, texFromRenderedMath } from '@/lib/katex'
import { useMathEditor } from '@/store/mathEditor'

/**
 * LaTeX formulas: `inlineMath` inside the text, `blockMath` on a line of its own.
 *
 * Both are "atomic" nodes: the document holds only the TeX source (`latex`
 * attribute), while the screen shows the formula rendered by KaTeX. A click
 * opens the small editing window with the live preview.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      insertInlineMath: (latex?: string) => ReturnType
      insertBlockMath: (latex?: string) => ReturnType
      /** Ctrl+M: the selection becomes a formula (or an empty one is created). */
      selectionToMath: () => ReturnType
    }
  }
}

/** Nodes just created empty: the small window opens by itself, only once. */
const autoOpen = new WeakSet<PMNode>()

function openEditor(editor: Editor, getPos: () => number | undefined, dom: HTMLElement, display: boolean): void {
  const pos = getPos()
  if (pos === undefined || !editor.isEditable) return
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return

  const currentPos = (): number | null => {
    const p = getPos()
    return p === undefined ? null : p
  }

  useMathEditor.getState().open({
    anchor: dom,
    latex: node.attrs.latex as string,
    display,
    onChange(latex) {
      const p = currentPos()
      if (p === null) return
      const n = editor.state.doc.nodeAt(p)
      if (!n) return
      editor.view.dispatch(editor.state.tr.setNodeMarkup(p, undefined, { ...n.attrs, latex }))
    },
    onClose(latex) {
      const p = currentPos()
      if (p === null) return
      const n = editor.state.doc.nodeAt(p)
      if (!n) return
      if (!latex.trim()) {
        // A formula left empty is useless: remove it.
        editor.chain().focus().deleteRange({ from: p, to: p + n.nodeSize }).run()
        return
      }
      const after = p + n.nodeSize
      const tr = editor.state.tr
      if (display) {
        // After a formula on its own line, typing continues in the next paragraph.
        const next = editor.state.doc.resolve(after).nodeAfter
        if (!next) tr.insert(after, editor.schema.nodes.paragraph.create())
        tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)))
      } else {
        tr.setSelection(TextSelection.create(tr.doc, after))
      }
      editor.view.dispatch(tr)
      editor.view.focus()
    },
    onDelete() {
      const p = currentPos()
      if (p === null) return
      const n = editor.state.doc.nodeAt(p)
      if (!n) return
      editor.chain().focus().deleteRange({ from: p, to: p + n.nodeSize }).run()
    }
  })
}

function mathNodeView(display: boolean) {
  return ({ node, editor, getPos }: { node: PMNode; editor: Editor; getPos: () => number | undefined }) => {
    const dom: HTMLElement = document.createElement(display ? 'div' : 'span')
    dom.className = display ? 'math-block' : 'math-inline'
    dom.contentEditable = 'false'
    const body = document.createElement(display ? 'div' : 'span')
    body.className = 'math-render'
    dom.appendChild(body)

    let current = node
    const paint = (n: PMNode): void => {
      const latex = (n.attrs.latex as string) ?? ''
      dom.classList.toggle('is-empty', !latex.trim())
      dom.title = latex ? '' : 'Click to write a formula'
      if (!latex.trim()) {
        body.textContent = display ? 'Empty formula — click to write it' : 'formula'
        return
      }
      const res = renderMath(body, latex, display)
      dom.classList.toggle('has-error', !res.ok)
    }
    paint(node)

    dom.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !editor.isEditable) return
      e.preventDefault()
      const pos = getPos()
      if (pos !== undefined) {
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
      }
      openEditor(editor, getPos, dom, display)
    })

    if (autoOpen.has(node)) {
      autoOpen.delete(node)
      // The node enters the page as soon as the current transaction ends.
      setTimeout(() => {
        if (dom.isConnected) openEditor(editor, getPos, dom, display)
      }, 0)
    }

    return {
      dom,
      update(n: PMNode) {
        if (n.type !== current.type) return false
        if (n.attrs.latex !== current.attrs.latex) paint(n)
        current = n
        return true
      },
      selectNode() {
        dom.classList.add('is-selected')
      },
      deselectNode() {
        dom.classList.remove('is-selected')
      },
      stopEvent(e: Event) {
        // Dragging formulas on their own line goes through the block handle.
        return e.type === 'mousedown'
      },
      ignoreMutation: () => true,
      destroy() {
        const t = useMathEditor.getState().target
        if (t?.anchor === dom) useMathEditor.getState().close(true)
      }
    }
  }
}

const latexAttr = {
  latex: {
    default: '',
    parseHTML: (el: HTMLElement) => el.getAttribute('data-latex') ?? '',
    renderHTML: (attrs: Record<string, unknown>) => ({ 'data-latex': attrs.latex })
  }
}

export const InlineMath = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return latexAttr
  },

  parseHTML() {
    return [
      { tag: 'span[data-type="inline-math"]' },
      // Formulas copied from pages that use KaTeX (ChatGPT, Claude, many sites).
      {
        tag: 'span.katex',
        priority: 100,
        getAttrs: (el) => {
          if ((el as HTMLElement).closest('.katex-display')) return false
          const latex = texFromRenderedMath(el as HTMLElement)
          return latex ? { latex } : false
        }
      },
      // MathML with TeX source (Wikipedia).
      {
        tag: 'math',
        priority: 100,
        getAttrs: (el) => {
          if ((el as HTMLElement).getAttribute('display') === 'block') return false
          const latex = texFromRenderedMath(el as HTMLElement)
          return latex ? { latex } : false
        }
      }
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ 'data-type': 'inline-math' }, HTMLAttributes)]
  },

  renderText({ node }) {
    return `$${node.attrs.latex}$`
  },

  addNodeView() {
    return mathNodeView(false) as never
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex = '') =>
        ({ tr, dispatch, state }) => {
          const node = state.schema.nodes.inlineMath.create({ latex })
          if (!latex) autoOpen.add(node)
          if (dispatch) tr.replaceSelectionWith(node)
          return true
        },
      selectionToMath:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to, empty } = state.selection
          const text = empty ? '' : state.doc.textBetween(from, to, ' ')
          const node = state.schema.nodes.inlineMath.create({ latex: text.trim() })
          if (!text.trim()) autoOpen.add(node)
          if (dispatch) tr.replaceRangeWith(from, to, node)
          return true
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-m': () => this.editor.commands.selectionToMath(),
      Enter: () => openSelectedMath(this.editor)
    }
  },

  addInputRules() {
    return [
      // $x^2$ → formula, as soon as the second dollar is typed.
      new InputRule({
        find: /(^|[^$\\\w])\$([^\s$](?:[^$]*[^\s$\\])?)\$$/,
        handler: ({ state, range, match }) => {
          const prefix = match[1] ?? ''
          const latex = match[2]
          const from = range.from + prefix.length
          state.tr.replaceWith(from, range.to, this.type.create({ latex }))
        }
      }),
      // \( ... \) typed by hand.
      new InputRule({
        find: /\\\((.+?)\\\)$/,
        handler: ({ state, range, match }) => {
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex: match[1].trim() }))
        }
      })
    ]
  }
})

function openSelectedMath(editor: Editor): boolean {
  const sel = editor.state.selection
  if (!(sel instanceof NodeSelection)) return false
  const name = sel.node.type.name
  if (name !== 'inlineMath' && name !== 'blockMath') return false
  const dom = editor.view.nodeDOM(sel.from) as HTMLElement | null
  if (!dom) return false
  openEditor(editor, () => sel.from, dom, name === 'blockMath')
  return true
}

export const BlockMath = Node.create({
  name: 'blockMath',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return latexAttr
  },

  parseHTML() {
    return [
      { tag: 'div[data-type="block-math"]' },
      {
        tag: 'span.katex-display',
        priority: 100,
        getAttrs: (el) => {
          const latex = texFromRenderedMath(el as HTMLElement)
          return latex ? { latex } : false
        }
      },
      {
        tag: 'math',
        priority: 100,
        getAttrs: (el) => {
          if ((el as HTMLElement).getAttribute('display') !== 'block') return false
          const latex = texFromRenderedMath(el as HTMLElement)
          return latex ? { latex } : false
        }
      }
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'block-math' }, HTMLAttributes)]
  },

  renderText({ node }) {
    return `$$${node.attrs.latex}$$`
  },

  addNodeView() {
    return mathNodeView(true) as never
  },

  addCommands() {
    return {
      insertBlockMath:
        (latex = '') =>
        ({ tr, dispatch, state }) => {
          const node = state.schema.nodes.blockMath.create({ latex })
          if (!latex) autoOpen.add(node)
          if (!dispatch) return true
          const { $from } = state.selection
          const parent = $from.parent
          // In an empty paragraph the formula takes its place.
          if (parent.type.name === 'paragraph' && parent.content.size === 0 && $from.depth >= 1) {
            const start = $from.before()
            tr.replaceWith(start, start + parent.nodeSize, node)
          } else {
            tr.replaceSelectionWith(node)
          }
          return true
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-m': () => this.editor.commands.insertBlockMath(),
      // "$$" + Enter in an empty paragraph opens a formula on its own line.
      Enter: () => {
        const { $from, empty } = this.editor.state.selection
        if (!empty || $from.parent.type.name !== 'paragraph') return false
        if ($from.parent.textContent !== '$$') return false
        const start = $from.before()
        const node = this.type.create({ latex: '' })
        autoOpen.add(node)
        this.editor.view.dispatch(this.editor.state.tr.replaceWith(start, start + $from.parent.nodeSize, node))
        return true
      }
    }
  },

  addInputRules() {
    return [
      // $$ formula $$ typed in full on one line.
      new InputRule({
        find: /^\$\$([^$]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const $start = state.doc.resolve(range.from)
          const start = $start.before()
          const end = $start.after()
          state.tr.replaceWith(start, end, this.type.create({ latex: match[1].trim() }))
        }
      })
    ]
  }
})

/** Used by the "/" menu and the formatting bar. */
export function markAutoOpen(node: PMNode): void {
  autoOpen.add(node)
}
