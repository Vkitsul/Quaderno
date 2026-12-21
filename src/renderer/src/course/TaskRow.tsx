import { BookOpenText, ClipboardCheck, Layers3, PencilLine, Play, RefreshCw, XCircle } from 'lucide-react'
import type { PlanTask } from '@/lib/course/planner'
import { formatMinutes } from '@/lib/study'

/** A task of the study plan, in the course page and in the Home calendar. */

export function TaskIcon({ kind }: { kind: PlanTask['kind'] }) {
  if (kind === 'exam') return <ClipboardCheck size={17} className="task-icon is-exam" />
  if (kind === 'mistakes') return <XCircle size={17} className="task-icon is-mistakes" />
  if (kind === 'cards') return <Layers3 size={17} className="task-icon is-cards" />
  if (kind === 'drill' || kind === 'exercise') return <PencilLine size={17} className="task-icon is-drill" />
  if (kind === 'review') return <RefreshCw size={17} className="task-icon is-review" />
  return <BookOpenText size={17} className="task-icon is-lesson" />
}

export const TASK_LABEL: Record<PlanTask['kind'], string> = {
  lesson: 'Study',
  review: 'Review',
  exam: 'Mock exam',
  mistakes: 'Fix',
  cards: 'Practice',
  drill: 'Guided exercise',
  exercise: 'Exam exercise'
}

export function TaskRow({
  task,
  onStart,
  compact,
  quiet
}: {
  task: PlanTask
  onStart?(t: PlanTask): void
  compact?: boolean
  /** Not the next thing to do: its button stands back. */
  quiet?: boolean
}) {
  return (
    <div className={`task-row is-${task.kind} ${compact ? 'is-compact' : ''}`}>
      <TaskIcon kind={task.kind} />
      <div className="task-main">
        <span className="task-title">
          <span className="task-kind">{TASK_LABEL[task.kind]}</span> {task.title}
        </span>
        {!compact && <span className="task-reason">{task.reason}</span>}
      </div>
      {task.minutes > 0 && <span className="task-min">{formatMinutes(task.minutes)}</span>}
      {onStart && (
        <button className={`btn small ${quiet ? '' : 'primary'}`} onClick={() => onStart(task)}>
          <Play size={13} /> {task.kind === 'exam' && task.minutes === 0 ? 'Record' : 'Start'}
        </button>
      )}
    </div>
  )
}
