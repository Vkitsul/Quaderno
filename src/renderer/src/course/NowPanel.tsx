import { useMemo, useState } from 'react'
import { CheckCircle2, Coffee, Play } from 'lucide-react'
import { openMistakes, startOfDay } from '@/lib/course/planner'
import { fitTasks, type Session, type SessionTask } from '@/lib/course/session'
import { SUBJECT_COLORS, formatMinutes } from '@/lib/study'
import { pageTitle, useWorkspace } from '@/store/workspace'
import { TASK_LABEL } from './TaskRow'
import type { SubjectCourse } from './useSession'

/** "What do I do now?": the next activity of today that fits the time at hand, and how far the day is. */

const TIMES = [15, 30, 60, 120]

export function NowPanel({ courses, session, today }: { courses: SubjectCourse[]; session: Session; today: number }) {
  const [time, setTime] = useState<number | null>(null)
  const plan = session.days[0]
  const byId = useMemo(() => new Map(courses.map((c) => [c.page.id, c])), [courses])
  const picks = useMemo(() => {
    const all: SessionTask[] = plan?.parts.flatMap((p) => p.tasks.map((task) => ({ id: p.id, task }))) ?? []
    if (time === null) return all
    const fit = fitTasks(all, time)
    if (fit.length) return fit
    // Nothing planned is this short: a few old mistakes always fit.
    const most = courses
      .filter((c) => session.plans.has(c.page.id))
      .map((c) => ({ c, n: openMistakes(c.data.pack, c.data.state).length }))
      .sort((a, b) => b.n - a.n)[0]
    if (!most?.n) return []
    return [
      {
        id: most.c.page.id,
        task: { key: 'short', kind: 'mistakes' as const, target: 'mistakes', title: 'A few questions you got wrong', minutes: time, reason: 'Stop when the time is up: every answer counts.' }
      }
    ]
  }, [plan, time, courses, session])

  const done = courses.reduce((sum, c) => sum + c.data.state.log.filter((l) => startOfDay(l.at) === today).reduce((s, l) => s + (l.minutes ?? 0), 0), 0)
  const total = done + (plan?.minutes ?? 0)
  const [first, ...rest] = picks
  const course = first && byId.get(first.id)
  const color = (c?: SubjectCourse): React.CSSProperties => ({ ['--subject' as string]: c?.subject.color ?? SUBJECT_COLORS[0] })

  return (
    <section className="now" style={color(course)}>
      <div className="now-main">
        {first && course ? (
          <>
            <p className="now-what">
              <b>{pageTitle(course.subject)}</b> {TASK_LABEL[first.task.kind]}
              {first.task.minutes > 0 && `, ${formatMinutes(first.task.minutes)}`}
            </p>
            <h2>{first.task.title}</h2>
            <p className="now-why">{first.task.reason}</p>
            <button
              className="btn primary now-start"
              onClick={() => useWorkspace.getState().openPage(first.id, { courseTask: { kind: first.task.kind, target: first.task.target } })}
            >
              <Play size={15} /> Start
            </button>
          </>
        ) : (
          <>
            <h2>
              {plan?.rest ? <Coffee size={20} /> : <CheckCircle2 size={20} />}{' '}
              {plan?.rest ? 'Rest day' : plan?.minutes ? 'Nothing fits in this time' : 'Today is done'}
            </h2>
            <p className="now-why">{plan?.minutes ? 'Choose a longer time to see what comes next.' : 'The plan continues tomorrow.'}</p>
          </>
        )}
      </div>
      <div className="now-side">
        <div className="now-time" role="group" aria-label="Time you have">
          <span>I have</span>
          {TIMES.map((t) => (
            <button key={t} className={`weekday ${time === t ? 'on' : ''}`} aria-pressed={time === t} onClick={() => setTime(time === t ? null : t)}>
              {formatMinutes(t)}
            </button>
          ))}
          <button className={`weekday ${time === null ? 'on' : ''}`} aria-pressed={time === null} onClick={() => setTime(null)}>
            All day
          </button>
        </div>
        {rest.length > 0 && (
          <ol className="now-next">
            {rest.slice(0, 3).map(({ id, task }) => (
              <li key={`${id}${task.key}`} style={color(byId.get(id))}>
                <i />
                <span>{task.title}</span>
                <em>{formatMinutes(task.minutes)}</em>
              </li>
            ))}
          </ol>
        )}
        {total > 0 && (
          <div className="now-day">
            <span className="mastery-bar">
              <span style={{ width: `${(done / total) * 100}%` }} />
            </span>
            <span>
              {formatMinutes(done) || '0 min'} of {formatMinutes(total)} today
            </span>
          </div>
        )}
      </div>
    </section>
  )
}
