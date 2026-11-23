import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { hasMath, looksLikeMarkdown, markdownToHtml } from '@/lib/markdown'

/**
 * "Smart" paste.
 *
 * Text copied from AI chats or from a LaTeX source arrives as plain text with
 * formulas between dollars: it is converted into real blocks (headings,
 * lists, formulas). HTML with already rendered formulas (KaTeX, MathML) does
 * not go through here: the formula nodes recognize it directly.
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
