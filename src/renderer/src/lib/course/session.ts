import type { CourseData, SessionSettings } from '@shared/course'
import { addDays, buildPlan, dayKey, drillMinutes, examMinutes, examsDone, exerciseTaskMinutes, openDrills, parseDay, singleExercises, reviewMinutes, startOfDay, unitState, type Plan, type PlanTask } from './planner'

/**
 * One plan for all the exams of a session.
 *
 * Each course plans its own days, but the study time is one: here every day is
 * divided among the courses, then each course fills the part it was given.
 * A day goes to few subjects, in blocks long enough for a lesson and its
 * review or for a mock exam; the others get the following days, so nothing is
 * left behind. Like the plan of a course, nothing is stored.
 */

const DAY = 86_400_000

export const DEFAULT_SESSION: SessionSettings = { minutes: 360, restDays: [], at: 0 }

/**
 * A block fits a mock exam with its correction.
 * shortcut: with less than three hours a day shared by several exams no mock exam is planned
 * (they can still be started by hand); split text and correction over two days if it is ever needed.
 */
const BLOCK = 180

export interface SessionCourse {
  /** Page of the guided course. */
  id: string
  /** YYYY-MM-DD */
  examDate: string | null | undefined
  data: CourseData
}

export interface SessionDay {
  day: number
  /** What to do, course by course. */
  parts: { id: string; tasks: PlanTask[]; minutes: number }[]
  minutes: number
  rest: boolean
  /** Courses whose exam is on this day. */
  exams: string[]
}

export interface Session {
  /** Several exams share the study time (a single course follows its own settings). */
  shared: boolean
  settings: SessionSettings
  days: SessionDay[]
  plans: Map<string, Plan>
}

/** The shared settings: the latest copy among the courses. */
export function sessionSettings(courses: SessionCourse[]): SessionSettings {
  return courses
    .map((c) => c.data.state.settings.session)
    .reduce<SessionSettings>((best, s) => (s && s.at > best.at ? s : best), DEFAULT_SESSION)
}

/**
 * Minutes of study a course still needs, as of this morning: what is done
 * today does not change who today belongs to.
 */
function workLeft({ pack, state }: CourseData, today: number): number {
  const doneToday = state.log.filter((l) => l.at >= today)
  const learnedToday = new Set(doneToday.filter((l) => l.kind === 'lesson').map((l) => l.target))
  const examsToday = new Set(doneToday.filter((l) => l.kind === 'exam').map((l) => l.target))
  let minutes = 0
  for (const u of pack.units) {
    const s = unitState(state, u.id)
    const learned = s.learned && !learnedToday.has(u.id)
    minutes += (learned ? 0 : u.minutes) + reviewMinutes(u) * (learned && s.mastery >= 0.7 ? 1 : 2)
  }
  const done = examsDone(state)
  const mocks = pack.exams.filter((e) => !done.has(e.id) || examsToday.has(e.id)).slice(0, 5)
  // Exercises done today still count, for the same reason.
  const drillsToday = doneToday.filter((l) => l.drill).length * 25
  const exercises =
    openDrills(pack, state).reduce((sum, d) => sum + drillMinutes(d.drill), drillsToday) +
    singleExercises(pack, state).slice(0, 10).reduce((sum, e) => sum + exerciseTaskMinutes(pack, e.exam, e.ex.n), 0)
  return (minutes + exercises + mocks.reduce((sum, e) => sum + examMinutes(pack, e) + 30, 0)) * (state.settings.priority ?? 1)
}

const round5 = (n: number): number => Math.round(n / 5) * 5

