import type { CourseData, CourseUnit, PastExam } from '@shared/course'
import { addDays, dayKey, examsDone, startOfDay, unitState, unitStats } from './planner'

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

const recentExams = (pack: CourseData['pack']): PastExam[] =>
  [...pack.exams].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, RECENT)

/** What each unit is worth now, 0..1. */
function valueNow({ pack, state }: CourseData): Value {
  const practised = new Map(unitStats(pack, state).map((s) => [s.unit.id, s.exercises]))
  return (id) => {
    const s = unitState(state, id)
    // Without exercises a good quiz says little about the exam.
    const n = practised.get(id) ?? 0
    return s.learned ? s.mastery * (n === 0 ? 0.6 : n === 1 ? 0.8 : 1) : 0
  }
}

/** Points out of 30 each unit is worth in the recent exams, and how much of them is secured (0..1). */
export function pointsMap(data: CourseData): { unit: CourseUnit; points: number; known: number }[] {
  const exams = recentExams(data.pack)
  const now = valueNow(data)
  const points = new Map<string, number>()
  for (const e of exams) {
    const total = e.exercises.reduce((s, ex) => s + ex.points, 0)
    for (const ex of e.exercises)
      for (const id of ex.units) points.set(id, (points.get(id) ?? 0) + (FULL * ex.points) / total / ex.units.length / exams.length)
  }
  return data.pack.units.map((unit) => ({ unit, points: points.get(unit.id) ?? 0, known: now(unit.id) }))
}

/** The course with today's estimate written down, to show how the grade moves. `before`: the course as it was. */
export function recordGrade(next: CourseData, before: CourseData, now = Date.now()): CourseData {
  const round = (d: CourseData): number => Math.round(estimateGrade(d).grade * 10) / 10
  const grades = { ...next.state.grades }
  // The first time, where the student starts from.
  if (!Object.keys(grades).length) grades[dayKey(addDays(startOfDay(now), -1))] = round(before)
  grades[dayKey(now)] = round(next)
  return { ...next, state: { ...next.state, grades } }
}

/** The estimate of a week ago, or the first one since then. */
export function gradeBefore(state: CourseData['state'], today: number): number | null {
  const from = dayKey(addDays(today, -7))
  const to = dayKey(today)
  const past = Object.entries(state.grades ?? {}).filter(([d]) => d < to).sort(([a], [b]) => a.localeCompare(b))
  return (past.filter(([d]) => d <= from).at(-1) ?? past[0])?.[1] ?? null
}

export function estimateGrade(data: CourseData): GradeEstimate {
  const { pack, state } = data
  const exams = recentExams(pack)
  const now = valueNow(data)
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
