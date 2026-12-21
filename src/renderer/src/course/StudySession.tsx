import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, BookOpen, Eraser, HelpCircle, Highlighter, Lightbulb, NotebookPen, TriangleAlert } from 'lucide-react'
import type { CourseQuestion, CourseRef, CourseUnit, Difficulty, Doubt, ExerciseResult, PastExam, UnitNotes } from '@shared/course'
import { DoubtButton, DoubtList } from './Doubts'
import { UnitExercises } from './UnitExercises'
import { selectedText } from './highlights'
import { Popover } from '@/components/Popover'
import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { DIFFICULTY_LABEL, REVIEW_PROOF, exercisesOfUnit, type Feedback } from '@/lib/course/planner'
import { splitLesson, type LessonParts } from '@/lib/course/lesson'
import { useCourseLinks } from './links'
import { Md } from './Md'
import { Quiz, quizScore, type Answers } from './Quiz'

export type SessionMode = 'lesson' | 'review' | 'practice'

const MODE_LABEL: Record<SessionMode, string> = {
  lesson: 'Lesson',
  review: 'Review',
  practice: 'Practice'
}

type Step = 'recap' | 'lesson' | 'sheet' | 'exercises' | 'quiz'

const STEP_LABEL: Record<Step, string> = {
  recap: 'Key points',
  lesson: 'Lesson',
  sheet: 'Exam sheet',
  exercises: 'Past exams',
  quiz: 'Quiz'
}

