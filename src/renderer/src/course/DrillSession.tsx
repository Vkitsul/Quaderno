import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, Eye, FileText, GraduationCap, HelpCircle, Lightbulb, Play, Route } from 'lucide-react'
import type { CourseUnit, Difficulty, Drill, Doubt, ExerciseResult, PastExam } from '@shared/course'
import { useWorkspace } from '@/store/workspace'
import { exerciseBudget, unitTitle } from '@/lib/course/planner'
import { formatDate } from '@/lib/study'
import { DoubtButton } from './Doubts'
import { Md } from './Md'
import { openRef, openUnit, refText, useCourseLinks } from './links'

/** Below these minutes an exam exercise was read, not solved. */
const QUICK = 5

const GRADES: { value: number; label: string; tone: string }[] = [
  { value: 1, label: 'Got it alone', tone: 'solved' },
  { value: 0.5, label: 'Almost, or with the hint', tone: 'partial' },
  { value: 0, label: 'I did not know', tone: 'failed' }
]

export interface ExerciseOutcome {
  result: ExerciseResult
  difficulty: Difficulty
  score: number
  minutes: number
}

function outcome(score: number, started: number, max: number): ExerciseOutcome {
  const result: ExerciseResult = score >= 0.8 ? 'solved' : score >= 0.45 ? 'partial' : 'failed'
  return {
    result,
    difficulty: result === 'solved' ? 2 : result === 'partial' ? 3 : 4,
    score,
    minutes: Math.min(max, Math.max(1, Math.round((Date.now() - started) / 60_000)))
  }
}

/**
 * An exercise solved one step at a time: every step asks a question, helps
 * with a hint, then shows the answer and the reason behind it. How each step
 * went says how much of the method is known.
 */
