import { useMemo, useState } from 'react'
import { CheckCircle2, ChevronUp, Coffee, GraduationCap } from 'lucide-react'
import { openFromClick } from '@/lib/pageLinks'
import { DIFFICULTY_LABEL, addDays, dayKey, logTitle, startOfDay, type PlanTask } from '@/lib/course/planner'
import type { Session, SessionDay } from '@/lib/course/session'
import { SUBJECT_COLORS, formatMinutes } from '@/lib/study'
import { useWorkspace, pageTitle } from '@/store/workspace'
import { TaskRow } from './TaskRow'
import { WEEK, WEEKDAYS } from './SessionTime'
import { saveSessionSettings } from './useSession'
import type { SubjectCourse } from './useSession'

/**
 * The calendar of the whole session: what each day holds for every guided
 * course, the exams, and what was done in the past. Next to it, the chosen
 * day in detail, with today's activities ready to start.
 */

const mondayOf = (t: number): number => addDays(t, -((new Date(t).getDay() + 6) % 7))
const colorOf = (c: SubjectCourse): React.CSSProperties => ({ ['--subject' as string]: c.subject.color ?? SUBJECT_COLORS[0] })

/** Guided or from an exam, an exercise is an exercise: the day in detail says which. */
const KIND_WORD: Record<Exclude<PlanTask['kind'], 'drill'>, [string, string]> = {
  exam: ['mock exam', 'mock exams'],
  lesson: ['lesson', 'lessons'],
  exercise: ['exercise', 'exercises'],
  review: ['review', 'reviews'],
  mistakes: ['mistakes', 'mistakes'],
  cards: ['flashcards', 'flashcards']
}

/** "2 lessons, 1 review": each piece stays on one line. */
function summary(tasks: PlanTask[]): string {
  return (Object.keys(KIND_WORD) as (keyof typeof KIND_WORD)[])
    .flatMap((kind) => {
      const n = tasks.filter((t) => t.kind === kind || (kind === 'exercise' && t.kind === 'drill')).length
      if (!n) return []
      return [kind === 'mistakes' || kind === 'cards' ? KIND_WORD[kind][0] : `${n} ${KIND_WORD[kind][n === 1 ? 0 : 1]}`]
    })
    .map((s) => s.replace(/ /g, '\u00a0'))
    .join(', ')
}

export function StudyCalendar({ courses, session, today }: { courses: SubjectCourse[]; session: Session; today: number }) {
  const [picked, setPicked] = useState<number | null>(null)
  const [earlier, setEarlier] = useState(0)
  const selected = picked ?? today

  const byId = useMemo(() => new Map(courses.map((c) => [c.page.id, c])), [courses])
  const planned = useMemo(() => new Map(session.days.map((d) => [d.day, d])), [session])
  /** Minutes studied on each past day, by course. */
  const done = useMemo(() => {
    const out = new Map<number, Map<string, number>>()
    for (const c of courses) {
      for (const l of c.data.state.log) {
        const day = startOfDay(l.at)
        const row = out.get(day) ?? new Map<string, number>()
        row.set(c.page.id, (row.get(c.page.id) ?? 0) + (l.minutes ?? 0))
        out.set(day, row)
      }
    }
    return out
  }, [courses])

  const first = addDays(mondayOf(today), -7 * earlier)
  const lastDay = session.days.at(-1)?.day ?? today
  const days: number[] = []
  for (let d = first; d <= lastDay || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d)

  return (
    <div className="study-cal">
      <div className="cal-main">
        <div className="cal-head">
          {WEEK.map((d) => (
            <span key={d}>{WEEKDAYS[d]}</span>
          ))}
          <button className="cal-earlier" onClick={() => setEarlier((n) => n + 1)} title="Show the week before">
            <ChevronUp size={14} /> Earlier
          </button>
        </div>
        <div className="cal-grid">
          {days.map((day, i) => {
            const d = new Date(day)
            const plan = planned.get(day)
            const past = done.get(day)
            const exams = (plan?.exams ?? []).flatMap((id) => byId.get(id) ?? [])
            const newMonth = i === 0 || d.getDate() === 1
            return (
              <button
                key={day}
                className={[
                  'cal-day',
                  day === today ? 'is-today' : '',
                  day < today ? 'is-past' : '',
                  day === selected ? 'is-selected' : '',
                  exams.length ? 'is-exam' : ''
                ].join(' ')}
                aria-pressed={day === selected}
                style={exams[0] ? colorOf(exams[0]) : undefined}
                onClick={() => setPicked(day)}
              >
                <span className="cal-num">
                  <b>{d.getDate()}</b>
                  {newMonth && d.toLocaleDateString('en-GB', { month: 'short' })}
                  {plan && plan.minutes > 0 && <span className="cal-total">{formatMinutes(plan.minutes)}</span>}
                </span>
                {exams.map((c) => (
                  <span key={c.page.id} className="cal-exam" style={colorOf(c)}>
                    <GraduationCap size={13} /> <span>{pageTitle(c.subject)} exam</span>
                  </span>
                ))}
                {plan?.parts.map((p) => {
                  const c = byId.get(p.id)
                  return (
                    c && (
                      <span key={p.id} className="cal-part" style={colorOf(c)}>
                        <span className="cal-subject">{pageTitle(c.subject)}</span>
                        <span className="cal-what">{summary(p.tasks)}</span>
                      </span>
                    )
                  )
                })}
                {day < today &&
                  [...(past ?? [])].map(([id, minutes]) => {
                    const c = byId.get(id)
                    return (
                      c && (
                        <span key={id} className="cal-part is-done" style={colorOf(c)}>
                          <span className="cal-subject">{pageTitle(c.subject)}</span>
                          <span className="cal-what">{formatMinutes(minutes) || 'done'}</span>
                        </span>
                      )
                    )
                  })}
                {plan?.rest && <span className="cal-rest">Rest</span>}
              </button>
            )
          })}
        </div>
      </div>
      <DayPanel day={selected} today={today} plan={planned.get(selected)} courses={courses} byId={byId} session={session} onToday={() => setPicked(null)} />
    </div>
  )
}

