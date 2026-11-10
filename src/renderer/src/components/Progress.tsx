import type { Progress } from '@/lib/study'
import { percent } from '@/lib/study'

/** Barra a tre colori: fatto (verde), da finire (arancione), da fare (grigio). */
export function ProgressBar({ progress, height = 8 }: { progress: Progress; height?: number }) {
  const { done, doing, total } = progress
  const w = (n: number): string => (total ? `${(n / total) * 100}%` : '0%')
  return (
    <div
      className="progress-bar"
      style={{ height }}
      role="progressbar"
      aria-valuenow={percent(progress)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span className="progress-done" style={{ width: w(done) }} />
      <span className="progress-doing" style={{ width: w(doing) }} />
    </div>
  )
}

export function ProgressSummary({ progress }: { progress: Progress }) {
  if (!progress.total) return <span className="progress-summary muted">Ancora niente da contare</span>
  return (
    <span className="progress-summary">
      <strong>{percent(progress)}%</strong>
      <span className="ps-item is-done">{progress.done} fatti</span>
      <span className="ps-item is-doing">{progress.doing} da finire</span>
      <span className="ps-item is-todo">{progress.todo} da fare</span>
    </span>
  )
}
