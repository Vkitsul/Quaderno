import { useMemo, useState } from 'react'
import { BookOpen, Check, Eye, GraduationCap, X } from 'lucide-react'
import type { CourseQuestion, CourseRef } from '@shared/course'
import { Md } from './Md'
import { openRef, openUnit, refText, termIndex, useCourseLinks, type CourseLinks } from './links'

/** Score of an answered question: 1 right, 0.5 partly (open questions), 0 wrong. */
export type Answers = Record<string, number>

/**
 * The questions of a unit, all on one page. Closed questions are checked
 * right away; open ones show the model answer and the student grades
 * themselves.
 */
export function Quiz({
  questions,
  answers,
  onAnswer,
  refs = [],
  refsOf,
  labelOf
}: {
  questions: CourseQuestion[]
  answers: Answers
  onAnswer(id: string, value: number): void
  /** Pages of the unit, suggested after a wrong answer when the question names no glossary term. */
  refs?: CourseRef[]
  /** Same, question by question (questions from several units). */
  refsOf?(q: CourseQuestion): CourseRef[]
  /** Small label over the question (its unit). */
  labelOf?(q: CourseQuestion): string
}) {
  if (!questions.length) return <p className="muted small">This unit has no questions.</p>
  return (
    <ol className="quiz">
      {questions.map((q, i) => (
        <QuestionCard key={q.id} q={q} index={i} value={answers[q.id]} onAnswer={(v) => onAnswer(q.id, v)} refs={refsOf ? refsOf(q) : refs} label={labelOf?.(q)} />
      ))}
    </ol>
  )
}

function QuestionCard({
  q,
  index,
  value,
  onAnswer,
  refs,
  label
}: {
  q: CourseQuestion
  index: number
  value: number | undefined
  onAnswer(v: number): void
  refs: CourseRef[]
  label?: string
}) {
  const [picked, setPicked] = useState<number | boolean | null>(null)
  const [shown, setShown] = useState(false)
  const answered = value !== undefined
  const state = !answered ? '' : value >= 1 ? 'is-right' : value > 0 ? 'is-partial' : 'is-wrong'

  const pick = (choice: number | boolean): void => {
    if (answered) return
    setPicked(choice)
    onAnswer(choice === q.answer ? 1 : 0)
  }

  return (
    <li className={`quiz-q ${state}`}>
      {label && <div className="quiz-label">{label}</div>}
      <div className="quiz-head">
        <span className="quiz-n">{index + 1}</span>
        <Md text={q.prompt} className="quiz-prompt" />
      </div>

      {q.type === 'choice' && (
        <div className="quiz-options">
          {(q.options ?? []).map((opt, i) => {
            const cls = !answered ? '' : i === q.answer ? 'is-right' : i === picked ? 'is-wrong' : 'is-dim'
            return (
              <button key={i} className={`quiz-option ${cls}`} disabled={answered} onClick={() => pick(i)}>
                <span className="quiz-letter">{String.fromCharCode(65 + i)}</span>
                <Md text={opt} inline />
              </button>
            )
          })}
        </div>
      )}

      {q.type === 'truefalse' && (
        <div className="quiz-options is-row">
          {[true, false].map((v) => {
            const cls = !answered ? '' : v === q.answer ? 'is-right' : v === picked ? 'is-wrong' : 'is-dim'
            return (
              <button key={String(v)} className={`quiz-option ${cls}`} disabled={answered} onClick={() => pick(v)}>
                {v ? 'True' : 'False'}
              </button>
            )
          })}
        </div>
      )}

      {q.type === 'open' && !shown && !answered && (
        <div className="quiz-open">
          <p className="muted small">Answer on paper or in your head, then compare with the solution.</p>
          <button className="btn small" onClick={() => setShown(true)}>
            <Eye size={14} /> Show the solution
          </button>
        </div>
      )}

      {(answered || shown) && (
        <div className="quiz-solution">
          {q.type !== 'open' && (
            <span className={`quiz-verdict ${state}`}>
              {value === 1 ? (
                <>
                  <Check size={14} /> Right
                </>
              ) : (
                <>
                  <X size={14} /> Wrong
                </>
              )}
            </span>
          )}
          <Md text={q.solution} link />
          {q.type === 'open' && !answered && (
            <div className="quiz-self">
              <span className="muted small">How did your answer compare?</span>
              <button className="btn small" onClick={() => onAnswer(1)}>
                Got it
              </button>
              <button className="btn small" onClick={() => onAnswer(0.5)}>
                Partly
              </button>
              <button className="btn small" onClick={() => onAnswer(0)}>
                Missed it
              </button>
            </div>
          )}
          {q.type === 'open' && answered && (
            <span className={`quiz-verdict ${state}`}>{value >= 1 ? 'Got it' : value > 0 ? 'Partly' : 'Missed it'}</span>
          )}
          {answered && value < 1 && <ReviewWhere q={q} refs={refs} />}
        </div>
      )}
    </li>
  )
}

