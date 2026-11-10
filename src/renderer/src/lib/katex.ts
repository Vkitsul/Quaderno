import katex from 'katex'

/**
 * Macro sempre disponibili, comode per gli insiemi numerici che negli appunti
 * di analisi e algebra compaiono in ogni pagina.
 */
const MACROS: Record<string, string> = {
  '\\R': '\\mathbb{R}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
  '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}',
  '\\eps': '\\varepsilon',
  '\\dd': '\\mathrm{d}',
  '\\abs': '\\left|#1\\right|',
  '\\norm': '\\left\\|#1\\right\\|'
}

export interface RenderResult {
  ok: boolean
  error?: string
}

/** Disegna la formula dentro `el`. Gli errori di sintassi non lanciano eccezioni. */
export function renderMath(el: HTMLElement, latex: string, display: boolean): RenderResult {
  const src = latex.trim()
  if (!src) {
    el.innerHTML = ''
    return { ok: true }
  }
  try {
    katex.render(src, el, {
      displayMode: display,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
      macros: { ...MACROS }
    })
    return { ok: true }
  } catch (err) {
    // Con un errore si mostra comunque la formula, con la parte sbagliata in rosso.
    katex.render(src, el, {
      displayMode: display,
      throwOnError: false,
      strict: 'ignore',
      errorColor: '#e5484d',
      macros: { ...MACROS }
    })
    const msg = err instanceof Error ? err.message.replace(/^KaTeX parse error:\s*/, '') : String(err)
    return { ok: false, error: msg }
  }
}

export function renderMathToString(latex: string, display: boolean): string {
  return katex.renderToString(latex.trim() || '\\square', {
    displayMode: display,
    throwOnError: false,
    strict: 'ignore',
    macros: { ...MACROS }
  })
}

/** Estrae il sorgente TeX da HTML già reso (KaTeX o MathML con annotazione). */
export function texFromRenderedMath(el: Element): string | null {
  const ann = el.querySelector('annotation[encoding="application/x-tex"]')
  let tex = ann?.textContent?.trim()
  if (!tex) {
    const alt = el.getAttribute('alttext')
    tex = alt?.trim()
  }
  if (!tex) return null
  // Wikipedia avvolge tutto in {\displaystyle ...}: non serve.
  const m = /^\{\\displaystyle\s*([\s\S]*)\}$/.exec(tex)
  return (m ? m[1] : tex).trim()
}
