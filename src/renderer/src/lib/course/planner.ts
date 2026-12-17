import type {
  ActivityLog,
  CourseData,
  CoursePack,
  CourseSettings,
  CourseState,
  CourseQuestion,
  CourseUnit,
  Difficulty,
  ExerciseResult,
  GlossaryEntry,
  Mistake,
  PendingExam,
  PastExam,
  UnitState
} from '@shared/course'

/**
 * The adaptive study plan.
 *
 * Nothing here is stored: the plan is simulated day by day from today to the
 * day before the exam, starting from the current state of every unit. After
 * each activity the student says how it went, the state changes (mastery,
 * next review) and the plan is computed again: hard units come back sooner,
 * easy ones move further away, and failed exercises of a mock exam send their
 * units back to review the next day.
 */

const DAY = 86_400_000

export const DEFAULT_SETTINGS: CourseSettings = { dailyMinutes: 120, restDays: [] }

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  1: 'Easy',
  2: 'Fine',
  3: 'Hard',
  4: 'Very hard'
}

export const RESULT_VALUE: Record<ExerciseResult, number> = {
  solved: 1,
  partial: 0.5,
  failed: 0.1,
  skipped: 0
}

/** How well it went, from the felt difficulty alone. */
const DIFFICULTY_PERF: Record<Difficulty, number> = { 1: 0.95, 2: 0.78, 3: 0.5, 4: 0.25 }

export function emptyUnitState(): UnitState {
  return { learned: false, mastery: 0, lastAt: null, interval: 1, struggles: 0 }
}

export function initialState(pack: CoursePack, prev?: CourseState): CourseState {
  const units: Record<string, UnitState> = {}
  for (const u of pack.units) units[u.id] = prev?.units[u.id] ?? emptyUnitState()
  return {
    units,
    log: prev?.log ?? [],
    settings: { ...DEFAULT_SETTINGS, ...prev?.settings },
    pendingExam: prev?.pendingExam ?? null,
    mistakes: Object.fromEntries(
      Object.entries(prev?.mistakes ?? {}).filter(([, m]) => pack.units.some((u) => u.id === m.unit && u.quiz.some((q) => q.id === m.question)))
    ),
    cards: prev?.cards ?? {},
    notes: prev?.notes ?? {}
  }
}

export function unitState(state: CourseState, id: string): UnitState {
  return state.units[id] ?? emptyUnitState()
}

// --- Dates ------------------------------------------------------------------------

export function startOfDay(t: number | Date = Date.now()): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function dayKey(t: number): string {
  const d = new Date(t)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function parseDay(date: string | null | undefined): number | null {
  if (!date) return null
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d).getTime()
}

/** Adds whole days keeping local midnight (daylight saving changes included). */
export function addDays(t: number, days: number): number {
  const d = new Date(t)
  d.setDate(d.getDate() + days)
  return startOfDay(d)
}

/** Minutes an exercise deserves in the real exam: the exam time shared by points. */
export function exerciseBudget(pack: CoursePack, exam: PastExam, n: string): number {
  const total = exam.exercises.reduce((s, ex) => s + ex.points, 0)
  const ex = exam.exercises.find((e) => e.n === n)
  if (!ex || !total) return 0
  return (examMinutes(pack, exam) * ex.points) / total
}

// --- Mistakes ----------------------------------------------------------------------------

/** Right answers in a row, on different days, that clear a mistake. */
export const MISTAKE_FIXED = 2

export function mistakeKey(unit: string, question: string): string {
  return `${unit}/${question}`
}

/**
 * Records an answer to a question: a wrong one becomes (again) a mistake to
 * fix, a right one moves an open mistake towards being fixed.
 */
export function recordAnswer(state: CourseState, unit: string, question: string, value: number, now = Date.now()): CourseState {
  const key = mistakeKey(unit, question)
  const mistakes = { ...(state.mistakes ?? {}) }
  const m = mistakes[key]
  if (value < 1) mistakes[key] = { unit, question, at: now, streak: 0, misses: (m?.misses ?? 0) + 1 }
  else if (!m) return state
  // Answering it right twice in the same sitting proves little: the second one must come another day.
  else if (m.rightAt !== undefined && startOfDay(m.rightAt) === startOfDay(now)) return state
  else if (m.streak + 1 >= MISTAKE_FIXED) delete mistakes[key]
  else mistakes[key] = { ...m, streak: m.streak + 1, rightAt: now }
  return { ...state, mistakes }
}