/** Minutes of each course on each day, from today to the last exam. */
export function shareDays(courses: SessionCourse[], settings: SessionSettings, now = Date.now()): Map<number, Map<string, number>> {
  const today = startOfDay(now)
  const out = new Map<number, Map<string, number>>()
  const active = courses
    .map((c) => ({ id: c.id, exam: parseDay(c.examDate) ?? 0, need: workLeft(c.data, today), left: 0, credit: 0, log: c.data.state.log }))
    .filter((c) => c.exam > today)
  if (!active.length) return out
  const lastDay = Math.max(...active.map((c) => c.exam))
  for (const c of active) c.left = c.need

  /** Work per day each course needs from this day on, as shares of the total. */
  const shares = (list: typeof active, day: number): number[] => {
    // Even a finished course keeps a little time, to stay fresh until its exam.
    const rate = list.map((c) => Math.max(c.left, c.need * 0.15, 1) / Math.max(1, Math.round((c.exam - day) / DAY)))
    const sum = rate.reduce((a, b) => a + b, 0)
    return rate.map((r) => r / sum)
  }

  // Who was left behind in the last week starts ahead.
  const week = addDays(today, -7)
  const studied = active.map((c) => c.log.filter((l) => l.at >= week && l.at < today).reduce((s, l) => s + (l.minutes ?? 0), 0))
  const total = studied.reduce((a, b) => a + b, 0)
  shares(active, today).forEach((s, i) => (active[i].credit = s * total - studied[i]))

  for (let day = today; day < lastDay; day = addDays(day, 1)) {
    const open = active.filter((c) => c.exam > day)
    const tomorrow = addDays(day, 1)
    const eve = open.filter((c) => c.exam === tomorrow)
    // Two exams on consecutive days: the second has only half a day for itself, so it gets the day before the eve of the first.
    const early = eve.length ? [] : open.filter((c) => c.exam === addDays(day, 3) && active.some((o) => o.exam === addDays(day, 2)))
    const examToday = courses.some((c) => parseDay(c.examDate) === day)
    const rest = (settings.restDays.includes(new Date(day).getDay()) || !!settings.daysOff?.includes(dayKey(day))) && !eve.length
    // After an exam only half a day is left.
    const minutes = rest ? 0 : examToday ? settings.minutes / 2 : settings.minutes
    const given = new Map<string, number>()
    out.set(day, given)
    if (!minutes) continue
    shares(open, day).forEach((s, i) => (open[i].credit += s * minutes))
    // The day before an exam belongs to that exam.
    const blocks = Math.min(3, Math.max(1, Math.floor(minutes / BLOCK)))
    const chosen = eve.length ? eve : early.length ? early : [...open].sort((a, b) => b.credit - a.credit).slice(0, blocks)
    for (const c of chosen) {
      const part = round5(minutes / chosen.length)
      given.set(c.id, part)
      c.credit -= part
      c.left = Math.max(0, c.left - part)
    }
  }
  return out
}

/** The plan of the whole session, and the one of each course inside it. */
export function buildSession(courses: SessionCourse[], now = Date.now()): Session {
  const shared = courses.length > 1
  const settings = sessionSettings(courses)
  const given = shared ? shareDays(courses, settings, now) : null
  const examDays = new Set(courses.map((c) => parseDay(c.examDate)))
  const plans = new Map<string, Plan>()
  for (const c of courses) {
    const budget = given ? (day: number) => given.get(day)?.get(c.id) ?? 0 : undefined
    plans.set(c.id, buildPlan(c.data, c.examDate, now, budget, (day) => examDays.has(day)))
  }
  const today = startOfDay(now)
  const last = Math.max(today, ...courses.map((c) => parseDay(c.examDate) ?? 0))
  const days: SessionDay[] = []
  for (let day = today; day <= last; day = addDays(day, 1)) {
    const parts = courses.flatMap((c) => {
      const d = plans.get(c.id)!.days.find((x) => x.day === day)
      return d?.tasks.length ? [{ id: c.id, tasks: d.tasks, minutes: d.minutes }] : []
    })
    days.push({
      day,
      parts,
      minutes: parts.reduce((s, p) => s + p.minutes, 0),
      rest: given ? given.get(day)?.size === 0 : courses.some((c) => plans.get(c.id)!.days.some((d) => d.day === day && d.rest)),
      exams: courses.filter((c) => parseDay(c.examDate) === day).map((c) => c.id)
    })
  }
  return { shared, settings, days, plans }
}

export interface SessionTask {
  id: string
  task: PlanTask
}

/** Of the tasks of a day, in their order, those that fit in the given minutes. */
export function fitTasks(tasks: SessionTask[], minutes: number): SessionTask[] {
  let left = minutes
  return tasks.filter(({ task }) => {
    if (task.minutes <= 0 || task.minutes > left) return false
    left -= task.minutes
    return true
  })
}
