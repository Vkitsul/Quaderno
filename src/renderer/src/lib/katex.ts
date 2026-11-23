import katex from 'katex'

/**
 * Macros always available, handy for the number sets that appear on every
 * page of calculus and algebra notes.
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

/** Draws the formula inside `el`. Syntax errors do not throw. */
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
    // On error the formula is shown anyway, with the wrong part in red.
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

/** Extracts the TeX source from already rendered HTML (KaTeX or MathML with annotation). */
export function texFromRenderedMath(el: Element): string | null {
  const ann = el.querySelector('annotation[encoding="application/x-tex"]')
  let tex = ann?.textContent?.trim()
  if (!tex) {
    const alt = el.getAttribute('alttext')
    tex = alt?.trim()
  }
  if (!tex) return null
  // Wikipedia wraps everything in {\displaystyle ...}: not needed.
  const m = /^\{\\displaystyle\s*([\s\S]*)\}$/.exec(tex)
  return (m ? m[1] : tex).trim()
}