/** Open mistakes, the oldest first, with their question. */
export function openMistakes(pack: CoursePack, state: CourseState): { m: Mistake; unit: CourseUnit; q: CourseQuestion }[] {
  const out: { m: Mistake; unit: CourseUnit; q: CourseQuestion }[] = []
  for (const m of Object.values(state.mistakes ?? {})) {
    const unit = pack.units.find((u) => u.id === m.unit)
    const q = unit?.quiz.find((x) => x.id === m.question)
    if (unit && q) out.push({ m, unit, q })
  }
  return out.sort((a, b) => a.m.at - b.m.at)
}

// --- Flashcards --------------------------------------------------------------------------

/** Days before a card comes back, by box. */
const CARD_DAYS = [0, 1, 3, 7, 16]

/** Glossary cards due today: missed ones and new ones first. At most `limit` new cards a day. */
export function dueCards(pack: CoursePack, state: CourseState, today = startOfDay(), limit = 15): GlossaryEntry[] {
  const cards = state.cards ?? {}
  const due: GlossaryEntry[] = []
  const fresh: GlossaryEntry[] = []
  for (const g of pack.glossary ?? []) {
    const c = cards[g.term]
    if (!c) {
      // New terms only once their unit has been studied (or when they belong to no unit).
      if (!g.unit || unitState(state, g.unit).learned) fresh.push(g)
    } else if (c.due <= today) due.push(g)
  }
  due.sort((a, b) => (cards[a.term].box - cards[b.term].box) || (cards[a.term].due - cards[b.term].due))
  return [...due, ...fresh.slice(0, limit)]
}

/** Answer to a flashcard: known goes up one box, not known back to the first. */
export function gradeCard(state: CourseState, term: string, known: boolean, today = startOfDay()): CourseState {
  const prev = state.cards?.[term]
  const box = known ? Math.min(CARD_DAYS.length - 1, (prev?.box ?? 0) + 1) : 0
  const due = addDays(today, known ? CARD_DAYS[box] : 0)
  return { ...state, cards: { ...(state.cards ?? {}), [term]: { box, due } } }
}

/** Cards in the highest boxes, over all the glossary: 0..1. */
export function cardsKnown(pack: CoursePack, state: CourseState): number {
  const g = pack.glossary ?? []
  if (!g.length) return 0
  return g.filter((x) => (state.cards?.[x.term]?.box ?? 0) >= 3).length / g.length
}

/** Day (midnight) when the unit is due for review, or null if never studied. */
export function dueDay(u: UnitState): number | null {
  if (!u.learned || u.lastAt === null) return null
  return addDays(startOfDay(u.lastAt), Math.max(1, Math.round(u.interval)))
}

// --- Feedback -------------------------------------------------------------------------

export interface Feedback {
  kind: ActivityLog['kind']
  target: string
  difficulty: Difficulty
  /** 0..1, quiz or mock exam. */
  score?: number
  exercises?: Record<string, ExerciseResult>
  /** Mock exams: minutes spent on each exercise, when timed one by one. */
  exerciseMinutes?: Record<string, number>
  /** A single exercise of a past exam done on its own (kind `quiz`, target its unit). */
  exercise?: ActivityLog['exercise']
  minutes?: number
  note?: string
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x))
}

/** Performance of a lesson, review or quiz: felt difficulty and quiz score together. */
function performance(difficulty: Difficulty, score: number | undefined): number {
  const felt = DIFFICULTY_PERF[difficulty]
  return score === undefined ? felt : 0.45 * felt + 0.55 * score
}

