import { Node, mergeAttributes } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { CalloutView } from '../views/CalloutView'
import { useWorkspace } from '@/store/workspace'

/**
 * Blocchi propri di Quaderno: riquadri evidenziati (callout) e riferimenti a
 * una pagina di un PDF.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { emoji?: string; color?: string }) => ReturnType
    }
    pdfRef: {
      insertPdfRef: (attrs: { pageId: string; page: number; label: string }) => ReturnType
    }
  }
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  draggable: false,

  addAttributes() {
    return {
      emoji: { default: '💡', parseHTML: (el) => el.getAttribute('data-emoji') ?? '💡' },
      color: { default: 'gray', parseHTML: (el) => el.getAttribute('data-color') ?? 'gray' }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }, { tag: 'aside' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'callout',
        'data-emoji': node.attrs.emoji,
        'data-color': node.attrs.color
      }),
      0
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView)
  },

  addCommands() {
    return {
      setCallout:
        (attrs) =>
        ({ commands }) =>
          commands.wrapIn(this.name, attrs)
    }
  }
})

/** Collegamento a una pagina di un PDF del quaderno ("📄 Lezione 3 · p. 12"). */
export const PdfRef = Node.create({
  name: 'pdfRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      pageId: { default: null, parseHTML: (el) => el.getAttribute('data-page-id') },
      page: { default: 1, parseHTML: (el) => Number(el.getAttribute('data-pdf-page') ?? 1) || 1 },
      label: { default: '', parseHTML: (el) => el.getAttribute('data-label') ?? '' }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="pdf-ref"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'pdf-ref',
        'data-page-id': node.attrs.pageId,
        'data-pdf-page': node.attrs.page,
        'data-label': node.attrs.label
      }),
      `${node.attrs.label} · p. ${node.attrs.page}`
    ]
  },

  renderText({ node }) {
    return `[${node.attrs.label}, p. ${node.attrs.page}]`
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span')
      dom.className = 'pdf-ref'
      dom.contentEditable = 'false'
      const paint = (n: typeof node): void => {
        const page = useWorkspace.getState().pages[n.attrs.pageId as string]
        const label = page?.title || (n.attrs.label as string) || 'PDF'
        dom.textContent = `📄 ${label} · p. ${n.attrs.page}`
        dom.title = `Apri ${label} alla pagina ${n.attrs.page}`
        dom.classList.toggle('is-missing', !page)
      }
      paint(node)
      let current = node
      dom.addEventListener('click', (e) => {
        e.preventDefault()
        const id = current.attrs.pageId as string
        if (id && useWorkspace.getState().pages[id]) {
          useWorkspace.getState().openPage(id, { pdfPage: current.attrs.page as number })
        }
      })
      return {
        dom,
        update(n) {
          if (n.type !== current.type) return false
          current = n
          paint(n)
          return true
        },
        ignoreMutation: () => true
      }
    }
  },

  addCommands() {
    return {
      insertPdfRef:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs })
    }
  }
})
