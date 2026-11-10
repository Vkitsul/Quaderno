import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { hasMath, looksLikeMarkdown, markdownToHtml } from '@/lib/markdown'

/**
 * Incolla "intelligente".
 *
 * Il testo copiato dalle chat con l'IA o da un sorgente LaTeX arriva come testo
 * semplice con le formule fra dollari: lo si converte in blocchi veri (titoli,
 * elenchi, formule). L'HTML con formule già rese (KaTeX, MathML) non passa da
 * qui: lo riconoscono direttamente i nodi formula.
 */
export const SmartPaste = Extension.create({
  name: 'smartPaste',

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('smartPaste'),
        props: {
          handlePaste(view, event) {
            const cd = event.clipboardData
            if (!cd || cd.files.length > 0) return false
            const text = cd.getData('text/plain')
            if (!text) return false
            if (view.state.selection.$from.parent.type.spec.code) return false
            const html = cd.getData('text/html')
            if (html && /class="?[^"]*katex|<math[\s>]/i.test(html)) return false
            const math = hasMath(text)
            if (!math && (html || !looksLikeMarkdown(text))) return false
            editor.commands.insertContent(markdownToHtml(text), {
              parseOptions: { preserveWhitespace: false }
            })
            return true
          }
        }
      })
    ]
  }
})