/** Next state of a unit after it was studied or reviewed with this performance. */
function reviewed(u: UnitState, perf: number, at: number, first: boolean): UnitState {
  if (first) {
    const mastery = clamp01(0.85 * perf)
    return {
      learned: true,
      mastery,
      lastAt: at,
      interval: mastery >= 0.7 ? 3 : mastery >= 0.45 ? 2 : 1,
      struggles: perf < 0.5 ? 1 : 0
    }
  }
  const mastery = clamp01(0.55 * u.mastery + 0.45 * perf + (perf >= 0.7 ? 0.05 : 0))
  let interval: number
  let struggles = u.struggles
  if (perf >= 0.85) {
    interval = Math.max(3, u.interval * 2.6)
    struggles = 0
  } else if (perf >= 0.65) {
    interval = Math.max(2, u.interval * 2)
    struggles = 0
  } else if (perf >= 0.45) {
    interval = Math.max(1, u.interval * 1.1)
  } else {
    interval = 1
    struggles += 1
  }
  return { learned: true, mastery, lastAt: at, interval: Math.min(interval, 30), struggles }
}

/** Applies the student's feedback: updates the units and records the activity. */
export function applyFeedback(course: CourseData, fb: Feedback, now = Date.now()): CourseData {
  const { pack } = course
  const units = { ...course.state.units }
  let score = fb.score

  if (fb.kind === 'exam') {
    const exam = pack.exams.find((e) => e.id === fb.target)
    if (exam) {
      // Each unit gets the results of the exercises where it is needed.
      const perUnit = new Map<string, number[]>()
      let got = 0
      let total = 0
      for (const ex of exam.exercises) {
        const res = fb.exercises?.[ex.n] ?? 'skipped'
        const value = RESULT_VALUE[res]
        got += value * ex.points
        // Solved, but far beyond its share of the time: at the real exam it would not fit, so it counts a bit less.
        const spent = fb.exerciseMinutes?.[ex.n]
        const slow = spent !== undefined && res !== 'skipped' && spent > 1.4 * exerciseBudget(pack, exam, ex.n)
        const unitValue = slow ? value * 0.7 : value
        total += ex.points
        for (const uid of ex.units) perUnit.set(uid, [...(perUnit.get(uid) ?? []), unitValue])
      }
      score = total ? got / total : undefined
      const malus = fb.difficulty >= 3 ? 0.1 * (fb.difficulty - 2) : 0
      for (const [uid, values] of perUnit) {
        const u = units[uid] ?? emptyUnitState()
        const perf = clamp01(values.reduce((a, b) => a + b, 0) / values.length - malus)
        const next = reviewed(u, perf, now, false)
        // A failed exercise sends its units to review the next day.
        units[uid] = perf < 0.5 ? { ...next, interval: 1 } : next
      }
    }
  } else {
    const u = units[fb.target] ?? emptyUnitState()
    const perf = performance(fb.difficulty, fb.score)
    // An exam exercise tried before the lesson is only logged: the lesson stays in the plan.
    if (!(fb.exercise && !u.learned)) units[fb.target] = reviewed(u, perf, now, fb.kind === 'lesson' && !u.learned)
  }

  const entry: ActivityLog = {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kind: fb.kind,
    target: fb.target,
    at: now,
    difficulty: fb.difficulty,
    ...(fb.minutes ? { minutes: fb.minutes } : {}),
    ...(score !== undefined ? { score } : {}),
    ...(fb.exercises ? { exercises: fb.exercises } : {}),
    ...(fb.exerciseMinutes && Object.keys(fb.exerciseMinutes).length ? { exerciseMinutes: fb.exerciseMinutes } : {}),
    ...(fb.exercise ? { exercise: fb.exercise } : {}),
    ...(fb.note?.trim() ? { note: fb.note.trim() } : {})
  }
  const pendingExam =
    fb.kind === 'exam' && course.state.pendingExam?.examId === fb.target ? null : course.state.pendingExam
  return { ...course, state: { ...course.state, units, log: [...course.state.log, entry], pendingExam } }
}

// --- Measures ---------------------------------------------------------------------

export function examsDone(state: CourseState): Set<string> {
  return new Set(state.log.filter((l) => l.kind === 'exam').map((l) => l.target))
}

