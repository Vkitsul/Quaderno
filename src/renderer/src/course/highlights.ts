/**
 * The student's highlights in a lesson. They are saved as plain text and
 * found again in the lesson every time it is shown, so they survive a newer
 * pack as long as the sentence is still there. Formulas are left out: a
 * highlight may contain one, but only the words around it are marked.
 */

const SKIP = 'svg, .katex, .md-math, .md-math-block'

function textNodes(root: HTMLElement): Text[] {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const out: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(n as Text).parentElement?.closest(SKIP)) out.push(n as Text)
  }
  return out
}

/** The text of the selection inside `root`, formulas left out, or null when there is none. */
export function selectedText(root: HTMLElement, range: Range): string | null {
  if (!root.contains(range.commonAncestorContainer)) return null
  let text = ''
  for (const node of textNodes(root)) {
    if (!range.intersectsNode(node)) continue
    const start = node === range.startContainer ? range.startOffset : 0
    const end = node === range.endContainer ? range.endOffset : node.data.length
    text += node.data.slice(start, end)
  }
  text = text.trim()
  return text.length >= 3 ? text : null
}

/** Wraps each highlight found in the text with a <mark>. */
export function applyHighlights(root: HTMLElement, highlights: string[]): void {
  const doc = root.ownerDocument
  highlights.forEach((h, hi) => {
    const nodes = textNodes(root)
    const full = nodes.map((n) => n.data).join('')
    const at = full.indexOf(h)
    if (at < 0) return
    const end = at + h.length
    let pos = 0
    for (const node of nodes) {
      const from = pos
      const to = pos + node.data.length
      pos = to
      if (to <= at || from >= end) continue
      const a = Math.max(at, from) - from
      const b = Math.min(end, to) - from
      if (!node.data.slice(a, b).trim()) continue
      const mid = a > 0 ? node.splitText(a) : node
      if (b - a < mid.data.length) mid.splitText(b - a)
      const mark = doc.createElement('mark')
      mark.className = 'my-hl'
      mark.dataset.h = String(hi)
      mid.replaceWith(mark)
      mark.append(mid)
    }
  })
}
