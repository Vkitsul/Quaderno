import { useMemo, useState } from 'react'
import { Play, TriangleAlert } from 'lucide-react'
import type { CourseData } from '@shared/course'
import { formatMinutes } from '@/lib/study'
import { unitStats, type UnitStats } from '@/lib/course/planner'

/**
 * Where the points are lost: for every unit what the quizzes, the exam
 * exercises, the time and the mistakes say, sorted by the points at stake.
 */

type Sort = 'risk' | 'order'

function pct(x: number | null): string {
  return x === null ? '–' : `${Math.round(x * 100)}%`
}

function tone(x: number | null): string {
  if (x === null) return ''
  return x >= 0.75 ? 'is-good' : x >= 0.5 ? 'is-mid' : 'is-bad'
}

export function StatsView({ data, onOpen }: { data: CourseData; onOpen(unitId: string): void }) {
  const [sort, setSort] = useState<Sort>('risk')
  const stats = useMemo(() => unitStats(data.pack, data.state), [data])
  // Studied units first (they have numbers to read), then the ones still to start, heaviest first.
  const rows = sort === 'risk' ? [...stats].sort((a, b) => Number(b.learned) - Number(a.learned) || b.risk - a.risk) : stats
  const top = [...stats].filter((s) => s.learned).sort((a, b) => b.risk - a.risk).slice(0, 3)
  const slow = stats.filter((s) => s.pace !== null && s.pace > 1.25).sort((a, b) => b.pace! - a.pace!)
  const total = stats.reduce((s, x) => s + x.minutes, 0)

  return (
    <div className="course-view">
      {top.length > 0 && (
        <section className="course-section">
          <h3>Where you lose the most points</h3>
          <div className="stats-top">
            {top.map((s) => (
              <button key={s.unit.id} className="stats-top-card" onClick={() => onOpen(s.unit.id)} title="Review this unit">
                <span className="stats-top-title">{s.unit.title}</span>
                <span className="muted small">{why(s)}</span>
                <span className="stats-top-go">
                  <Play size={12} /> Review
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      {slow.length > 0 && (
        <p className="course-note stats-slow">
          <TriangleAlert size={15} /> Too slow at the exam on: {slow.map((s) => `${s.unit.title} (×${s.pace!.toFixed(1)})`).join(', ')}.
          Practise those exercises against the clock.
        </p>
      )}

      <section className="course-section">
        <h3>
          All units
          <span className="stats-sort">
            <button className={sort === 'risk' ? 'on' : ''} onClick={() => setSort('risk')}>
              By points at stake
            </button>
            <button className={sort === 'order' ? 'on' : ''} onClick={() => setSort('order')}>
              In course order
            </button>
          </span>
        </h3>
        <div className="stats-table" role="table">
          <div className="stats-row is-head" role="row">
            <span>Unit</span>
            <span title="Estimated mastery">Mastery</span>
            <span title="Average quiz score in lessons and reviews">Quizzes</span>
            <span title="Exam exercises on the unit: average result (how many done)">Exam ex.</span>
            <span title="Time used in exam exercises against the time they deserve">Pace</span>
            <span title="Open mistakes (wrong answers in total)">Mistakes</span>
            <span title="Time studied on the unit">Time</span>
          </div>
          {rows.map((s) => (
            <button key={s.unit.id} className="stats-row" role="row" onClick={() => onOpen(s.unit.id)} title="Open the unit">
              <span className="stats-unit">
                {s.unit.title}
                <span className="stats-weight" title="How often it comes up at the exam">
                  {'●'.repeat(s.unit.weight)}
                </span>
              </span>
              <span>
                {s.learned ? (
                  <span className="stats-bar">
                    <span className={tone(s.mastery)} style={{ width: `${Math.round(s.mastery * 100)}%` }} />
                  </span>
                ) : (
                  <span className="muted small">not studied</span>
                )}
              </span>
              <span className={tone(s.quiz)}>{pct(s.quiz)}</span>
              <span className={tone(s.exerciseScore)}>
                {pct(s.exerciseScore)}
                {s.exercises > 0 && <span className="muted small"> ({s.exercises})</span>}
              </span>
              <span className={s.pace === null ? '' : s.pace > 1.25 ? 'is-bad' : s.pace > 1 ? 'is-mid' : 'is-good'}>
                {s.pace === null ? '–' : `×${s.pace.toFixed(1)}`}
              </span>
              <span className={s.openMistakes ? 'is-bad' : ''}>
                {s.openMistakes || s.misses ? `${s.openMistakes} (${s.misses})` : '–'}
              </span>
              <span className="muted">{s.minutes ? formatMinutes(s.minutes) : '–'}</span>
            </button>
          ))}
        </div>
        <p className="muted small">
          {total ? `${formatMinutes(total)} studied on the units. ` : ''}Pace ×1.0 means on time at the exam; above ×1.25 the
          exercise would not fit in the real time.
        </p>
      </section>
    </div>
  )
}

/** One line on why a unit is at the top. */
function why(s: UnitStats): string {
  const parts: string[] = []
  if (s.openMistakes) parts.push(`${s.openMistakes} open ${s.openMistakes === 1 ? 'mistake' : 'mistakes'}`)
  if (s.exerciseScore !== null && s.exerciseScore < 0.6) parts.push(`exam exercises at ${pct(s.exerciseScore)}`)
  if (s.quiz !== null && s.quiz < 0.7) parts.push(`quizzes at ${pct(s.quiz)}`)
  if (s.pace !== null && s.pace > 1.25) parts.push(`too slow (×${s.pace.toFixed(1)})`)
  parts.push(`mastery ${pct(s.mastery)}`)
  if (s.unit.weight >= 3) parts.push('in every exam')
  return parts.join(' · ')
}