export function lastExamResult(state: CourseState, examId: string): ActivityLog | null {
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i]
    if (l.kind === 'exam' && l.target === examId) return l
  }
  return null
}

/** Readiness for the exam, 0..1: mastery of the units weighted by how much they count. */
export function readiness(pack: CoursePack, state: CourseState): number {
  let sum = 0
  let weights = 0
  for (const u of pack.units) {
    const s = unitState(state, u.id)
    sum += u.weight * (s.learned ? s.mastery : 0)
    weights += u.weight
  }
  return weights ? sum / weights : 0
}

export type UnitStatus = 'new' | 'weak' | 'due' | 'ok' | 'solid'

export function unitStatus(s: UnitState, today = startOfDay()): UnitStatus {
  if (!s.learned) return 'new'
  const due = dueDay(s)
  if (s.mastery < 0.45) return 'weak'
  if (due !== null && due <= today) return 'due'
  return s.mastery >= 0.8 ? 'solid' : 'ok'
}

export const UNIT_STATUS_LABEL: Record<UnitStatus, string> = {
  new: 'Not studied',
  weak: 'Weak',
  due: 'Review due',
  ok: 'Learning',
  solid: 'Solid'
}

// --- Plan ------------------------------------------------------------------------------

export type TaskKind = 'lesson' | 'review' | 'exam' | 'mistakes' | 'cards'

/** Days before the exam that make the exam week: reviews, mock exams and practice, few new topics. */
export const EXAM_WEEK = 7

export interface PlanTask {
  /** Stable key: kind and target. */
  key: string
  kind: TaskKind
  target: string
  title: string
  minutes: number
  reason: string
}

export interface PlanDay {
  day: number
  tasks: PlanTask[]
  minutes: number
  rest?: boolean
  /** Left to the other exams of the session. */
  elsewhere?: boolean
  final?: boolean
  /** In the last week before the exam. */
  examWeek?: boolean
}

export interface Plan {
  days: PlanDay[]
  /** Exam date at midnight (null = not set). */
  examDay: number | null
  /** Units that do not fit before the exam with the current daily time. */
  unscheduled: string[]
  /** Minutes already studied today in the course. */
  doneToday: number
  warnings: string[]
}

export function reviewMinutes(u: CourseUnit): number {
  return Math.round(Math.min(40, Math.max(15, u.minutes * 0.35)) / 5) * 5
}

export function examMinutes(pack: CoursePack, exam: PastExam): number {
  return exam.minutes ?? pack.examMinutes ?? 120
}

/** Days planned when no exam date is set. */
const DEFAULT_HORIZON = 21

/**
 * `budgetOf`: minutes this course gets on each day when several exams share
 * the study time (see session.ts). Without it the course uses its own settings.
 * `busy`: days of another exam, when no mock exam is proposed.
 */
