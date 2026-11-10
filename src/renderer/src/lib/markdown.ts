import { Marked, type Tokens } from 'marked'

/**
 * Markdown (con formule) → HTML che l'editor sa leggere.
 *
 * Serve in due casi: quando si incolla testo copiato da ChatGPT, Claude o da
 * un file .tex, e quando si importano file .md (per esempio l'esportazione di
 * Notion). Le formule fra `$…$`, `$$…$$`, `\(…\)`, `\[…\]` e gli ambienti
 * `\begin{align}…` diventano nodi formula veri invece di testo.
 */

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const inlineMathHtml = (latex: string): string =>
  `<span data-type="inline-math" data-latex="${escapeAttr(latex.trim())}"></span>`
const blockMathHtml = (latex: string): string =>
  `<div data-type="block-math" data-latex="${escapeAttr(latex.trim())}"></div>`

const ENV_RE = /^\\begin\{(equation|align|gather|multline|eqnarray|alignat|flalign)(\*?)\}[\s\S]+?\\end\{\1\2\}/

const marked = new Marked({
  gfm: true,
  breaks: false,
  extensions: [
    {
      name: 'blockMath',
      level: 'block',
      start(src) {
        const i = src.search(/^ {0,3}(\$\$|\\\[|\\begin\{)/m)
        return i < 0 ? undefined : i
      },
      tokenizer(src) {
        let m = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src)
        if (m) return { type: 'blockMath', raw: m[0], text: m[1] }
        m = /^ {0,3}\\\[([\s\S]+?)\\\][ \t]*(?:\n+|$)/.exec(src)
        if (m) return { type: 'blockMath', raw: m[0], text: m[1] }
        const env = ENV_RE.exec(src.replace(/^ {0,3}/, ''))
        if (env) {
          const lead = /^ {0,3}/.exec(src)![0].length
          const rest = src.slice(lead + env[0].length)
          const tail = /^[ \t]*(?:\n+|$)/.exec(rest)?.[0] ?? ''
          return { type: 'blockMath', raw: src.slice(0, lead + env[0].length + tail.length), text: env[0] }
        }
        return undefined
      },
      renderer(token) {
        return blockMathHtml((token as Tokens.Generic).text as string)
      }
    },
    {
      name: 'inlineMath',
      level: 'inline',
      start(src) {
        const i = src.search(/\$|\\\(|\\\[/)
        return i < 0 ? undefined : i
      },
      tokenizer(src) {
        let m = /^\$\$([\s\S]+?)\$\$/.exec(src)
        if (m) return { type: 'inlineMath', raw: m[0], text: m[1], display: true }
        m = /^\\\[([\s\S]+?)\\\]/.exec(src)
        if (m) return { type: 'inlineMath', raw: m[0], text: m[1], display: true }
        m = /^\\\(([\s\S]+?)\\\)/.exec(src)
        if (m) return { type: 'inlineMath', raw: m[0], text: m[1], display: false }
        // $…$: niente spazi subito dentro i dollari e nessuna cifra dopo quello
        // di chiusura, così "costa $5 e $10" resta testo.
        m = /^\$(?!\s)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/.exec(src)
        if (m) return { type: 'inlineMath', raw: m[0], text: m[1], display: false }
        return undefined
      },
      renderer(token) {
        const t = token as Tokens.Generic
        return t.display ? blockMathHtml(t.text as string) : inlineMathHtml(t.text as string)
      }
    }
  ]
})

/** Sistema l'HTML prodotto da marked per le strutture che l'editor rappresenta in modo diverso. */
export function normalizeHtml(html: string, resolveSrc?: (src: string) => string | null): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')

  // Liste di cose da fare in stile GitHub: "- [ ] testo".
  for (const li of Array.from(doc.querySelectorAll('li'))) {
    const box = li.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]')
    if (!box) continue
    const checked = (box as HTMLInputElement).hasAttribute('checked')
    box.remove()
    li.setAttribute('data-type', 'taskItem')
    li.setAttribute('data-checked', String(checked))
    li.parentElement?.setAttribute('data-type', 'taskList')
  }

  // I riquadri esportati da Notion arrivano come <aside>.
  for (const aside of Array.from(doc.querySelectorAll('aside'))) {
    const div = doc.createElement('div')
    div.setAttribute('data-type', 'callout')
    const first = aside.firstChild
    const emoji = first?.nodeType === Node.TEXT_NODE ? /^\s*(\p{Extended_Pictographic}\uFE0F?)/u.exec(first.textContent ?? '') : null
    if (emoji && first) {
      div.setAttribute('data-emoji', emoji[1])
      first.textContent = (first.textContent ?? '').replace(emoji[0], '')
    }
    div.innerHTML = aside.innerHTML
    aside.replaceWith(div)
  }

  if (resolveSrc) {
    for (const img of Array.from(doc.querySelectorAll('img'))) {
      const src = img.getAttribute('src')
      if (!src) continue
      const resolved = resolveSrc(src)
      if (resolved?.startsWith('asset:')) {
        // Immagine già caricata nell'archivio: il nodo la ritrova dal suo identificatore.
        img.setAttribute('data-asset-id', resolved.slice(6))
        img.removeAttribute('src')
      } else if (resolved) {
        img.setAttribute('src', resolved)
      }
    }
  }

  return doc.body.innerHTML
}

export function markdownToHtml(md: string, resolveSrc?: (src: string) => string | null): string {
  const html = marked.parse(md.replace(/\r\n?/g, '\n'), { async: false }) as string
  return normalizeHtml(html, resolveSrc)
}

/** C'è almeno una formula riconoscibile nel testo? */
export function hasMath(text: string): boolean {
  return (
    /\$\$[\s\S]+?\$\$/.test(text) ||
    /\\\[[\s\S]+?\\\]/.test(text) ||
    /\\\([\s\S]+?\\\)/.test(text) ||
    /\\begin\{(equation|align|gather|multline)/.test(text) ||
    /(^|[^\\$\w])\$(?!\s)(?:\\.|[^\\$\n])+?(?<!\s)\$(?!\d)/.test(text)
  )
}

/** Il testo sembra Markdown (titoli, elenchi, blocchi di codice, tabelle)? */
export function looksLikeMarkdown(text: string): boolean {
  if (!text.includes('\n')) return /\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)/.test(text)
  return /^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>\s|```|\|.+\||\s*- \[[ xX]\])/m.test(text)
}
