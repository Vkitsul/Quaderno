import { memo, useMemo, useRef } from 'react'
import { markdownToHtml } from '@/lib/markdown'
import { renderMathToString } from '@/lib/katex'
import { applyHighlights } from './highlights'
import { linkTerms, termIndex, useCourseLinks, useGlossaryHover, type TermIndex } from './links'

/**
 * Read-only Markdown with formulas, for lessons and questions of a guided
 * course. Packs are plain data files: anything active (scripts, event
 * handlers, frames) is dropped before showing them.
 */
function toHtml(md: string, terms: TermIndex | null, highlights: string[]): string {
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
  // Worked examples stand out from the explanation.
  for (const q of Array.from(doc.querySelectorAll('blockquote'))) {
    if (/^\s*(Esempio|Example)\b/.test(q.textContent ?? '')) q.className = 'is-example'
  }
  if (terms) linkTerms(doc.body, terms)
  if (highlights.length) applyHighlights(doc.body, highlights)
  return doc.body.innerHTML
}

/**
 * `link`: inside a guided course, the glossary terms of the text get a hover
 * card (definition, unit, pages of the book). Off for questions and options,
 * where a definition could give the answer away.
 */
export const Md = memo(function Md({
  text,
  className,
  inline,
  link,
  highlights
}: {
  text: string
  className?: string
  inline?: boolean
  link?: boolean
  /** The student's highlights, marked in the text. */
  highlights?: string[]
}) {
  const links = useCourseLinks()
  const pack = link ? links?.data.pack : undefined
  const terms = useMemo(() => (pack ? termIndex(pack) : null), [pack])
  const hlKey = JSON.stringify(highlights ?? [])
  const html = useMemo(() => {
    const out = toHtml(text, terms, JSON.parse(hlKey) as string[])
    // A single paragraph shown inline (options, short prompts) loses its <p>.
    return inline ? out.replace(/^<p>([\s\S]*)<\/p>\s*$/, '$1') : out
  }, [text, inline, terms, hlKey])
  const ref = useRef<HTMLElement>(null)
  const card = useGlossaryHover(ref, terms ? links : null)
  const Tag = inline ? 'span' : 'div'
  return (
    <>
      <Tag ref={ref as React.RefObject<HTMLDivElement>} className={`md ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />
      {card}
    </>
  )
})
