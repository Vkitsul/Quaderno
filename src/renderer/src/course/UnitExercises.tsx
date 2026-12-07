import { useState } from 'react'
import { BookOpen, ChevronDown, ChevronRight, ClipboardList, FileText } from 'lucide-react'
import type { CourseUnit, ExerciseResult, PastExam } from '@shared/course'
import { useWorkspace } from '@/store/workspace'
import { exerciseResult, exercisesOfUnit } from '@/lib/course/planner'
import { formatDate } from '@/lib/study'
import { Md } from './Md'
import { openRef, refText, useCourseLinks } from './links'

/**
 * The exercises of the past exams that need this unit: practice one kind of
 * exercise at a time, without a whole exam. Each one opens at its exam PDF
 * (with its solution, when there is one) and its result updates the unit.
 */

const RESULTS: { value: ExerciseResult; label: string }[] = [
  { value: 'solved', label: 'Solved' },
  { value: 'partial', label: 'Partly' },
  { value: 'failed', label: 'Not solved' }
]

const RESULT_LABEL: Record<ExerciseResult, string> = {
  solved: 'Solved',
  partial: 'Partly',
  failed: 'Not solved',
  skipped: 'Skipped'
}

const SHOWN = 4

export function UnitExercises({
  unit,
  onRecord
}: {
  unit: CourseUnit
  onRecord(exam: PastExam, n: string, result: ExerciseResult): void
}) {
  const links = useCourseLinks()
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  if (!links) return null
  const { pack, state } = links.data
  const items = exercisesOfUnit(pack, unit.id)
  if (!items.length) return null
  // Not done yet first, then the ones that went badly, then the rest.
  const rank = (exam: PastExam, n: string): number => {
    const r = exerciseResult(state, exam.id, n)?.result
    return r === undefined ? 0 : r === 'solved' ? 2 : 1
  }
  const sorted = [...items].sort((a, b) => rank(a.exam, a.ex.n) - rank(b.exam, b.ex.n))
  const shown = all ? sorted : sorted.slice(0, SHOWN)

  return (
    <section className="unit-exercises">
      <h3 className="session-h">
        <ClipboardList size={18} /> From past exams
        <span className="muted small">
          {items.length} {items.length === 1 ? 'exercise needs' : 'exercises need'} this unit
        </span>
      </h3>
      {shown.map(({ exam, ex }) => {
        const key = `${exam.id}#${ex.n}`
        const page = links.materials[exam.material]
        const last = exerciseResult(state, exam.id, ex.n)
        return (
          <div key={key} className="ux-row">
            <div className="ux-head">
              <span className="exam-ex-n">Ex. {ex.n}</span>
              <Md inline className="ux-title" text={ex.title} />
              <span className="muted small ux-meta">
                {exam.date ? formatDate(exam.date) : exam.title} · {ex.points} pt
              </span>
              {last && <span className={`ux-last is-${last.result}`}>{RESULT_LABEL[last.result]}</span>}
            </div>
            <div className="ux-actions">
              <button
                className="btn small"
                disabled={!page}
                title={page ? 'Open the exam text in a new tab' : 'The exam PDF is not in the subject yet'}
                onClick={() => {
                  if (page) useWorkspace.getState().openInNewTab(page.id)
                  setOpen(key)
                }}
              >
                <FileText size={13} /> Try it{page?.solutionAssetId ? ' (with solution)' : ''}
              </button>
              {exam.solutionRef && (
                <button
                  className="btn small ref-btn"
                  disabled={!links.materials[exam.solutionRef.material]}
                  onClick={() => openRef(links.materials, exam.solutionRef!)}
                >
                  <BookOpen size={13} /> {refText(exam.solutionRef, links.materialLabels)}
                </button>
              )}
              {open === key ? (
                <span className="ux-record">
                  <span className="muted small">How did it go?</span>
                  {RESULTS.map((r) => (
                    <button
                      key={r.value}
                      className={`res-btn is-${r.value}`}
                      onClick={() => {
                        onRecord(exam, ex.n, r.value)
                        setOpen(null)
                      }}
                    >
                      {r.label}
                    </button>
                  ))}
                </span>
              ) : (
                <button className="btn small" onClick={() => setOpen(key)}>
                  Record a result
                </button>
              )}
            </div>
          </div>
        )
      })}
      {items.length > SHOWN && (
        <button className="session-toggle" onClick={() => setAll((v) => !v)}>
          {all ? <ChevronDown size={15} /> : <ChevronRight size={15} />} {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  )
}
