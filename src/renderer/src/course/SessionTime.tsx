import { Minus, Plus } from 'lucide-react'
import type { Session } from '@/lib/course/session'
import { formatMinutes } from '@/lib/study'
import { saveSessionSettings } from './useSession'

/** Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function RestDays({ value, onChange }: { value: number[]; onChange(days: number[]): void }) {
  return (
    <span className="weekday-picks">
      {WEEK.map((d) => {
        const on = value.includes(d)
        return (
          <button
            key={d}
            className={`weekday ${on ? 'on' : ''}`}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
          >
            {WEEKDAYS[d]}
          </button>
        )
      })}
    </span>
  )
}

const STEP = 30
const MIN = 60
const MAX = 720

/** Study time of the session, shared by all its exams. */
export function SessionTime({ session }: { session: Session }) {
  const { minutes, restDays } = session.settings
  const set = (m: number): void => saveSessionSettings(session, { minutes: Math.min(MAX, Math.max(MIN, m)) })
  return (
    <div className="session-time">
      <span className="session-time-label">Study time</span>
      <button className="icon-btn small" title="Less time" aria-label="Less study time" disabled={minutes <= MIN} onClick={() => set(minutes - STEP)}>
        <Minus size={14} />
      </button>
      <strong>{formatMinutes(minutes)} a day</strong>
      <button className="icon-btn small" title="More time" aria-label="More study time" disabled={minutes >= MAX} onClick={() => set(minutes + STEP)}>
        <Plus size={14} />
      </button>
      <span className="session-time-label">Rest</span>
      <RestDays value={restDays} onChange={(days) => saveSessionSettings(session, { restDays: days })} />
    </div>
  )
}