export function buildPlan(
  course: CourseData,
  examDate: string | null | undefined,
  now = Date.now(),
  budgetOf?: (day: number) => number,
  busy?: (day: number) => boolean
): Plan {
  const { pack, state } = course
  const today = startOfDay(now)
  const warnings: string[] = []
  const examDay = parseDay(examDate)
  const settings = { ...DEFAULT_SETTINGS, ...state.settings }

  let lastDay: number
  if (examDay === null) {
    lastDay = addDays(today, DEFAULT_HORIZON - 1)
    warnings.push('Set the exam date: the plan then spreads the work up to that day.')
  } else if (examDay <= today) {
    lastDay = today
    if (examDay < today) warnings.push('The exam date has passed: set the next one to plan again.')
  } else {
    lastDay = addDays(examDay, -1)
  }

  // Study days (rest days skipped, unless no day would be left).
  const allDays: number[] = []
  for (let d = today; d <= lastDay; d = addDays(d, 1)) allDays.push(d)
  let studyDays = allDays.filter((d) => (budgetOf ? budgetOf(d) > 0 : !settings.restDays.includes(new Date(d).getDay())))
  if (!studyDays.length && !budgetOf) studyDays = allDays

  // Simulated copy of the units.
  const sim = new Map<string, UnitState>()
  for (const u of pack.units) sim.set(u.id, { ...unitState(state, u.id) })

  const doneToday = state.log
    .filter((l) => startOfDay(l.at) === today)
    .reduce((sum, l) => sum + (l.minutes ?? 0), 0)

  const examPool = pack.exams
    .filter((e) => !examsDone(state).has(e.id))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const pending = state.pendingExam?.examId
  const reviewedToday = new Set(
    state.log.filter((l) => startOfDay(l.at) === today && l.kind !== 'exam').map((l) => l.target)
  )

  const days: PlanDay[] = []
  const total = studyDays.length
  let lastExamIdx = -99

  studyDays.forEach((day, idx) => {
    const isToday = day === today
    const isFinal = examDay !== null && idx === total - 1 && total > 2
    const dayMinutes = budgetOf ? budgetOf(day) : settings.dailyMinutes
    let budget = dayMinutes - (isToday ? doneToday : 0)
    const tasks: PlanTask[] = []
    const used = new Set<string>()
    const remainingDays = total - idx
    const examWeek = examDay !== null && Math.round((examDay - day) / DAY) <= EXAM_WEEK

    const unlearned = pack.units.filter((u) => !sim.get(u.id)!.learned)
    const learnedShare = 1 - unlearned.length / Math.max(1, pack.units.length)
    // On track in the exam week: at most one new topic a day, so the time goes to consolidating.
    const onTrack = learnedShare >= 0.6

    const push = (task: PlanTask): void => {
      tasks.push(task)
      used.add(task.target)
      budget -= task.minutes
    }
    const doReview = (u: CourseUnit, reason: string): void => {
      push({ key: `review:${u.id}`, kind: 'review', target: u.id, title: u.title, minutes: reviewMinutes(u), reason })
      const s = sim.get(u.id)!
      sim.set(u.id, { ...s, lastAt: day, interval: Math.max(2, s.interval * 2), mastery: Math.min(1, s.mastery + 0.08) })
    }

    // The last day: only the weakest units, no new topics and no long exams.
    if (isFinal && !unlearned.length) {
      const weakest = pack.units
        .filter((u) => !(isToday && reviewedToday.has(u.id)))
        .sort((a, b) => sim.get(a.id)!.mastery * 3 - a.weight - (sim.get(b.id)!.mastery * 3 - b.weight))
      for (const u of weakest) {
        if (budget < 15) break
        doReview(u, 'Last day: go over the weakest topics, the formulas and the traps.')
      }
      days.push({ day, tasks, minutes: dayMinutes - budget - (isToday ? doneToday : 0), final: true, examWeek })
      return
    }

    // Exam week: every day starts from the mistakes and the flashcards, short and sure.
    if (examWeek) {
      const mistakes = isToday && !reviewedToday.has('mistakes') ? openMistakes(pack, state).length : 0
      if (mistakes > 0) {
        push({
          key: 'mistakes',
          kind: 'mistakes',
          target: 'mistakes',
          title: `${mistakes} ${mistakes === 1 ? 'question' : 'questions'} you got wrong`,
          minutes: Math.min(25, 5 + mistakes * 2),
          reason: 'Exam week: fix your mistakes first, they are the points most likely to be lost.'
        })
      }
      if ((pack.glossary ?? []).length && !(isToday && reviewedToday.has('cards'))) {
        push({
          key: 'cards',
          kind: 'cards',
          target: 'cards',
          title: 'Glossary flashcards',
          minutes: 10,
          reason: 'Exam week: ten minutes to keep the definitions fresh.'
        })
      }
    }

    // 1. A mock exam started and not recorded yet.
    if (isToday && pending) {
      const exam = pack.exams.find((e) => e.id === pending)
      if (exam) {
        push({ key: `exam:${exam.id}`, kind: 'exam', target: exam.id, title: exam.title, minutes: 0, reason: 'Started: record how it went.' })
      }
    }

    // A mock exam today? It is a long session, so the day keeps only the
    // most urgent review next to it.
    const lateEnough = learnedShare >= 0.7 || (examDay !== null && remainingDays <= Math.max(3, Math.round(total * 0.4)))
    // Spread over the days left, never two days in a row.
    const examGap = examWeek ? 2 : Math.max(2, Math.floor(remainingDays / (examPool.length + 1)))
    // With shared time the exam and its correction must fit in the day.
    const examCost = examPool.length ? examMinutes(pack, examPool[0]) + 30 : 0
    const examToday =
      examPool.length > 0 &&
      lateEnough &&
      !(isToday && pending) &&
      idx - lastExamIdx >= examGap &&
      (!budgetOf || budget + 10 >= examCost) &&
      !busy?.(day)

    // 2. Reviews that are due, weakest first.
    const due = pack.units
      .filter((u) => {
        const s = sim.get(u.id)!
        const d = dueDay(s)
        return d !== null && d <= day && !used.has(u.id) && !(isToday && reviewedToday.has(u.id))
      })
      .sort((a, b) => sim.get(a.id)!.mastery - sim.get(b.id)!.mastery)
    for (const u of due.slice(0, examToday ? 1 : 3)) {
      if (budget < 10 && tasks.length) break
      if (budgetOf && examToday && budget - reviewMinutes(u) < examCost) break
      const s = sim.get(u.id)!
      doReview(
        u,
        s.mastery < 0.45
          ? 'It went badly last time: go over it again before it slips away.'
          : `Spaced review (studied ${Math.max(1, Math.round((day - startOfDay(s.lastAt ?? day)) / DAY))} days ago).`
      )
    }

    // 3. A mock exam: once most units are learned, or in the last part before the exam.
    if (examToday) {
      const exam = examPool.shift()!
      const minutes = examMinutes(pack, exam)
      push({
        key: `exam:${exam.id}`,
        kind: 'exam',
        target: exam.id,
        title: exam.title,
        minutes: minutes + 30,
        reason: `Timed mock exam (${minutes} min) and 30 minutes to correct it with the solutions.`
      })
      lastExamIdx = idx
    }

    // 4. New units, in the order of the course, to keep the pace.
    // With an exam date, new topics should be over by about two thirds of the time.
    const learningDaysLeft = Math.max(1, examDay === null ? remainingDays : Math.round(total * 0.65) - idx)
    const pace = Math.max(1, Math.ceil(unlearned.length / learningDaysLeft))
    let added = 0
    // In the exam week the heaviest topics go first, and the rare ones are no longer worth starting.
    const toLearn = examWeek ? [...unlearned].sort((a, b) => b.weight - a.weight) : unlearned
    for (const u of toLearn) {
      if (used.has(u.id)) continue
      if (examWeek && (u.weight < 2 || (onTrack && added >= 1))) continue
      const fits = budget >= u.minutes * (budgetOf ? 0.85 : 0.6) || (added < pace && budget > 15 && tasks.every((t) => t.kind !== 'exam'))
      if (!fits || added >= pace + 1) break
      push({
        key: `lesson:${u.id}`,
        kind: 'lesson',
        target: u.id,
        title: u.title,
        minutes: u.minutes,
        reason: examWeek
          ? 'Exam week, but this topic comes up often: study the essentials and the key points.'
          : u.weight >= 3
            ? 'New topic, in every exam.'
            : 'New topic.'
      })
      sim.set(u.id, { learned: true, mastery: 0.6, lastAt: day, interval: 2, struggles: 0 })
      added++
    }

    // 5. Time left: strengthen the weakest units already studied.
    if (budget >= 20) {
      const weak = pack.units
        .filter((u) => {
          const s = sim.get(u.id)!
          return s.learned && s.mastery < 0.75 && !used.has(u.id) && !(isToday && reviewedToday.has(u.id))
        })
        .sort((a, b) => sim.get(a.id)!.mastery - b.weight * 0.05 - (sim.get(b.id)!.mastery - a.weight * 0.05))
      for (const u of weak) {
        if (budget < 20) break
        doReview(u, 'Extra practice on a weak topic.')
      }
    }

    days.push({ day, tasks, minutes: dayMinutes - budget - (isToday ? doneToday : 0), examWeek })
  })

  // Rest days appear in the calendar as such.
  const restDays = allDays
    .filter((d) => !studyDays.includes(d))
    .map((day) => ({ day, tasks: [], minutes: 0, ...(budgetOf ? { elsewhere: true } : { rest: true }) }))
  const ordered = [...days, ...restDays].sort((a, b) => a.day - b.day)

  const unscheduled = pack.units.filter((u) => !sim.get(u.id)!.learned).map((u) => u.id)
  if (unscheduled.length && examDay !== null) {
    warnings.push(
      `${unscheduled.length} ${unscheduled.length === 1 ? 'unit does' : 'units do'} not fit before the exam: raise the daily study time or skip the least important ones.`
    )
  }
  return { days: ordered, examDay, unscheduled, doneToday, warnings }
}

