import type { AnyExtension } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { Highlight } from '@tiptap/extension-highlight'
import { Color, TextStyle } from '@tiptap/extension-text-style'
import { TextAlign } from '@tiptap/extension-text-align'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { common, createLowlight } from 'lowlight'
import matlab from 'highlight.js/lib/languages/matlab'
import latex from 'highlight.js/lib/languages/latex'
import haskell from 'highlight.js/lib/languages/haskell'
import scala from 'highlight.js/lib/languages/scala'
import julia from 'highlight.js/lib/languages/julia'
import prolog from 'highlight.js/lib/languages/prolog'
import x86asm from 'highlight.js/lib/languages/x86asm'
import { BlockMath, InlineMath } from './math'
import { ImageBlock, MediaUpload, PdfEmbed, QuadernoContext } from './media'
import { Callout, PdfRef } from './blocks'
import { SmartPaste } from './smartPaste'
import { SlashCommand } from './slash'
import { BlockHandle } from './blockHandle'
import { CodeBlockView } from '../views/CodeBlockView'

const lowlight = createLowlight(common)
lowlight.register({ matlab, latex, haskell, scala, julia, prolog, x86asm })

export type EditorVariant = 'page' | 'side' | 'card'

export interface ExtensionOptions {
  variant: EditorVariant
  placeholder?: string
  onBlockMenu?: (pos: number, anchor: DOMRect) => void
}

export function buildExtensions({ variant, placeholder, onBlockMenu }: ExtensionOptions): AnyExtension[] {
  const list: AnyExtension[] = [
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      dropcursor: { color: 'var(--accent)', width: 3 },
      undoRedo: { depth: 300 }
    }),
    Placeholder.configure({
      showOnlyCurrent: true,
      includeChildren: false,
      placeholder: ({ node }) => {
        if (node.type.name === 'heading') return `Titolo ${node.attrs.level}`
        if (node.type.name === 'detailsSummary') return 'Titolo del blocco a scomparsa'
        if (node.type.name !== 'paragraph') return ''
        return placeholder ?? "Scrivi qualcosa, o '/' per i comandi…"
      }
    }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Subscript,
    Superscript,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: true, lastColumnResizable: false } }),
    CodeBlockLowlight.extend({
      addNodeView() {
        return ReactNodeViewRenderer(CodeBlockView)
      }
    }).configure({ lowlight, defaultLanguage: null }),
    Details.configure({ persist: true }),
    DetailsSummary,
    DetailsContent,
    InlineMath,
    BlockMath,
    ImageBlock,
    PdfEmbed,
    MediaUpload,
    Callout,
    PdfRef,
    SmartPaste,
    SlashCommand,
    QuadernoContext
  ]
  if (variant !== 'card') {
    list.push(BlockHandle.configure({ onMenu: onBlockMenu ?? null }))
  }
  return list
}
