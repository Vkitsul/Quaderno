import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, Eraser, Highlighter, Lightbulb, NotebookPen, TriangleAlert } from 'lucide-react'
import type { CourseRef, CourseUnit, Difficulty, ExerciseResult, PastExam, UnitNotes } from '@shared/course'
import { UnitExercises } from './UnitExercises'
import { selectedText } from './highlights'
import { Popover } from '@/components/Popover'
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
  notes,
  onNotes,
  onAnswer,
  onExercise,
  onFinish,
  onClose
}: {
  unit: CourseUnit
  mode: SessionMode
  materials: Record<string, PageMeta>
  materialLabels: Record<string, string>
  notes: UnitNotes | undefined
  onNotes(n: UnitNotes): void
  /** Every answer, as soon as it is given (mistakes to fix). */
  onAnswer(question: string, value: number): void
  /** Result of an exercise of a past exam done on its own. */
  onExercise(exam: PastExam, n: string, result: ExerciseResult): void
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

      {mode !== 'lesson' && !showLesson && (notes?.highlights ?? []).length > 0 && (
        <div className="kp-box is-mine">
          <h4>
            <Highlighter size={15} /> Your highlights
          </h4>
          <ul>
            {notes!.highlights!.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </div>
      )}

      {showLesson && (
        <HighlightableLesson
          text={unit.lesson}
          highlights={notes?.highlights ?? []}
          onChange={(highlights) => onNotes({ highlights })}
        />
      )}
      {mode === 'lesson' && <KeyPoints unit={unit} />}

      <MyNotes text={notes?.text ?? ''} onChange={(text) => onNotes({ text })} />

      {unit.refs.length > 0 && (
        <div className="session-refs">
          <span className="muted small">In the materials:</span>
          {unit.refs.map((r, i) => (
            <RefButton key={i} r={r} page={materials[r.material]} label={materialLabels[r.material] ?? r.material} />
          ))}
        </div>
      )}

      <UnitExercises unit={unit} onRecord={onExercise} />

      <h3 className="session-h">Check yourself</h3>
      <Quiz questions={unit.quiz} refs={unit.refs} answers={answers} onAnswer={(id, v) => {
          setAnswers((a) => ({ ...a, [id]: v }))
          onAnswer(id, v)
        }}
      />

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

/**
 * The lesson, where the student can highlight sentences: select some text
 * and press "Highlight"; click a highlight to remove it.
 */
function HighlightableLesson({
  text,
  highlights,
  onChange
}: {
  text: string
  highlights: string[]
  onChange(h: string[]): void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{ rect: DOMRect; add?: string; remove?: number } | null>(null)

  const onMouseUp = (): void => {
    // Wait for the selection to settle (a click inside it clears it only afterwards).
    setTimeout(() => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || !sel.rangeCount || !box.current) return
      const range = sel.getRangeAt(0)
      const text = selectedText(box.current, range)
      if (text && !highlights.includes(text)) setMenu({ rect: range.getBoundingClientRect(), add: text })
    }, 0)
  }

  const onClick = (e: React.MouseEvent): void => {
    const mark = (e.target as HTMLElement).closest?.('mark.my-hl') as HTMLElement | null
    if (!mark || !window.getSelection()?.isCollapsed) return
    setMenu({ rect: mark.getBoundingClientRect(), remove: Number(mark.dataset.h) })
  }

  return (
    <div ref={box} onMouseUp={onMouseUp} onClick={onClick}>
      <Md text={text} className="lesson-body" link highlights={highlights} />
      {menu && (
        <Popover anchor={menu.rect} placement="above" onClose={() => setMenu(null)} className="hl-menu">
          {menu.add !== undefined ? (
            <button
              className="btn small"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange([...highlights, menu.add!])
                window.getSelection()?.removeAllRanges()
                setMenu(null)
              }}
            >
              <Highlighter size={13} /> Highlight
            </button>
          ) : (
            <button
              className="btn small"
              onClick={() => {
                onChange(highlights.filter((_, i) => i !== menu.remove))
                setMenu(null)
              }}
            >
              <Eraser size={13} /> Remove highlight
            </button>
          )}
        </Popover>
      )}
    </div>
  )
}

/** The student's own notes on the unit, saved as they type. */
function MyNotes({ text, onChange }: { text: string; onChange(t: string): void }) {
  const [open, setOpen] = useState(Boolean(text))
  const [value, setValue] = useState(text)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(value)
  latest.current = value
  const changed = useRef(onChange)
  changed.current = onChange

  // Whatever was typed is saved when leaving the unit too.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current)
        changed.current(latest.current)
      }
    },
    []
  )

  if (!open) {
    return (
      <button className="session-toggle" onClick={() => setOpen(true)}>
        <NotebookPen size={15} /> Add your notes to this unit
      </button>
    )
  }
  return (
    <div className="kp-box is-mine my-notes">
      <h4>
        <NotebookPen size={15} /> Your notes
      </h4>
      <textarea
        value={value}
        placeholder="What you want to remember: a trick, a doubt to ask, where you went wrong… They come back at every review."
        rows={Math.min(12, Math.max(3, value.split('\n').length + 1))}
        onChange={(e) => {
          setValue(e.target.value)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => {
            timer.current = undefined
            onChange(e.target.value)
          }, 600)
        }}
      />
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