export function unitTitle(pack: CoursePack, id: string): string {
  return pack.units.find((u) => u.id === id)?.title ?? id
}

/** What an entry of the history was: "Review Bode diagrams", "Mock exam …", "Flashcards". */
export function logTitle(pack: CoursePack, l: ActivityLog): string {
  if (l.kind === 'practice') return l.target === 'cards' ? 'Flashcards' : 'Fixed mistakes'
  if (l.exercise) {
    const exam = pack.exams.find((e) => e.id === l.exercise!.exam)
    return `Exercise ${l.exercise.n} of ${exam?.title ?? l.exercise.exam} · ${unitTitle(pack, l.target)}`
  }
  if (l.kind === 'exam') return `Mock exam ${pack.exams.find((e) => e.id === l.target)?.title ?? l.target}`
  return `${l.kind === 'lesson' ? 'Study' : 'Review'} ${unitTitle(pack, l.target)}`
}

/** Last result of an exercise of a past exam: done in a mock exam or on its own. */
export function exerciseResult(state: CourseState, examId: string, n: string): { result: ExerciseResult; at: number } | null {
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i]
    if (l.exercise && l.exercise.exam === examId && l.exercise.n === n) return { result: l.exercise.result, at: l.at }
    if (l.kind === 'exam' && l.target === examId && l.exercises?.[n]) return { result: l.exercises[n], at: l.at }
  }
  return null
}

