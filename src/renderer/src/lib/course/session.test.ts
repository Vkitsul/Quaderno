/** Self-check of the session plan and of the lesson splitter: `npm test`. */
import assert from 'node:assert/strict'
import type { CourseData, CoursePack } from '@shared/course'
import { splitLesson } from './lesson'
import { estimateGrade, gradeBefore, pointsMap, recordGrade } from './grade'
import { applyFeedback, dayKey, initialState, openDrills, parseDay, singleExercises, startOfDay, unitState } from './planner'
import { buildSession, type SessionCourse, fitTasks } from './session'

const NOW = new Date(2026, 11, 17, 9).getTime()

function course(id: string, examDate: string, units = 12): SessionCourse {
  const pack: CoursePack = {
    format: 'quaderno-course',
    version: 1,
    id,
    title: id,
    examMinutes: 120,
    materials: [],
    units: Array.from({ length: units }, (_, i) => ({
      id: `u${i}`,
      title: `${id} ${i}`,
      weight: 2,
      minutes: 60,
      summary: '',
      lesson: '',
      keyPoints: [],
      refs: [],
      quiz: []
    })),
    exams: Array.from({ length: 8 }, (_, i) => ({ id: `e${i}`, title: `e${i}`, material: 'x', exercises: [] }))
  }
  const data: CourseData = { pack, state: initialState(pack), importedAt: 0 }
  data.state.settings.session = { minutes: 360, restDays: [0], at: 1 }
  return { id, examDate, data }
}

const courses = [course('a', '2027-01-11'), course('b', '2027-01-12'), course('c', '2027-01-21'), course('d', '2027-01-25')]
const s = buildSession(courses, NOW)
const day = (key: string) => s.days.find((d) => dayKey(d.day) === key)!

assert.equal(dayKey(s.days[0].day), '2026-12-17')
assert.equal(dayKey(s.days.at(-1)!.day), '2027-01-25')
for (const d of s.days) {
  // A lesson may run a little over the part of its course, never a whole block.
  assert.ok(d.minutes <= 360 + 45, `${dayKey(d.day)}: ${d.minutes} min`)
  assert.ok(d.parts.length <= 2, `${dayKey(d.day)}: ${d.parts.length} subjects`)
  for (const p of d.parts) {
    assert.ok(d.day < parseDay(courses.find((c) => c.id === p.id)!.examDate)!, 'nothing after the exam of a course')
    if (d.exams.length) assert.ok(p.tasks.every((t) => t.kind !== 'exam'), 'no mock exam on the day of an exam')
  }
}
assert.deepEqual(day('2027-01-10').parts.map((p) => p.id), ['a'], 'the day before an exam is for that exam, even a rest day')
assert.deepEqual(day('2027-01-11').parts.map((p) => p.id), ['b'])
assert.ok(day('2026-12-20').rest && !day('2026-12-20').parts.length, 'Sunday is a rest day')
for (const p of s.plans.values()) assert.deepEqual(p.unscheduled, [], 'every unit fits')

// Doing something today does not give today to other subjects.
const first = s.days[0].parts[0].id
const after = courses.map((c) =>
  c.id === first ? { ...c, data: applyFeedback(c.data, { kind: 'lesson', target: 'u0', difficulty: 2, minutes: 60 }, NOW) } : c
)
assert.deepEqual(buildSession(after, NOW).days[0].parts.map((p) => p.id), s.days[0].parts.map((p) => p.id))

// A single course follows its own settings.
const solo = buildSession([course('a', '2027-01-11')], NOW)
assert.equal(solo.shared, false)
assert.ok(solo.days.find((d) => dayKey(d.day) === '2026-12-20')!.minutes > 0, 'the shared rest days do not apply')

// A day off is free, and its work goes elsewhere.
const free = courses.map((c) => ({ ...c, data: { ...c.data, state: { ...c.data.state, settings: { ...c.data.state.settings, session: { minutes: 360, restDays: [], daysOff: ['2026-12-25'], at: 2 } } } } }))
const withFree = buildSession(free, NOW)
assert.ok(withFree.days.find((d) => dayKey(d.day) === '2026-12-25')!.rest, 'a day off is a rest day')
assert.ok(withFree.days.find((d) => dayKey(d.day) === '2026-12-27')!.parts.length, 'the other days are not')

