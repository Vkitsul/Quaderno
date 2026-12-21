import { useState } from 'react'
import type { CourseData, CourseUnit } from '@shared/course'
import { FULL, PASS, pointsMap } from '@/lib/course/grade'
import type { Session } from '@/lib/course/session'
import { formatMinutes } from '@/lib/study'

/** Measures drawn like the scales of an instrument: a grade, the load of the days, the points of an exam. */

/** 0 to 30 with a tick every point, a longer one every six and the pass mark at 18. */
export function GradeScale({ grade, since }: { grade: number; since?: number | null }) {
  const at = (v: number): string => `${(Math.min(FULL, Math.max(0, v)) / FULL) * 100}%`
  const text = `About ${Math.round(grade)} out of ${FULL}, pass mark ${PASS}`
  return (
    <span className="scale" role="img" aria-label={text} title={text}>
      <span className="scale-track">
        <span className="scale-fill" style={{ width: at(grade) }} />
        {since != null && since < grade && <span className="scale-gain" style={{ left: at(since), width: at(grade - since) }} />}
        <i className="scale-pass" style={{ left: at(PASS) }} />
      </span>
      <span className="scale-ticks" />
      <span className="scale-nums" aria-hidden>
        {[0, 6, 12, 18, 24, 30].map((n) => (
          <span key={n} className={n === PASS ? 'is-pass' : ''} style={{ left: at(n) }}>
            {n}
          </span>
        ))}
      </span>
    </span>
  )
}

/** Study time of one course on each day of the session. Every course uses the same days, so the rows line up. */
export function LoadBars({ session, id }: { session: Session; id: string }) {
  const top = Math.max(60, ...session.days.flatMap((d) => d.parts.map((p) => p.minutes)))
  const exam = session.days.findIndex((d) => d.exams.includes(id))
  return (
    <span className="load" aria-hidden>
      {session.days.map((d, i) => {
        const minutes = d.parts.find((p) => p.id === id)?.minutes ?? 0
        const date = new Date(d.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
        return (
          <span
            key={d.day}
            className={`load-day ${i === exam ? 'is-exam' : ''} ${exam >= 0 && i > exam ? 'is-over' : ''}`}
            title={i === exam ? `${date}: exam` : `${date}: ${formatMinutes(minutes) || 'nothing'}`}
          >
            {i !== exam && minutes > 0 && <span style={{ height: `${Math.max(8, (minutes / top) * 100)}%` }} />}
          </span>
        )
      })}
    </span>
  )
}

/** Dates above the bars: today and every Monday. */
export function LoadAxis({ session }: { session: Session }) {
  return (
    <span className="load-axis" aria-hidden>
      {session.days.map((d, i) => {
        const date = new Date(d.day)
        // Too close to today, or to the end, a Monday would not fit.
        const shown = i === 0 || (date.getDay() === 1 && i > 3 && i < session.days.length - 3)
        return (
          <span key={d.day}>
            {shown && <b>{i === 0 ? 'Today' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</b>}
          </span>
        )
      })}
    </span>
  )
}

/**
 * The points of the recent exams, unit by unit: a column is as wide as the
 * points it is worth and as full as the unit is known. What is empty and wide
 * is where the grade is.
 */
export function PointsMap({ data, onOpen }: { data: CourseData; onOpen(unit: CourseUnit): void }) {
  const [over, setOver] = useState<string | null>(null)
  const cols = pointsMap(data).filter((c) => c.points > 0)
  if (cols.length < 2) return null
  return (
    <>
      <p className="points-note">
        {over ?? 'Each column is a unit, as wide as its points in the recent exams and filled by what you know. Wide and empty comes first.'}
      </p>
      <div className="points-map" onMouseLeave={() => setOver(null)}>
        {cols.map(({ unit, points, known }) => {
          const label = `${unit.title}: about ${points.toFixed(1)} points out of ${FULL}, ${Math.round(known * 100)}% secured`
          return (
            <button
              key={unit.id}
              style={{ flexGrow: points }}
              aria-label={label}
              onMouseEnter={() => setOver(label)}
              onFocus={() => setOver(label)}
              onBlur={() => setOver(null)}
              onClick={() => onOpen(unit)}
            >
              <span className="points-col">
                <span style={{ height: `${known * 100}%` }} />
              </span>
              <span className="points-num">{points >= 1 ? points.toFixed(points < 10 ? 1 : 0) : ''}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}