/** The exercises of the past exams that need a unit, newest exam first. */
export function exercisesOfUnit(pack: CoursePack, unitId: string): { exam: PastExam; ex: PastExam['exercises'][number] }[] {
  return pack.exams
    .flatMap((exam) => exam.exercises.filter((ex) => ex.units.includes(unitId)).map((ex) => ({ exam, ex })))
    .sort((a, b) => (b.exam.date ?? '').localeCompare(a.exam.date ?? ''))
}

/** Records a session of mistakes or flashcards in the history (it counts as study time). */
export function logPractice(state: CourseState, target: 'mistakes' | 'cards', minutes: number, score?: number, now = Date.now()): CourseState {
  const entry: ActivityLog = {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kind: 'practice',
    target,
    at: now,
    difficulty: 2,
    ...(minutes > 0 ? { minutes } : {}),
    ...(score !== undefined ? { score } : {})
  }
  return { ...state, log: [...state.log, entry] }
}

// --- Time per exercise in a mock exam -------------------------------------------------------

/** Milliseconds spent on an exercise so far, the running stretch included. */
export function exerciseSpent(p: PendingExam | null | undefined, n: string, now = Date.now()): number {
  if (!p) return 0
  return (p.spent?.[n] ?? 0) + (p.current?.n === n ? Math.max(0, now - p.current.since) : 0)
}

/** Moves the clock to another exercise (or stops it with null). */
export function switchExercise(p: PendingExam, n: string | null, now = Date.now()): PendingExam {
  const spent = { ...(p.spent ?? {}) }
  if (p.current) spent[p.current.n] = (spent[p.current.n] ?? 0) + Math.max(0, now - p.current.since)
  return { ...p, spent, current: n === null || n === p.current?.n ? null : { n, since: now } }
}