// Reading a unit again is not a review: only answers move its mastery.
const read = applyFeedback(courses[0].data, { kind: 'lesson', target: 'u0', difficulty: 3, score: 0.5 }, NOW)
const later = NOW + 86_400_000
const before = unitState(read.state, 'u0').mastery
assert.equal(unitState(applyFeedback(read, { kind: 'review', target: 'u0', difficulty: 1 }, later).state, 'u0').mastery, before)
assert.ok(unitState(applyFeedback(read, { kind: 'review', target: 'u0', difficulty: 1, score: 1, answered: 5 }, later).state, 'u0').mastery > before)

// A guided exercise follows its lesson; done well it leaves the plan, done badly it comes back.
const drilled = course('e', '2027-01-20')
drilled.data.pack.units.forEach((u) => (u.drills = [{ id: 'd1', title: 'x', prompt: '', steps: [{ ask: '', answer: '' }] }]))
const firstDay = buildSession([drilled], NOW).days[0].parts[0].tasks.map((t) => `${t.kind}:${t.target}`)
assert.deepEqual(firstDay.slice(0, 2), ['lesson:u0', 'drill:u0/d1'])
const tried = (score: number) => applyFeedback(drilled.data, { kind: 'quiz', target: 'u0', difficulty: 2, score, drill: 'd1' }, NOW)
assert.equal(openDrills(drilled.data.pack, tried(1).state).length, 11)
assert.equal(openDrills(drilled.data.pack, tried(0).state).length, 12)

// The estimated grade starts from zero and grows with what is known.
const graded = course('g', '2027-01-20', 2)
graded.data.pack.exams = [{ id: 'e', title: 'e', material: 'x', exercises: [{ n: '1', title: '', points: 10, units: ['u0'] }, { n: '2', title: '', points: 20, units: ['u1'] }] }]
assert.equal(estimateGrade(graded.data).grade, 0)
assert.equal(estimateGrade(graded.data).gains[0].unit.id, 'u1', 'the unit with more points comes first')
const studied = applyFeedback(graded.data, { kind: 'lesson', target: 'u0', difficulty: 1, score: 1 }, NOW)
assert.ok(estimateGrade(studied).grade > 0 && estimateGrade(studied).grade <= 10)

// An exercise solved when its number was still a number stays solved.
const numbered = course('n', '2027-01-20', 2)
numbered.data.pack.exams = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019'].map((y) => ({ id: `e${y}`, title: y, date: `${y}-01-01`, material: 'x', exercises: [{ n: '1', title: '', points: 10, units: ['u0'] }] }))
const open = singleExercises(numbered.data.pack, numbered.data.state)
assert.ok(open.length > 0)
const solvedOne = applyFeedback(numbered.data, { kind: 'quiz', target: 'u0', difficulty: 2, score: 1, exercise: { exam: open[0].exam.id, n: 1 as unknown as string, result: 'solved' } }, NOW)
assert.equal(singleExercises(numbered.data.pack, solvedOne.state).length, open.length - 1)

// The points of the units add up to the whole exam, and only what is known is secured.
const pm = pointsMap(studied)
assert.ok(Math.abs(pm.reduce((n, c) => n + c.points, 0) - 30) < 1e-9)
assert.ok(pm[0].known > 0 && pm[1].known === 0)

// The grade is written down once a day, with the starting point the first time.
const noted = recordGrade(studied, graded.data, NOW)
assert.equal(Object.keys(noted.state.grades!).length, 2)
assert.equal(gradeBefore(noted.state, startOfDay(NOW)), 0)

// With little time, only what fits, in the order of the plan.
const ft = (minutes: number, key: string) => ({ id: 'a', task: { key, kind: 'review' as const, target: key, title: key, minutes, reason: '' } })
assert.deepEqual(fitTasks([ft(50, 'a'), ft(20, 'b'), ft(15, 'c'), ft(10, 'd')], 30).map((x) => x.task.key), ['b', 'd'])

const parts = splitLesson('### One\ntext\n\n```\n### not a heading\n```\n\n### Two\nmore\n\n<details class="exam-sheet">\n<summary>S</summary>\n\n### Sheet\n\n</details>')
assert.deepEqual(parts.sections.map((x) => x.title), ['One', 'Two'])
assert.equal(parts.sheet, '### Sheet')
assert.deepEqual(splitLesson('plain'), { sections: [{ title: '', text: 'plain' }], sheet: null })

console.log('ok')