interface Suggestion {
  refs: CourseRef[]
  /** Units, other than the one being studied, that explain the concepts of the question. */
  units: { id: string; title: string }[]
}

/** Text of a question without formulas, where the glossary terms are looked for. */
function questionText(q: CourseQuestion): string {
  return [q.prompt, ...(q.options ?? []), q.solution].join('\n').replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, ' ')
}

/**
 * Where to go back after a wrong answer: the pages that explain the concepts
 * named by the question (from the glossary), otherwise the pages of the unit.
 */
export function reviewSuggestion(q: CourseQuestion, links: CourseLinks | null, unitRefs: CourseRef[]): Suggestion {
  const out: Suggestion = { refs: [], units: [] }
  const seen = new Set<string>()
  const add = (r: CourseRef): void => {
    const key = `${r.material}#${r.page ?? ''}`
    if (seen.has(key) || out.refs.length >= 3) return
    seen.add(key)
    out.refs.push(r)
  }
  if (links) {
    const { pack } = links.data
    const index = termIndex(pack)
    if (index) {
      const text = questionText(q)
      const found: number[] = []
      index.regex.lastIndex = 0
      for (let m = index.regex.exec(text); m; m = index.regex.exec(text)) {
        const i = index.byName.get(m[0].replace(/\s+/g, ' ').toLowerCase())
        if (i !== undefined && !found.includes(i)) found.push(i)
      }
      for (const i of found) {
        const g = pack.glossary![i]
        for (const r of g.refs ?? []) add(r)
        if (g.unit && g.unit !== links.currentUnit && !out.units.some((u) => u.id === g.unit)) {
          const unit = pack.units.find((u) => u.id === g.unit)
          if (unit && out.units.length < 2) out.units.push({ id: unit.id, title: unit.title })
        }
      }
    }
  }
  if (!out.refs.length) unitRefs.forEach(add)
  return out
}

function ReviewWhere({ q, refs }: { q: CourseQuestion; refs: CourseRef[] }) {
  const links = useCourseLinks()
  const s = useMemo(() => reviewSuggestion(q, links, refs), [q, links, refs])
  if (!links || (!s.refs.length && !s.units.length)) return null
  return (
    <div className="quiz-review">
      <span className="muted small">Go over it again:</span>
      {s.refs.map((r, i) => (
        <button
          key={i}
          className="btn small ref-btn"
          disabled={!links.materials[r.material]}
          title={links.materials[r.material] ? 'Open in a new tab' : 'This file is not in the subject yet'}
          onClick={() => openRef(links.materials, r)}
        >
          <BookOpen size={13} /> {refText(r, links.materialLabels)}
        </button>
      ))}
      {s.units.map((u) => (
        <button key={u.id} className="btn small" onClick={() => openUnit(links.coursePageId, u.id)} title="Open the unit that explains it">
          <GraduationCap size={13} /> {u.title}
        </button>
      ))}
    </div>
  )
}

export function quizScore(questions: CourseQuestion[], answers: Answers): number | undefined {
  const done = questions.filter((q) => answers[q.id] !== undefined)
  if (!done.length) return undefined
  return done.reduce((s, q) => s + answers[q.id], 0) / done.length
}
