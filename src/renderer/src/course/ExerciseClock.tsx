import { useEffect, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { CourseData, PastExam } from '@shared/course'
import { peekContent, updateContent } from '@/store/content'
import { exerciseBudget, exerciseSpent, switchExercise } from '@/lib/course/planner'

/**
 * Time spent on each exercise of the mock exam being done, against its share
 * of the exam time. Shown next to the exercises in the course and in the exam
 * PDF: press it when starting an exercise, the previous one stops by itself.
 */

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

/** Re-renders every second while `on`. */
export function useTick(on: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [on])
  return on ? now : Date.now()
}

/** Starts (or pauses) the clock of an exercise of the pending exam, on the latest saved course. */
export function toggleExercise(coursePageId: string, n: string): void {
  const data = peekContent(coursePageId)?.course
  const p = data?.state.pendingExam
  if (!data || !p) return
  updateContent(coursePageId, { course: { ...data, state: { ...data.state, pendingExam: switchExercise(p, n) } } })
}

export function ExerciseClock({
  coursePageId,
  data,
  exam,
  n
}: {
  coursePageId: string
  data: CourseData
  exam: PastExam
  n: string
}) {
  const p = data.state.pendingExam?.examId === exam.id ? data.state.pendingExam : null
  const running = p?.current?.n === n
  const now = useTick(running)
  const budget = exerciseBudget(data.pack, exam, n)
  if (!p) return <span className="ex-budget muted small">~{Math.round(budget)} min</span>
  const spent = exerciseSpent(p, n, now)
  const over = spent > budget * 60_000
  return (
    <button
      className={`ex-clock ${running ? 'is-running' : ''} ${over ? 'is-over' : ''}`}
      title={running ? 'Pause this exercise' : 'Working on this exercise now: start its clock'}
      onClick={() => toggleExercise(coursePageId, n)}
    >
      {running ? <Pause size={12} /> : <Play size={12} />}
      <span>
        {clock(spent)} / ~{Math.round(budget)} min
      </span>
    </button>
  )
}
