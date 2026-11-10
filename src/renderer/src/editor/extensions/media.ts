import { Extension, Node, mergeAttributes, type Editor } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { storage } from '@/lib/storage'
import { isImage, isPdf, pickFiles } from '@/lib/files'
import { toast } from '@/store/ui'
import { ImageView } from '../views/ImageView'
import { PdfEmbedView } from '../views/PdfEmbedView'

/**
 * Immagini e PDF dentro le note.
 *
 * Il documento conserva solo l'identificatore del file nell'archivio
 * (`assetId`) più le scelte di impaginazione: larghezza, allineamento e se il
 * testo deve scorrere intorno. Si spostano con la maniglia dei blocchi o
 * trascinandoli, si ridimensionano dai bordi.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    media: {
      /** Apre la scelta dei file e inserisce immagini o PDF. */
      pickAndInsertMedia: (kind: 'image' | 'pdf') => ReturnType
    }
  }
}

/** Contesto dell'editor: in quale pagina del quaderno si trova. */
export const QuadernoContext = Extension.create<object, { pageId: string | null }>({
  name: 'quadernoContext',
  addStorage() {
    return { pageId: null }
  }
})

export const ImageBlock = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      assetId: { default: null, parseHTML: (el) => el.getAttribute('data-asset-id') },
      src: {
        default: null,
        parseHTML: (el) => (el.getAttribute('data-asset-id') ? null : el.getAttribute('src'))
      },
      alt: { default: '' },
      width: {
        default: null,
        parseHTML: (el) => {
          const w = parseInt(el.getAttribute('width') ?? el.style.width ?? '', 10)
          return Number.isFinite(w) && w > 0 ? w : null
        }
      },
      align: { default: 'center', parseHTML: (el) => el.getAttribute('data-align') ?? 'center' },
      wrap: { default: null, parseHTML: (el) => el.getAttribute('data-wrap') },
      caption: { default: '', parseHTML: (el) => el.getAttribute('data-caption') ?? '' }
    }
  },

  parseHTML() {
    return [{ tag: 'img[src]' }, { tag: 'img[data-asset-id]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const { assetId, src, alt, width, align, wrap, caption } = node.attrs
    return [
      'img',
      mergeAttributes(HTMLAttributes, {
        src: src ?? '',
        alt,
        width: width ?? undefined,
        'data-asset-id': assetId ?? undefined,
        'data-align': align,
        'data-wrap': wrap ?? undefined,
        'data-caption': caption || undefined
      })
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },

  addCommands() {
    return {
      pickAndInsertMedia:
        (kind) =>
        ({ editor }) => {
          void pickFiles(kind === 'image' ? 'image/*' : 'application/pdf,.pdf').then((files) => {
            if (files.length) void insertFiles(editor, files, editor.state.selection.from)
          })
          return true
        }
    }
  }
})

export const PdfEmbed = Node.create({
  name: 'pdfEmbed',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      assetId: { default: null, parseHTML: (el) => el.getAttribute('data-asset-id') },
      name: { default: 'Documento.pdf', parseHTML: (el) => el.getAttribute('data-name') ?? 'Documento.pdf' },
      page: { default: 1, parseHTML: (el) => Number(el.getAttribute('data-page') ?? 1) || 1 },
      height: { default: 560, parseHTML: (el) => Number(el.getAttribute('data-height') ?? 560) || 560 },
      width: { default: null, parseHTML: (el) => Number(el.getAttribute('data-width')) || null }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="pdf-embed"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'pdf-embed',
        'data-asset-id': node.attrs.assetId,
        'data-name': node.attrs.name,
        'data-page': node.attrs.page,
        'data-height': node.attrs.height,
        'data-width': node.attrs.width ?? undefined
      })
    ]
  },

  renderText({ node }) {
    return `[PDF: ${node.attrs.name}]`
  },

  addNodeView() {
    const factory = ReactNodeViewRenderer(PdfEmbedView)
    // Dentro il PDF incorporato il mouse deve selezionare il testo del PDF, non
    // il blocco: ProseMirror non deve vedere né i clic né la selezione nativa.
    const inBody = (t: EventTarget | globalThis.Node | null): boolean =>
      Boolean(t && (t instanceof Element ? t : (t as globalThis.Node).parentElement)?.closest('.pdf-embed-body'))
    return (props) => {
      const view = factory(props) as unknown as {
        stopEvent(e: Event): boolean
        ignoreMutation(m: MutationRecord | { type: 'selection'; target: globalThis.Node }): boolean
      }
      const stop = view.stopEvent.bind(view)
      const ignore = view.ignoreMutation.bind(view)
      view.stopEvent = (e) => (inBody(e.target) ? true : stop(e))
      view.ignoreMutation = (m) => (inBody(m.target) ? true : ignore(m))
      return view as never
    }
  }
})

/** Carica i file nell'archivio e li inserisce come blocchi a partire da `pos`. */
export async function insertFiles(editor: Editor, files: File[], pos: number): Promise<void> {
  const accepted = files.filter((f) => isImage(f) || isPdf(f))
  if (!accepted.length) {
    if (files.length) toast('Si possono inserire solo immagini e PDF.', 'error')
    return
  }
  let at = pos
  for (const f of accepted) {
    try {
      const meta = await storage.putAsset(f, f.name || (isImage(f) ? 'immagine.png' : 'documento.pdf'))
      const node = isImage(f)
        ? editor.schema.nodes.image.create({ assetId: meta.id, alt: f.name })
        : editor.schema.nodes.pdfEmbed.create({ assetId: meta.id, name: f.name })
      if (editor.isDestroyed) return
      const size = editor.state.doc.content.size
      editor.chain().insertContentAt(Math.min(at, size), node.toJSON()).run()
      at = editor.state.selection.to
    } catch (err) {
      console.error(err)
      toast(`Impossibile caricare ${f.name}`, 'error')
    }
  }
}

/** Incolla e trascina di file dentro l'editor. */
export const MediaUpload = Extension.create({
  name: 'mediaUpload',
  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('mediaUpload'),
        props: {
          handlePaste(view, event) {
            const files = Array.from(event.clipboardData?.files ?? [])
            if (!files.length) return false
            void insertFiles(editor, files, view.state.selection.from)
            return true
          },
          handleDrop(view, event, _slice, moved) {
            if (moved) return false
            const files = Array.from(event.dataTransfer?.files ?? [])
            if (!files.length) return false
            event.preventDefault()
            const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
            void insertFiles(editor, files, hit?.pos ?? view.state.selection.from)
            return true
          }
        }
      })
    ]
  }
})
