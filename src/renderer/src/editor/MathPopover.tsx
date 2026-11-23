import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Trash2 } from 'lucide-react'
import { renderMath } from '@/lib/katex'
import { useMathEditor } from '@/store/mathEditor'
import { kbd } from '@/lib/platform'

/**
 * Small window to write a formula: LaTeX source on the left, live preview
 * below, and a row of common symbols for those who do not remember the commands.
 */

const SNIPPETS: { label: string; tex: string; caret?: number }[] = [
  { label: '\\frac{a}{b}', tex: '\\frac{}{}', caret: 6 },
  { label: '\\sqrt{x}', tex: '\\sqrt{}', caret: 6 },
  { label: 'x^{n}', tex: '^{}', caret: 2 },
  { label: 'x_{i}', tex: '_{}', caret: 2 },
  { label: '\\int_{a}^{b}', tex: '\\int_{}^{} \\,dx', caret: 6 },
  { label: '\\sum_{i=1}^{n}', tex: '\\sum_{i=1}^{n} ' },
  { label: '\\lim_{x\\to 0}', tex: '\\lim_{x \\to } ', caret: 12 },
  { label: '\\infty', tex: '\\infty ' },
  { label: '\\partial', tex: '\\partial ' },
  { label: '\\cdot', tex: '\\cdot ' },
  { label: '\\le', tex: '\\le ' },
  { label: '\\ge', tex: '\\ge ' },
  { label: '\\neq', tex: '\\neq ' },
  { label: '\\approx', tex: '\\approx ' },
  { label: '\\to', tex: '\\to ' },
  { label: '\\Rightarrow', tex: '\\Rightarrow ' },
  { label: '\\in', tex: '\\in ' },
  { label: '\\forall', tex: '\\forall ' },
  { label: '\\exists', tex: '\\exists ' },
  { label: '\\mathbb{R}', tex: '\\mathbb{R}' },
  { label: '\\alpha', tex: '\\alpha ' },
  { label: '\\beta', tex: '\\beta ' },
  { label: '\\theta', tex: '\\theta ' },
  { label: '\\lambda', tex: '\\lambda ' },
  { label: '\\pi', tex: '\\pi ' },
  { label: '\\sigma', tex: '\\sigma ' },
  { label: '\\Delta', tex: '\\Delta ' },
  { label: '\\vec{v}', tex: '\\vec{}', caret: 5 },
  { label: '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', tex: '\\begin{pmatrix}  &  \\\\  &  \\end{pmatrix}', caret: 16 },
  {
    label: '\\begin{cases}a\\\\b\\end{cases}',
    tex: '\\begin{cases}  & \\text{if }  \\\\  & \\text{otherwise} \\end{cases}',
    caret: 14
  }
]

function Snippet({ label, onPick }: { label: string; onPick(): void }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (ref.current) renderMath(ref.current, label, false)
  }, [label])
  return (
    <button className="math-snippet" title={label} onMouseDown={(e) => e.preventDefault()} onClick={onPick}>
      <span ref={ref} />
    </button>
  )
}

export function MathPopover() {
  const target = useMathEditor((s) => s.target)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)

  // The field takes the focus right away, so what is typed ends up in the formula.
  useLayoutEffect(() => {
    if (!target) return
    setValue(target.latex)
    const ta = inputRef.current
    if (!ta) return
    ta.focus({ preventScroll: true })
    ta.setSelectionRange(target.latex.length, target.latex.length)
  }, [target?.anchor])

  // The preview updates at every keystroke.
  useEffect(() => {
    if (!target || !previewRef.current) return
    const res = renderMath(previewRef.current, value, target.display)
    setError(res.ok ? null : (res.error ?? null))
  }, [value, target])

  // Height of the field that follows the content.
  useLayoutEffect(() => {
    const ta = inputRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(220, ta.scrollHeight)}px`
  }, [value, target])

  // Position: below the formula, or above if there is no room. Follows scrolling.
  useLayoutEffect(() => {
    if (!target) return
    let raf = 0
    const place = (): void => {
      const a = target.anchor.getBoundingClientRect()
      const box = boxRef.current
      const w = Math.min(560, window.innerWidth - 24)
      const h = box?.offsetHeight ?? 220
      let top = a.bottom + 8
      if (top + h > window.innerHeight - 8) top = Math.max(8, a.top - h - 8)
      let left = target.display ? a.left + a.width / 2 - w / 2 : a.left - 12
      left = Math.max(12, Math.min(left, window.innerWidth - w - 12))
      setPos((p) => (p && p.left === left && p.top === top && p.width === w ? p : { left, top, width: w }))
      raf = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(raf)
  }, [target])

  useEffect(() => {
    if (!target) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (boxRef.current?.contains(t) || target.anchor.contains(t)) return
      useMathEditor.getState().close()
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [target])

  if (!target) return null

  const update = (v: string): void => {
    setValue(v)
    useMathEditor.getState().update(v)
  }

  const insert = (tex: string, caret?: number): void => {
    const ta = inputRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const next = value.slice(0, start) + tex + value.slice(end)
    update(next)
    const at = start + (caret ?? tex.length)
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(at, at)
    })
  }

  return createPortal(
    <div
      ref={boxRef}
      className="math-popover"
      style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { left: -9999, top: 0 }}
    >
      <div className="math-popover-head">
        <span>{target.display ? 'Formula on its own line' : 'Inline formula'}</span>
        <span className="math-popover-keys">
          {target.display ? kbd('Ctrl+Enter') : 'Enter'} to confirm · Esc to close
        </span>
      </div>
      <div className="math-popover-row">
        <textarea
          ref={inputRef}
          className="math-input"
          spellCheck={false}
          value={value}
          placeholder={target.display ? 'E.g. \\int_0^1 x^2\\,dx = \\frac{1}{3}' : 'E.g. x^2 + y^2 = r^2'}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              useMathEditor.getState().close()
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!target.display && !e.shiftKey))) {
              e.preventDefault()
              useMathEditor.getState().close()
            } else if (e.key === 'Tab') {
              // Tab jumps to the next empty "{}" placeholder.
              e.preventDefault()
              const ta = e.currentTarget
              const from = ta.selectionEnd
              const i = value.indexOf('{}', from)
              const j = i < 0 ? value.indexOf('{}') : i
              if (j >= 0) ta.setSelectionRange(j + 1, j + 1)
            }
          }}
        />
        <button className="math-done" title="Done" onClick={() => useMathEditor.getState().close()}>
          <Check size={16} />
        </button>
        <button
          className="math-delete"
          title="Delete formula"
          onClick={() => {
            const t = useMathEditor.getState().target
            useMathEditor.getState().close(true)
            t?.onDelete()
          }}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <div className={`math-preview ${target.display ? 'display' : ''}`}>
        <div ref={previewRef} />
        {!value.trim() && <span className="math-preview-empty">The preview will appear here</span>}
      </div>
      {error && <div className="math-error">{error}</div>}
      <div className="math-snippets">
        {SNIPPETS.map((s) => (
          <Snippet key={s.label} label={s.label} onPick={() => insert(s.tex, s.caret)} />
        ))}
      </div>
    </div>,
    document.body
  )
}
