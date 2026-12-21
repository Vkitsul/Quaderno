import type { CourseData, CourseUnit, PastExam } from '@shared/course'
import { examsDone, unitState, unitStats } from './planner'

/**
 * A rough guess of the grade if the exam were today: the recent past exams,
 * each exercise worth what the student knows of the units it needs. It is on
 * the low side on purpose: knowing a lesson is not yet solving an exercise.
 */

export const PASS = 18
export const FULL = 30

/** Exams the estimate looks at. */
const RECENT = 8

/** What a unit is worth in an exam exercise, 0..1. */
type Value = (id: string) => number

function exercise(units: string[], value: Value): number {
  if (!units.length) return 0
  const v = units.map(value)
  // The weakest topic of an exercise holds back the others.
  return 0.6 * (v.reduce((a, b) => a + b, 0) / v.length) + 0.4 * Math.min(...v)
}

function gradeOf(exams: PastExam[], value: Value): number {
  let sum = 0
  for (const e of exams) {
    const total = e.exercises.reduce((s, ex) => s + ex.points, 0)
    if (total) sum += e.exercises.reduce((s, ex) => s + ex.points * exercise(ex.units, value), 0) / total
  }
  return exams.length ? (FULL * sum) / exams.length : 0
}

export interface GradeEstimate {
  /** Out of 30. */
  grade: number
  /** Units that would raise it the most for the time they take, best first. */
  gains: { unit: CourseUnit; points: number }[]
}

export function estimateGrade({ pack, state }: CourseData): GradeEstimate {
  const exams = [...pack.exams].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, RECENT)
  const practised = new Map(unitStats(pack, state).map((s) => [s.unit.id, s.exercises]))
  const now: Value = (id) => {
    const s = unitState(state, id)
    // Without exercises a good quiz says little about the exam.
    const n = practised.get(id) ?? 0
    return s.learned ? s.mastery * (n === 0 ? 0.6 : n === 1 ? 0.8 : 1) : 0
  }
  let grade = gradeOf(exams, now)
  // Whole mock exams, when there are some, tell more than any guess.
  const mocks = state.log.filter((l) => l.kind === 'exam' && l.score !== undefined).slice(-3)
  if (mocks.length && examsDone(state).size) {
    const avg = (FULL * mocks.reduce((s, l) => s + l.score!, 0)) / mocks.length
    grade = 0.4 * grade + 0.6 * avg
  }
  const base = gradeOf(exams, now)
  const gains = pack.units
    .map((unit) => {
      const better = gradeOf(exams, (id) => (id === unit.id ? Math.max(now(id), 0.85) : now(id)))
      const minutes = unitState(state, unit.id).learned ? unit.minutes * 0.6 : unit.minutes
      return { unit, points: better - base, minutes }
    })
    .filter((g) => g.points >= 0.1)
    .sort((a, b) => b.points / b.minutes - a.points / a.minutes)
    .map(({ unit, points }) => ({ unit, points }))
  return { grade, gains }
}