function DayPanel({
  day,
  today,
  plan,
  courses,
  byId,
  session,
  onToday
}: {
  day: number
  today: number
  plan: SessionDay | undefined
  courses: SubjectCourse[]
  byId: Map<string, SubjectCourse>
  session: Session
  onToday(): void
}) {
  const isToday = day === today
  const end = addDays(day, 1)
  const done = courses.flatMap((c) =>
    c.data.state.log.filter((l) => l.at >= day && l.at < end).map((l) => ({ l, c }))
  )
  const exams = (plan?.exams ?? []).flatMap((id) => byId.get(id) ?? [])
  const key = dayKey(day)
  const off = session.settings.daysOff ?? []
  const isOff = off.includes(key)
  // The day before an exam is always a study day.
  const eve = session.days.some((d) => d.day === end && d.exams.length > 0)
  return (
    <aside className="cal-panel">
      <header>
        <h2>{isToday ? 'Today' : new Date(day).toLocaleDateString('en-GB', { weekday: 'long' })}</h2>
        <span className="muted small">
          {new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}
          {plan && plan.minutes > 0 && ` · about ${formatMinutes(plan.minutes)}`}
        </span>
        {!isToday && (
          <button className="btn small" onClick={onToday}>
            Back to today
          </button>
        )}
        {session.shared && plan && day >= today && !exams.length && !eve && (
          <button
            className="btn small"
            title={isOff ? 'Plan this day again' : 'The work of this day moves to the others'}
            onClick={() => saveSessionSettings(session, { daysOff: isOff ? off.filter((d) => d !== key) : [...off.filter((d) => d >= dayKey(today)), key].sort() })}
          >
            <Coffee size={13} /> {isOff ? 'Study on this day' : 'Take this day off'}
          </button>
        )}
      </header>

      {exams.map((c) => (
        <p key={c.page.id} className="cal-panel-exam" style={colorOf(c)}>
          <GraduationCap size={16} /> {pageTitle(c.subject)} exam. Good luck!
        </p>
      ))}

      {plan?.parts.map((p, i) => {
        const c = byId.get(p.id)
        if (!c) return null
        return (
          <section key={p.id} style={colorOf(c)}>
            <button className="cal-panel-subject" onClick={(e) => openFromClick(e, c.page.id)} title="Open the guided course">
              {pageTitle(c.subject)}
              <span className="muted small">{formatMinutes(p.minutes)}</span>
            </button>
            {p.tasks.map((t, j) => (
              <TaskRow
                key={t.key}
                task={t}
                quiet={i + j > 0}
                onStart={
                  isToday
                    ? () => useWorkspace.getState().openPage(c.page.id, { courseTask: { kind: t.kind, target: t.target } })
                    : undefined
                }
              />
            ))}
          </section>
        )
      })}

      {!plan?.parts.length && !done.length && !exams.length && (
        <p className="course-note">
          {plan?.rest ? <Coffee size={15} /> : <CheckCircle2 size={15} />}
          {plan?.rest ? 'Rest day.' : day < today ? 'Nothing recorded in the guided courses.' : 'Nothing planned.'}
        </p>
      )}

      {done.length > 0 && (
        <section>
          <h3>Done</h3>
          {done.map(({ l, c }) => (
            <div key={l.id} className="log-row">
              <CheckCircle2 size={15} className="log-ok" />
              <span className="log-title">
                {logTitle(c.data.pack, l)} <span className="muted small">{pageTitle(c.subject)}</span>
              </span>
              <span className="muted small">
                {DIFFICULTY_LABEL[l.difficulty]}
                {l.score !== undefined ? ` · ${Math.round(l.score * 100)}%` : ''}
              </span>
            </div>
          ))}
        </section>
      )}
    </aside>
  )
}
