/** Self-check of the session plan and of the lesson splitter: `npm test`. */
import assert from 'node:assert/strict'
import type { CourseData, CoursePack } from '@shared/course'
import { splitLesson } from './lesson'
import { applyFeedback, dayKey, initialState, parseDay } from './planner'
import { buildSession, type SessionCourse } from './session'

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

const parts = splitLesson('### One\ntext\n\n```\n### not a heading\n```\n\n### Two\nmore\n\n<details class="exam-sheet">\n<summary>S</summary>\n\n### Sheet\n\n</details>')
assert.deepEqual(parts.sections.map((x) => x.title), ['One', 'Two'])
assert.equal(parts.sheet, '### Sheet')
assert.deepEqual(splitLesson('plain'), { sections: [{ title: '', text: 'plain' }], sheet: null })

console.log('ok')