/** Minutes per exercise, for the feedback (only the exercises that were timed). */
export function exerciseMinutesOf(p: PendingExam | null | undefined, now = Date.now()): Record<string, number> | undefined {
  if (!p) return undefined
  const names = new Set([...Object.keys(p.spent ?? {}), ...(p.current ? [p.current.n] : [])])
  const out: Record<string, number> = {}
  for (const n of names) {
    const min = Math.round(exerciseSpent(p, n, now) / 6_000) / 10
    if (min > 0) out[n] = min
  }
  return Object.keys(out).length ? out : undefined
}

// --- Statistics per unit ------------------------------------------------------------------

export interface UnitStats {
  unit: CourseUnit
  mastery: number
  learned: boolean
  /** Average quiz score in lessons and reviews, 0..1. */
  quiz: number | null
  quizSessions: number
  /** Exercises of past exams on the unit: done, and their average result 0..1. */
  exercises: number
  exerciseScore: number | null
  /** Average time used against the time each exercise deserves (1 = on time). */
  pace: number | null
  /** Open mistakes and total wrong answers recorded. */
  openMistakes: number
  misses: number
  minutes: number
  /** Exam points at stake: how much the unit counts, times what is still missing. */
  risk: number
}

export function unitStats(pack: CoursePack, state: CourseState): UnitStats[] {
  const out = new Map<string, UnitStats>()
  const quizSum = new Map<string, number>()
  const exSum = new Map<string, number>()
  const paceSum = new Map<string, { sum: number; n: number }>()
  for (const u of pack.units) {
    const s = unitState(state, u.id)
    out.set(u.id, {
      unit: u,
      mastery: s.learned ? s.mastery : 0,
      learned: s.learned,
      quiz: null,
      quizSessions: 0,
      exercises: 0,
      exerciseScore: null,
      pace: null,
      openMistakes: 0,
      misses: 0,
      minutes: 0,
      risk: 0
    })
  }
  const addExercise = (uids: string[], result: ExerciseResult): void => {
    for (const uid of uids) {
      const st = out.get(uid)
      if (!st) continue
      st.exercises++
      exSum.set(uid, (exSum.get(uid) ?? 0) + RESULT_VALUE[result])
    }
  }
  for (const l of state.log) {
    if (l.exercise) {
      const exam = pack.exams.find((e) => e.id === l.exercise!.exam)
      const ex = exam?.exercises.find((e) => e.n === l.exercise!.n)
      addExercise(ex?.units ?? [l.target], l.exercise.result)
    } else if (l.kind === 'exam') {
      const exam = pack.exams.find((e) => e.id === l.target)
      for (const ex of exam?.exercises ?? []) {
        const res = l.exercises?.[ex.n]
        if (res && res !== 'skipped') addExercise(ex.units, res)
        const spent = l.exerciseMinutes?.[ex.n]
        const budget = exam ? exerciseBudget(pack, exam, ex.n) : 0
        if (spent !== undefined && budget > 0) {
          for (const uid of ex.units) {
            const p = paceSum.get(uid) ?? { sum: 0, n: 0 }
            paceSum.set(uid, { sum: p.sum + spent / budget, n: p.n + 1 })
          }
        }
      }
    }
    const st = out.get(l.target)
    if (st && l.kind !== 'exam' && l.kind !== 'practice') {
      st.minutes += l.minutes ?? 0
      if (l.score !== undefined && !l.exercise) {
        st.quizSessions++
        quizSum.set(l.target, (quizSum.get(l.target) ?? 0) + l.score)
      }
    }
  }
  for (const m of Object.values(state.mistakes ?? {})) {
    const st = out.get(m.unit)
    if (st) {
      st.openMistakes++
      st.misses += m.misses
    }
  }
  for (const st of out.values()) {
    const id = st.unit.id
    if (st.quizSessions) st.quiz = quizSum.get(id)! / st.quizSessions
    if (st.exercises) st.exerciseScore = exSum.get(id)! / st.exercises
    const p = paceSum.get(id)
    if (p?.n) st.pace = p.sum / p.n
    st.risk = st.unit.weight * (1 - st.mastery) + st.openMistakes * 0.15
  }
  return [...out.values()]
}
