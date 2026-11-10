import { InputRule, Node, mergeAttributes, type Editor } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'
import { renderMath, texFromRenderedMath } from '@/lib/katex'
import { useMathEditor } from '@/store/mathEditor'

/**
 * Formule LaTeX: `inlineMath` dentro il testo, `blockMath` su una riga a sé.
 *
 * Entrambe sono nodi "atomici": nel documento c'è solo il sorgente TeX
 * (attributo `latex`), mentre a schermo si vede la formula resa da KaTeX.
 * Un clic apre la finestrella di modifica con l'anteprima dal vivo.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      insertInlineMath: (latex?: string) => ReturnType
      insertBlockMath: (latex?: string) => ReturnType
      /** Ctrl+M: la selezione diventa una formula (o se ne crea una vuota). */
      selectionToMath: () => ReturnType
    }
  }
}

/** Nodi appena creati vuoti: la finestrella si apre da sola una volta sola. */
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
        // Una formula lasciata vuota non serve a nulla: si toglie.
        editor.chain().focus().deleteRange({ from: p, to: p + n.nodeSize }).run()
        return
      }
      const after = p + n.nodeSize
      const tr = editor.state.tr
      if (display) {
        // Dopo una formula su riga a sé si continua a scrivere nel paragrafo seguente.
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
      dom.title = latex ? '' : 'Clicca per scrivere una formula'
      if (!latex.trim()) {
        body.textContent = display ? 'Formula vuota — clicca per scriverla' : 'formula'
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
      // Il nodo entra nella pagina appena finisce la transazione in corso.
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
        // Il trascinamento delle formule su riga a sé passa dalla maniglia dei blocchi.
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
      // Formule copiate da pagine che usano KaTeX (ChatGPT, Claude, molti siti).
      {
        tag: 'span.katex',
        priority: 100,
        getAttrs: (el) => {
          if ((el as HTMLElement).closest('.katex-display')) return false
          const latex = texFromRenderedMath(el as HTMLElement)
          return latex ? { latex } : false
        }
      },
      // MathML con sorgente TeX (Wikipedia).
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
      // $x^2$ → formula, appena si digita il secondo dollaro.
      new InputRule({
        find: /(^|[^$\\\w])\$([^\s$](?:[^$]*[^\s$\\])?)\$$/,
        handler: ({ state, range, match }) => {
          const prefix = match[1] ?? ''
          const latex = match[2]
          const from = range.from + prefix.length
          state.tr.replaceWith(from, range.to, this.type.create({ latex }))
        }
      }),
      // \( ... \) scritto a mano.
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
          // In un paragrafo vuoto la formula prende il suo posto.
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
      // "$$" + Invio in un paragrafo vuoto apre una formula su riga a sé.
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
      // $$ formula $$ scritta per intero su una riga.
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

/** Usato dal menu "/" e dalla barra di formattazione. */
export function markAutoOpen(node: PMNode): void {
  autoOpen.add(node)
}
