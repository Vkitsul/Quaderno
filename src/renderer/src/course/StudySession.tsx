import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, Lightbulb, TriangleAlert } from 'lucide-react'
import type { CourseRef, CourseUnit, Difficulty } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { DIFFICULTY_LABEL, type Feedback } from '@/lib/course/planner'
import { Md } from './Md'
import { Quiz, quizScore, type Answers } from './Quiz'

export type SessionMode = 'lesson' | 'review' | 'practice'

const MODE_LABEL: Record<SessionMode, string> = {
  lesson: 'Lesson',
  review: 'Review',
  practice: 'Practice'
}

/**
 * Studying one unit: the lesson (or, for a review, its key points first),
 * the references to the book, the questions, and at the end the feedback
 * that updates the plan.
 */
export function StudySession({
  unit,
  mode,
  materials,
  materialLabels,
  onFinish,
  onClose
}: {
  unit: CourseUnit
  mode: SessionMode
  materials: Record<string, PageMeta>
  materialLabels: Record<string, string>
  onFinish(fb: Feedback): void
  onClose(): void
}) {
  const [answers, setAnswers] = useState<Answers>({})
  const [showLesson, setShowLesson] = useState(mode === 'lesson')
  const [finishing, setFinishing] = useState(false)
  const started = useRef(Date.now())
  const bottom = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)

  // A new unit starts from the top, even when it replaces another one in the same page.
  useEffect(() => {
    root.current?.closest('.page-scroll')?.scrollTo({ top: 0 })
  }, [])

  useEffect(() => {
    if (finishing) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [finishing])

  const answered = Object.keys(answers).length
  const score = quizScore(unit.quiz, answers)

  return (
    <div className="course-session" ref={root}>
      <div className="session-bar">
        <button className="btn small" onClick={onClose} title="Back without recording anything">
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-mode">{MODE_LABEL[mode]}</span>
        <span className="session-title">{unit.title}</span>
        <Elapsed since={started.current} />
      </div>

      {mode !== 'lesson' && (
        <>
          <KeyPoints unit={unit} />
          {mode === 'review' && (
            <button className="session-toggle" onClick={() => setShowLesson((v) => !v)}>
              {showLesson ? <ChevronDown size={15} /> : <ChevronRight size={15} />} Read the whole lesson again
            </button>
          )}
        </>
      )}

      {showLesson && <Md text={unit.lesson} className="lesson-body" link />}
      {mode === 'lesson' && <KeyPoints unit={unit} />}

      {unit.refs.length > 0 && (
        <div className="session-refs">
          <span className="muted small">In the materials:</span>
          {unit.refs.map((r, i) => (
            <RefButton key={i} r={r} page={materials[r.material]} label={materialLabels[r.material] ?? r.material} />
          ))}
        </div>
      )}

      <h3 className="session-h">Check yourself</h3>
      <Quiz questions={unit.quiz} refs={unit.refs} answers={answers} onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} />

      <div ref={bottom}>
        {!finishing ? (
          <div className="session-end">
            <span className="muted small">
              {unit.quiz.length ? `${answered} of ${unit.quiz.length} questions answered` : ''}
            </span>
            <button className="btn primary" onClick={() => setFinishing(true)}>
              Finish {MODE_LABEL[mode].toLowerCase()}
            </button>
          </div>
        ) : (
          <FeedbackForm
            score={score}
            onSave={(difficulty, note) =>
              onFinish({
                kind: mode === 'practice' ? 'quiz' : mode,
                target: unit.id,
                difficulty,
                score,
                note,
                minutes: Math.min(Math.round((Date.now() - started.current) / 60_000), unit.minutes * 3)
              })
            }
            onBack={() => setFinishing(false)}
          />
        )}
      </div>
    </div>
  )
}

function KeyPoints({ unit }: { unit: CourseUnit }) {
  return (
    <div className="keypoints">
      {unit.keyPoints.length > 0 && (
        <div className="kp-box is-key">
          <h4>
            <Lightbulb size={15} /> Key points
          </h4>
          <ul>
            {unit.keyPoints.map((k, i) => (
              <li key={i}>
                <Md text={k} inline link />
              </li>
            ))}
          </ul>
        </div>
      )}
      {unit.traps && unit.traps.length > 0 && (
        <div className="kp-box is-trap">
          <h4>
            <TriangleAlert size={15} /> Traps
          </h4>
          <ul>
            {unit.traps.map((k, i) => (
              <li key={i}>
                <Md text={k} inline link />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function RefButton({ r, page, label }: { r: CourseRef; page: PageMeta | undefined; label: string }) {
  const text = `${r.label ?? label}${r.page ? ` · p. ${r.page}` : ''}`
  return (
    <button
      className="btn small ref-btn"
      disabled={!page}
      title={page ? 'Open in a new tab' : 'This file is not in the subject yet: import the materials from the course settings'}
      onClick={() => page && useWorkspace.getState().openInNewTab(page.id, r.page ? { pdfPage: r.page } : {})}
    >
      <BookOpen size={13} /> {text}
    </button>
  )
}

function Elapsed({ since }: { since: number }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  const min = Math.floor((Date.now() - since) / 60_000)
  return <span className="session-elapsed">{min < 1 ? 'just started' : `${min} min`}</span>
}

export function FeedbackForm({
  score,
  onSave,
  onBack,
  title = 'How did it go?',
  scoreLabel = 'Questions'
}: {
  score?: number
  scoreLabel?: string
  onSave(difficulty: Difficulty, note: string): void
  onBack?(): void
  title?: string
}) {
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null)
  const [note, setNote] = useState('')
  const pct = useMemo(() => (score === undefined ? null : Math.round(score * 100)), [score])
  return (
    <div className="feedback">
      <h3>{title}</h3>
      {pct !== null && (
        <p className="feedback-score">
          {scoreLabel}: <strong>{pct}%</strong>
        </p>
      )}
      <div className="feedback-scale">
        {([1, 2, 3, 4] as Difficulty[]).map((d) => (
          <button key={d} className={`diff-btn is-${d} ${difficulty === d ? 'on' : ''}`} onClick={() => setDifficulty(d)}>
            {DIFFICULTY_LABEL[d]}
          </button>
        ))}
      </div>
      <textarea
        className="feedback-note"
        placeholder="Anything to remember? (optional: what was unclear, what to ask the professor…)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
      />
      <div className="feedback-actions">
        {onBack && (
          <button className="btn" onClick={onBack}>
            Back
          </button>
        )}
        <button className="btn primary" disabled={!difficulty} onClick={() => difficulty && onSave(difficulty, note)}>
          Save and update the plan
        </button>
      </div>
    </div>
  )
}
