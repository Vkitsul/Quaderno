import { memo, useMemo } from 'react'
import { markdownToHtml } from '@/lib/markdown'
import { renderMathToString } from '@/lib/katex'

/**
 * Read-only Markdown with formulas, for lessons and questions of a guided
 * course. Packs are plain data files: anything active (scripts, event
 * handlers, frames) is dropped before showing them.
 */
function toHtml(md: string): string {
  const doc = new DOMParser().parseFromString(`<body>${markdownToHtml(md)}</body>`, 'text/html')
  for (const el of Array.from(doc.querySelectorAll('script, style, iframe, object, embed, form, link, meta'))) el.remove()
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      if (/^on/i.test(attr.name) || /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name)
    }
  }
  for (const el of Array.from(doc.querySelectorAll('[data-type="inline-math"], [data-type="block-math"]'))) {
    const display = el.getAttribute('data-type') === 'block-math'
    const latex = el.getAttribute('data-latex') ?? ''
    const box = doc.createElement(display ? 'div' : 'span')
    box.className = display ? 'md-math-block' : 'md-math'
    box.innerHTML = renderMathToString(latex, display)
    el.replaceWith(box)
  }
  for (const a of Array.from(doc.querySelectorAll('a'))) {
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener noreferrer')
  }
  return doc.body.innerHTML
}

export const Md = memo(function Md({ text, className, inline }: { text: string; className?: string; inline?: boolean }) {
  const html = useMemo(() => {
    const out = toHtml(text)
    // A single paragraph shown inline (options, short prompts) loses its <p>.
    return inline ? out.replace(/^<p>([\s\S]*)<\/p>\s*$/, '$1') : out
  }, [text, inline])
  const Tag = inline ? 'span' : 'div'
  return <Tag className={`md ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />
})
