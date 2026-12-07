import { useState } from 'react'
import { Check, Eye, X } from 'lucide-react'
import type { CourseQuestion } from '@shared/course'
import { Md } from './Md'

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
  onAnswer
}: {
  questions: CourseQuestion[]
  answers: Answers
  onAnswer(id: string, value: number): void
}) {
  if (!questions.length) return <p className="muted small">This unit has no questions.</p>
  return (
    <ol className="quiz">
      {questions.map((q, i) => (
        <QuestionCard key={q.id} q={q} index={i} value={answers[q.id]} onAnswer={(v) => onAnswer(q.id, v)} />
      ))}
    </ol>
  )
}

function QuestionCard({
  q,
  index,
  value,
  onAnswer
}: {
  q: CourseQuestion
  index: number
  value: number | undefined
  onAnswer(v: number): void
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
        </div>
      )}
    </li>
  )
}

export function quizScore(questions: CourseQuestion[], answers: Answers): number | undefined {
  const done = questions.filter((q) => answers[q.id] !== undefined)
  if (!done.length) return undefined
  return done.reduce((s, q) => s + answers[q.id], 0) / done.length
}