export function DrillSession({
  unit,
  drill,
  doubts,
  onDoubt,
  onFinish,
  onClose
}: {
  unit: CourseUnit
  drill: Drill
  doubts: Doubt[]
  onDoubt(section: string, text: string, context: string): void
  onFinish(o: ExerciseOutcome): void
  onClose(): void
}) {
  const links = useCourseLinks()
  const started = useRef(Date.now())
  const [grades, setGrades] = useState<number[]>([])
  const last = useRef<HTMLLIElement>(null)
  const done = grades.length === drill.steps.length
  const score = grades.length ? grades.reduce((a, b) => a + b, 0) / drill.steps.length : 0

  useEffect(() => {
    if (grades.length) last.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    else document.querySelector('.page-scroll')?.scrollTo({ top: 0 })
  }, [grades.length])

  return (
    <div className="course-session drill-session">
      <div className="session-bar">
        <button className="btn small" onClick={onClose}>
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-mode is-drill">Guided exercise</span>
        <span className="session-title">{drill.title}</span>
        <span className="session-elapsed">
          {grades.length}/{drill.steps.length} steps
        </span>
      </div>

      <Md text={drill.prompt} className="drill-prompt" link />
      <p className="muted small">
        Paper and pen: try each step before looking. A wrong try teaches more than an answer read at once.
        {links && (
          <>
            {' '}
            <button className="link-btn" onClick={() => openUnit(links.coursePageId, unit.id)}>
              <GraduationCap size={13} /> {unit.title}
            </button>
          </>
        )}
      </p>

      <ol className="drill-steps">
        {drill.steps.slice(0, grades.length + 1).map((s, i) => (
          <li key={i} ref={i === grades.length || (done && i === grades.length - 1) ? last : undefined} className="drill-step">
            <span className="quiz-n">{i + 1}</span>
            <DrillStepCard
              step={s}
              grade={grades[i]}
              onGrade={(v) => setGrades((g) => [...g, v])}
              doubt={
                <DoubtButton
                  open={doubts.some((d) => d.section === `${drill.title}, ${i + 1}`)}
                  onSave={(text) => onDoubt(`${drill.title}, ${i + 1}`, text, [drill.prompt, s.ask, s.answer, s.why ?? ''].join('\n\n'))}
                />
              }
            />
          </li>
        ))}
      </ol>

      {done && (
        <>
          {drill.recipe && (
            <div className="kp-box is-key drill-recipe">
              <h4>
                <Route size={15} /> The method, for the next one
              </h4>
              <Md text={drill.recipe} />
            </div>
          )}
          <div className="session-end">
            <span className="muted small">
              {score >= 0.8
                ? 'You know the method: next, the real exercises of the past exams.'
                : score >= 0.45
                  ? 'Good base. Tomorrow try it again on a blank sheet, without the steps.'
                  : 'Normal the first time: this exercise comes back in the plan.'}
            </span>
            <button className="btn primary" onClick={() => onFinish(outcome(score, started.current, (drill.minutes ?? 25) * 3))}>
              Save and update the plan
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function DrillStepCard({
  step,
  grade,
  onGrade,
  doubt
}: {
  step: Drill['steps'][number]
  grade: number | undefined
  onGrade(v: number): void
  doubt: React.ReactNode
}) {
  const [hint, setHint] = useState(false)
  const [shown, setShown] = useState(false)
  const graded = GRADES.find((g) => g.value === grade)
  return (
    <div className="drill-body">
      <Md text={step.ask} className="drill-ask" link />
      {hint && step.hint && (
        <div className="drill-hint">
          <Lightbulb size={15} /> <Md text={step.hint} />
        </div>
      )}
      {!shown ? (
        <div className="drill-actions">
          {step.hint && !hint && (
            <button className="btn small" onClick={() => setHint(true)}>
              <Lightbulb size={13} /> Hint
            </button>
          )}
          <button className="btn small primary" onClick={() => setShown(true)}>
            <Eye size={13} /> Show the answer
          </button>
        </div>
      ) : (
        <>
          <Md text={step.answer} className="drill-answer" link />
          {step.why && (
            <div className="drill-why">
              <strong>Why</strong>
              <Md text={step.why} link />
            </div>
          )}
          <div className="drill-actions">
            {graded ? (
              <span className={`ux-last is-${graded.tone}`}>{graded.label}</span>
            ) : (
              GRADES.map((g) => (
                <button key={g.value} className={`res-btn is-${g.tone}`} onClick={() => onGrade(g.value)}>
                  {g.label}
                </button>
              ))
            )}
            {doubt}
          </div>
        </>
      )}
    </div>
  )
}

/** One exercise of a past exam on its own: solve it on paper, correct it, say how it went. */
export function ExerciseSession({
  exam,
  ex,
  onFinish,
  onClose
}: {
  exam: PastExam
  ex: PastExam['exercises'][number]
  onFinish(o: ExerciseOutcome): void
  onClose(): void
}) {
  const links = useCourseLinks()
  const [started, setStarted] = useState<number | null>(null)
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(t)
  }, [])
  if (!links) return null
  const { pack } = links.data
  const page = links.materials[exam.material]
  const budget = exerciseBudget(pack, exam, ex.n)
  const spent = started ? Math.floor((Date.now() - started) / 60_000) : 0

  return (
    <div className="course-session drill-session">
      <div className="session-bar">
        <button className="btn small" onClick={onClose}>
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-mode is-drill">Exam exercise</span>
        <span className="session-title">
          Ex. {ex.n}, {exam.title}
        </span>
        {started && (
          <span className="session-elapsed">
            {spent} of {budget} min
          </span>
        )}
      </div>

      <Md text={ex.title} className="drill-prompt" />
      <div className="exam-ex-units">
        {ex.units.map((u) => (
          <button key={u} className="unit-chip" title="Open the lesson" onClick={() => openUnit(links.coursePageId, u)}>
            {unitTitle(pack, u)}
          </button>
        ))}
      </div>

      <ol className="drill-steps">
        <li className="drill-step">
          <span className="quiz-n">1</span>
          <div className="drill-body">
            <p>
              Solve only this exercise, on paper, in about <strong>{budget} minutes</strong>
              {exam.date ? ` (exam of ${formatDate(exam.date)}, ${ex.points} points)` : ''}. Stuck for more than five minutes? Open the
              lesson, then go on.
            </p>
            <div className="drill-actions">
              <button
                className="btn small primary"
                disabled={!page}
                title={page ? 'Open the exam text in a new tab' : 'The exam PDF is not in the subject yet'}
                onClick={() => {
                  setStarted((s) => s ?? Date.now())
                  if (page) useWorkspace.getState().openInNewTab(page.id)
                }}
              >
                {started ? <FileText size={13} /> : <Play size={13} />} {started ? 'Open the text again' : 'Open the text and start'}
              </button>
            </div>
          </div>
        </li>
        {(started || !page) && (
          <li className="drill-step">
            <span className="quiz-n">2</span>
            <div className="drill-body">
              <p>Now compare with the solution, line by line. Next to each mistake write why it happened.</p>
              <div className="drill-actions">
                {exam.solutionRef && (
                  <button
                    className="btn small ref-btn"
                    disabled={!links.materials[exam.solutionRef.material]}
                    onClick={() => openRef(links.materials, exam.solutionRef!)}
                  >
                    <BookOpen size={13} /> {refText(exam.solutionRef, links.materialLabels)}
                  </button>
                )}
                {!exam.solutionRef && (
                  <span className="muted small">
                    {page?.solutionAssetId ? 'The solution is beside the exam text.' : 'No solution in the materials: check it against the lesson.'}
                  </span>
                )}
              </div>
            </div>
          </li>
        )}
        {(started || !page) && (
          <li className="drill-step">
            <span className="quiz-n">3</span>
            <div className="drill-body">
              <p>How did it go, before looking at the solution?</p>
              {started && spent < QUICK && (
                <p className="muted small">
                  <HelpCircle size={13} /> You started {spent < 1 ? 'just now' : `${spent} min ago`}: say “solved” only if you wrote it down.
                  The plan trusts you.
                </p>
              )}
              <div className="drill-actions">
                {(
                  [
                    [1, 'Solved', 'solved'],
                    [0.5, 'Partly', 'partial'],
                    [0, 'Not solved', 'failed']
                  ] as const
                ).map(([v, label, tone]) => (
                  <button key={tone} className={`res-btn is-${tone}`} onClick={() => onFinish(outcome(v, started ?? Date.now(), budget * 3))}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </li>
        )}
      </ol>
    </div>
  )
}