/**
 * Studying one unit, a step at a time: the lesson (or, for a review, its key
 * points first), the compact sheet for the exam, the exercises of the past
 * exams, the questions, and at the end the feedback that updates the plan.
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
  doubts,
  onDoubt,
  onDoubtSolved,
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
  /** Open doubts of the unit. */
  doubts: Doubt[]
  onDoubt(section: string, text: string): void
  onDoubtSolved(id: string): void
  onFinish(fb: Feedback): void
  onClose(): void
}) {
  const links = useCourseLinks()
  const lesson = useMemo(() => splitLesson(unit.lesson), [unit.lesson])
  const hasExercises = !!links && exercisesOfUnit(links.data.pack, unit.id).length > 0
  // Checkpoints belong to the lesson the first time; later every question is in the quiz.
  const titles = useMemo(() => new Set(lesson.sections.map((s) => s.title)), [lesson])
  const isCheckpoint = (q: CourseQuestion): boolean => mode === 'lesson' && !!q.after && titles.has(q.after)
  const finalQuiz = unit.quiz.filter((q) => !isCheckpoint(q))

  const steps: Step[] = [
    ...(mode === 'lesson' ? [] : (['recap'] as const)),
    ...(mode === 'practice' ? [] : (['lesson'] as const)),
    ...(mode !== 'practice' && lesson.sheet ? (['sheet'] as const) : []),
    ...(mode !== 'practice' && hasExercises ? (['exercises'] as const) : []),
    'quiz'
  ]
  const [step, setStep] = useState<Step>(steps[0])
  const next = steps[steps.indexOf(step) + 1]
  /** Sections left to read: "Continue" is the only way on. */
  const reading = mode === 'lesson' && (notes?.read ?? 1) < lesson.sections.length

  const [answers, setAnswers] = useState<Answers>({})
  const [finishing, setFinishing] = useState(false)
  const started = useRef(Date.now())
  const bottom = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)

  // Every step starts from the top, and so does a unit that replaces another one in the same page.
  useEffect(() => {
    root.current?.closest('.page-scroll')?.scrollTo({ top: 0 })
  }, [step])

  useEffect(() => {
    if (finishing) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [finishing])

  const answer = (id: string, v: number): void => {
    setAnswers((a) => ({ ...a, [id]: v }))
    onAnswer(id, v)
  }
  const answered = Object.keys(answers).length
  const score = quizScore(unit.quiz, answers)
  /** Questions a review still needs: reading again is not remembering. */
  const missing = mode === 'review' ? Math.max(0, Math.min(REVIEW_PROOF, unit.quiz.length) - answered) : 0
  const contextOf = (d: Doubt): string => lesson.sections.find((s) => (s.title || 'Introduction') === d.section)?.text ?? ''
  const go = (s: Step): void => {
    setFinishing(false)
    setStep(s)
  }

  return (
    <div className="course-session study-session" ref={root}>
      <div className="session-bar">
        <button className="btn small" onClick={onClose} title="Back to the course: the lesson opens again where you left it">
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-title">{unit.title}</span>
        <nav className="session-steps" aria-label={`${MODE_LABEL[mode]} steps`}>
          {steps.map((s, i) => (
            <button key={s} className={s === step ? 'on' : ''} aria-current={s === step ? 'step' : undefined} onClick={() => go(s)}>
              <span className="step-n">{i + 1}</span> {STEP_LABEL[s]}
            </button>
          ))}
        </nav>
        <Elapsed since={started.current} />
      </div>

      {/* The steps stay mounted, so going back finds the answers as they were. */}
      {steps.includes('recap') && (
        <div className="session-step" hidden={step !== 'recap'}>
          <p className="session-lead">Before reading: try to explain each point out loud, then check.</p>
          {doubts.length > 0 && links && (
            <div className="kp-box is-doubt">
              <h4>
                <HelpCircle size={15} /> Your doubts: start from these
              </h4>
              <DoubtList data={links.data} doubts={doubts} onSolved={onDoubtSolved} contextOf={contextOf} />
            </div>
          )}
          <KeyPoints unit={unit} />
          {(notes?.highlights ?? []).length > 0 && (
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
          <MyNotes text={notes?.text ?? ''} onChange={(text) => onNotes({ text })} />
        </div>
      )}

      {steps.includes('lesson') && (
        <div hidden={step !== 'lesson'}>
          <LessonReader
            sections={lesson.sections}
            read={mode === 'lesson' ? (notes?.read ?? 1) : lesson.sections.length}
            onRead={(read) => onNotes({ read })}
            highlights={notes?.highlights ?? []}
            onHighlights={(highlights) => onNotes({ highlights })}
            tools={(title) => <DoubtButton open={doubts.some((d) => d.section === (title || 'Introduction'))} onSave={(text) => onDoubt(title || 'Introduction', text)} />}
            checkpoint={(title) => {
              const qs = unit.quiz.filter((q) => isCheckpoint(q) && q.after === title)
              return qs.length ? <Quiz questions={qs} refs={unit.refs} answers={answers} onAnswer={answer} labelOf={() => 'Checkpoint'} /> : null
            }}
          >
            {mode === 'lesson' && (
              <>
                <KeyPoints unit={unit} />
                <MyNotes text={notes?.text ?? ''} onChange={(text) => onNotes({ text })} />
              </>
            )}
            {unit.refs.length > 0 && (
              <div className="session-refs">
                <span className="muted small">In the materials:</span>
                {unit.refs.map((r, i) => (
                  <RefButton key={i} r={r} page={materials[r.material]} label={materialLabels[r.material] ?? r.material} />
                ))}
              </div>
            )}
          </LessonReader>
        </div>
      )}

      {steps.includes('sheet') && (
        <div className="session-step" hidden={step !== 'sheet'}>
          <p className="session-lead">The same topic in the words the exam expects: definitions, procedures and how to write the answer.</p>
          <Md text={lesson.sheet!} className="lesson-body is-sheet" link />
        </div>
      )}

      {steps.includes('exercises') && (
        <div className="session-step" hidden={step !== 'exercises'}>
          <UnitExercises unit={unit} onRecord={onExercise} />
        </div>
      )}

      <div className="session-step" hidden={step !== 'quiz'}>
        <h3 className="session-h">Check yourself</h3>
        <Quiz questions={finalQuiz} refs={unit.refs} answers={answers} onAnswer={answer} />
      </div>

      <div ref={bottom} className="session-step">
        {step === 'lesson' && reading ? null : next ? (
          <div className="session-end">
            <button className="btn primary" onClick={() => go(next)}>
              Next: {STEP_LABEL[next].toLowerCase()} <ArrowRight size={14} />
            </button>
          </div>
        ) : !finishing ? (
          <div className="session-end">
            <span className="muted small">
              {missing
                ? `Answer ${missing} more ${missing === 1 ? 'question' : 'questions'}: without them this counts as reading, not as a review`
                : unit.quiz.length
                  ? `${answered} of ${unit.quiz.length} questions answered`
                  : ''}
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
                // A unit with few questions needs only those.
                answered: missing ? answered : Math.max(answered, REVIEW_PROOF),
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

/**
 * The lesson, one section at a time: the next one appears when asked for, and
 * the outline shows where you are. Select a sentence to highlight it.
 */
function LessonReader({
  sections,
  read,
  onRead,
  highlights,
  onHighlights,
  checkpoint,
  tools,
  children
}: {
  sections: LessonParts['sections']
  /** Sections shown when it opens. */
  read: number
  onRead(n: number): void
  highlights: string[]
  onHighlights(h: string[]): void
  /** Questions asked after a section. */
  checkpoint(title: string): ReactNode
  /** Shown under a section. */
  tools(title: string): ReactNode
  /** Shown at the end of the lesson. */
  children: ReactNode
}) {
  const [shown, setShown] = useState(() => Math.min(sections.length, Math.max(1, read)))
  const [current, setCurrent] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const part = (i: number): HTMLElement | null | undefined => box.current?.querySelector<HTMLElement>(`[data-part="${i}"]`)

  // The section crossing the upper part of the window is the current one.
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(Number((e.target as HTMLElement).dataset.part))
      },
      { root: box.current?.closest('.page-scroll'), rootMargin: '-20% 0px -75% 0px' }
    )
    box.current?.querySelectorAll('[data-part]').forEach((el) => seen.observe(el))
    return () => seen.disconnect()
  }, [shown])

  const target = useRef<number | null>(null)
  const goTo = (i: number): void => {
    if (i < shown) {
      part(i)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    target.current = i
    setShown(i + 1)
    onRead(i + 1)
  }
  useEffect(() => {
    if (target.current === null) return
    part(target.current)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    target.current = null
  }, [shown])

  const next = sections[shown]
  return (
    <div className="lesson-layout">
      <nav className="lesson-outline" aria-label="Sections of the lesson">
        <ol>
          {sections.map((s, i) => (
            <li key={i}>
              <button
                className={i === current ? 'on' : i >= shown ? 'is-ahead' : ''}
                aria-current={i === current ? 'true' : undefined}
                onClick={() => goTo(i)}
              >
                <Md text={s.title || 'Introduction'} inline />
              </button>
            </li>
          ))}
        </ol>
        <span className="muted small">
          {shown} of {sections.length} read
        </span>
      </nav>
      <div className="lesson-main" ref={box}>
        <Highlightable highlights={highlights} onChange={onHighlights}>
          {sections.slice(0, shown).map((s, i) => (
            <section key={i} data-part={i} className="lesson-part">
              <Md text={s.text} className="lesson-body" link highlights={highlights} />
              <div className="lesson-tools">{tools(s.title)}</div>
              {checkpoint(s.title)}
            </section>
          ))}
        </Highlightable>
        {next ? (
          <button className="lesson-next" onClick={() => goTo(shown)}>
            <span>Continue</span>
            <Md text={next.title} inline />
            <ArrowDown size={16} />
          </button>
        ) : (
          children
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
 * Text where the student can highlight sentences: select some words of a
 * section and press "Highlight"; click a highlight to remove it.
 */
function Highlightable({
  highlights,
  onChange,
  children
}: {
  highlights: string[]
  onChange(h: string[]): void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{ rect: DOMRect; add?: string; remove?: number } | null>(null)

  const onMouseUp = (): void => {
    // Wait for the selection to settle (a click inside it clears it only afterwards).
    setTimeout(() => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || !sel.rangeCount || !box.current) return
      const range = sel.getRangeAt(0)
      // Highlights are found again section by section: the selection must stay inside one.
      const lesson = (range.startContainer.parentElement ?? box.current).closest<HTMLElement>('.lesson-body')
      const text = lesson && selectedText(lesson, range)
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
      {children}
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
