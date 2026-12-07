import { useState } from 'react'
import { ArrowLeft, BookOpen, FileText, Play } from 'lucide-react'
import type { CoursePack, ExerciseResult, PastExam } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { useTimer } from '@/store/timer'
import { toast } from '@/store/ui'
import { examMinutes, exerciseMinutesOf, unitTitle, type Feedback } from '@/lib/course/planner'
import { ExerciseClock } from './ExerciseClock'
import { formatDate } from '@/lib/study'
import { FeedbackForm } from './StudySession'
import { Md } from './Md'
import { openRef, openUnit, refText, useCourseLinks } from './links'

const RESULTS: { value: ExerciseResult; label: string }[] = [
  { value: 'solved', label: 'Solved' },
  { value: 'partial', label: 'Partly' },
  { value: 'failed', label: 'Not solved' },
  { value: 'skipped', label: 'Skipped' }
]

/**
 * A past exam used as a mock exam: start it with the timer (the exam opens
 * in a new tab), then say exercise by exercise how it went.
 */
export function ExamSession({
  pack,
  exam,
  page,
  started,
  onStart,
  onFinish,
  onClose
}: {
  pack: CoursePack
  exam: PastExam
  page: PageMeta | undefined
  started: boolean
  onStart(): void
  onFinish(fb: Feedback): void
  onClose(): void
}) {
  const [results, setResults] = useState<Record<string, ExerciseResult>>({})
  const links = useCourseLinks()
  const minutes = examMinutes(pack, exam)
  const complete = exam.exercises.every((ex) => results[ex.n])

  const start = (): void => {
    if (!page) {
      toast('Import the materials first: the exam is not in the subject yet.', 'error')
      return
    }
    const ws = useWorkspace.getState()
    ws.openInNewTab(page.id)
    useTimer.getState().start('exam', { pageId: page.id, minutes })
    onStart()
  }

  const total = exam.exercises.reduce((s, ex) => s + ex.points, 0)

  return (
    <div className="course-session">
      <div className="session-bar">
        <button className="btn small" onClick={onClose}>
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-mode is-exam">Mock exam</span>
        <span className="session-title">{exam.title}</span>
        {exam.date && <span className="session-elapsed">{formatDate(exam.date)}</span>}
      </div>

      <div className="exam-intro">
        <p>
          A real past exam, in <strong>{minutes} minutes</strong>, without looking at notes or solutions. When the time is
          up (or you hand in early), correct it with the official solution and record how each exercise went: the
          topics you missed come back in the plan from tomorrow.
        </p>
        <p className="muted small">
          Each exercise has its share of the time, by points. Once started, press the clock of the exercise you are working
          on (here or in the Course panel of the exam PDF): an exercise solved far beyond its time counts as a topic to
          speed up.
        </p>
        <div className="exam-actions">
          <button className="btn primary" onClick={start} disabled={!page}>
            <Play size={14} /> {started ? 'Start again' : 'Start the timed exam'}
          </button>
          {page && (
            <button className="btn" onClick={() => useWorkspace.getState().openInNewTab(page.id)}>
              <FileText size={14} /> Open the text{page.solutionAssetId ? ' and solution' : ''}
            </button>
          )}
          {exam.solutionRef && links && (
            <button
              className="btn ref-btn"
              disabled={!links.materials[exam.solutionRef.material]}
              title="Worked solution of this exam"
              onClick={() => openRef(links.materials, exam.solutionRef!)}
            >
              <BookOpen size={14} /> Worked solution: {refText(exam.solutionRef, links.materialLabels)}
            </button>
          )}
          {!page && <span className="muted small">The exam PDF is not in the subject: import the materials from Settings.</span>}
        </div>
      </div>

      <h3 className="session-h">{started ? 'How did each exercise go?' : 'Exercises'}</h3>
      <div className="exam-exercises">
        {exam.exercises.map((ex) => (
          <div key={ex.n} className="exam-ex">
            <div className="exam-ex-head">
              <span className="exam-ex-n">Ex. {ex.n}</span>
              <Md inline className="exam-ex-title" text={ex.title} />
              <span className="muted small">{ex.points} pt</span>
              {links && <ExerciseClock coursePageId={links.coursePageId} data={links.data} exam={exam} n={ex.n} />}
            </div>
            <div className="exam-ex-units">
              {ex.units.map((u) =>
                links ? (
                  <button key={u} className="unit-chip" title="Open the lesson" onClick={() => openUnit(links.coursePageId, u)}>
                    {unitTitle(pack, u)}
                  </button>
                ) : (
                  <span key={u} className="unit-chip">
                    {unitTitle(pack, u)}
                  </span>
                )
              )}
            </div>
            <div className="exam-ex-results">
              {RESULTS.map((r) => (
                <button
                  key={r.value}
                  className={`res-btn is-${r.value} ${results[ex.n] === r.value ? 'on' : ''}`}
                  onClick={() => setResults((s) => ({ ...s, [ex.n]: r.value }))}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {complete ? (
        <FeedbackForm
          title="How hard was the exam overall?"
          scoreLabel="Estimated score"
          score={
            total
              ? exam.exercises.reduce(
                  (s, ex) => s + ex.points * { solved: 1, partial: 0.5, failed: 0, skipped: 0 }[results[ex.n]],
                  0
                ) / total
              : undefined
          }
          onSave={(difficulty, note) =>
            onFinish({
              kind: 'exam',
              target: exam.id,
              difficulty,
              exercises: results,
              exerciseMinutes:
                links?.data.state.pendingExam?.examId === exam.id ? exerciseMinutesOf(links.data.state.pendingExam) : undefined,
              note,
              minutes
            })
          }
        />
      ) : (
        <p className="muted small session-end">Mark every exercise to record the result.</p>
      )}
    </div>
  )
}
