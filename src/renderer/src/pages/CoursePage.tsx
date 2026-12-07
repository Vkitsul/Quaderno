import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  BarChart3,
  BookOpenText,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Coffee,
  FolderInput,
  Gauge,
  Layers,
  Layers3,
  ListChecks,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Target,
  TriangleAlert,
  Upload,
  XCircle
} from 'lucide-react'
import type { CourseData, CourseSettings, CourseUnit, PastExam } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { peekContent, updateContent } from '@/store/content'
import { useStats } from '@/store/stats'
import { useTimer } from '@/store/timer'
import { toast } from '@/store/ui'
import { newId } from '@/lib/ids'
import { countdownLevel, countdownText, formatDate, formatMinutes, subjectOf } from '@/lib/study'
import {
  DIFFICULTY_LABEL,
  RESULT_VALUE,
  UNIT_STATUS_LABEL,
  applyFeedback,
  buildPlan,
  dayKey,
  dueDay,
  examMinutes,
  examsDone,
  gradeCard,
  initialState,
  logPractice,
  lastExamResult,
  readiness,
  recordAnswer,
  startOfDay,
  unitState,
  unitStatus,
  unitTitle,
  type Feedback,
  type PlanTask
} from '@/lib/course/planner'
import { importMaterials, importPackInto, resolveMaterials } from '@/lib/course/pack'
import { StudySession, type SessionMode } from '@/course/StudySession'
import { ExamSession } from '@/course/ExamSession'
import { Md } from '@/course/Md'
import { CourseLinksProvider, type CourseLinks } from '@/course/links'
import { FlashcardsSession, MistakesSession, PracticeCards } from '@/course/Practice'
import { StatsView } from '@/course/StatsView'
import { PageHeader } from './PageHeader'
import { useContentChanges, usePageContent } from './usePageContent'

type View = 'today' | 'plan' | 'units' | 'practice' | 'stats' | 'exams' | 'settings'

type Activity =
  | { kind: 'study'; unitId: string; mode: SessionMode }
  | { kind: 'exam'; examId: string }
  | { kind: 'mistakes' }
  | { kind: 'cards' }

const VIEWS: { id: View; label: string; icon: typeof Target }[] = [
  { id: 'today', label: 'Today', icon: Target },
  { id: 'plan', label: 'Plan', icon: CalendarDays },
  { id: 'units', label: 'Units', icon: Layers },
  { id: 'practice', label: 'Practice', icon: Layers3 },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'exams', label: 'Mock exams', icon: ClipboardCheck },
  { id: 'settings', label: 'Settings', icon: Settings2 }
]

/** What an entry of the history was: "Review Bode diagrams", "Mock exam …", "Flashcards". */
function logTitle(pack: CourseData['pack'], l: CourseData['state']['log'][number]): string {
  if (l.kind === 'practice') return l.target === 'cards' ? 'Flashcards' : 'Fixed mistakes'
  if (l.exercise) {
    const exam = pack.exams.find((e) => e.id === l.exercise!.exam)
    return `Exercise ${l.exercise.n} of ${exam?.title ?? l.exercise.exam} · ${unitTitle(pack, l.target)}`
  }
  if (l.kind === 'exam') return `Mock exam ${pack.exams.find((e) => e.id === l.target)?.title ?? l.target}`
  return `${l.kind === 'lesson' ? 'Study' : 'Review'} ${unitTitle(pack, l.target)}`
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function dayLabel(t: number, today: number): string {
  const diff = Math.round((t - today) / 86_400_000)
  const date = new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  if (diff === 0) return `Today · ${date}`
  if (diff === 1) return `Tomorrow · ${date}`
  return date
}

function relDays(t: number | null, today: number): string {
  if (t === null) return ''
  const diff = Math.round((t - today) / 86_400_000)
  if (diff < 0) return `${-diff} ${diff === -1 ? 'day' : 'days'} overdue`
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  return `in ${diff} days`
}

/** Today's date, refreshed when the day changes while the page stays open. */
function useToday(): number {
  const [today, setToday] = useState(() => startOfDay())
  useEffect(() => {
    const t = setInterval(() => {
      const now = startOfDay()
      setToday((prev) => (prev === now ? prev : now))
    }, 60_000)
    return () => clearInterval(t)
  }, [])
  return today
}

/**
 * Guided course of a subject: today's tasks, the plan up to the exam, the
 * units with their mastery, the past exams used as mock exams and the
 * settings. Every activity ends with a feedback that updates the plan.
 */
export function CoursePage({ page }: { page: PageMeta }) {
  const content = usePageContent(page.id)
  useContentChanges(page.id)
  const last = useRef(content)
  if (content) last.current = content
  const data = last.current?.course
  const pages = useWorkspace((s) => s.pages)
  const subject = subjectOf(pages, page.id)
  const [view, setView] = useState<View>('today')
  const [activity, setActivity] = useState<Activity | null>(null)
  const today = useToday()

  const plan = useMemo(() => (data ? buildPlan(data, subject?.examDate) : null), [data, subject?.examDate, today])
  const materials = useMemo(
    () => (data && subject ? resolveMaterials(pages, subject.id, data.pack.materials) : {}),
    [pages, subject, data]
  )
  const materialLabels = useMemo(
    () => Object.fromEntries((data?.pack.materials ?? []).map((m) => [m.key, m.label])),
    [data]
  )
  const links = useMemo<CourseLinks | null>(
    () =>
      data
        ? {
            coursePageId: page.id,
            data,
            materials,
            materialLabels,
            currentUnit: activity?.kind === 'study' ? activity.unitId : undefined
          }
        : null,
    [page.id, data, materials, materialLabels, activity]
  )

  // A unit asked from elsewhere (glossary card, book, exam PDF): its lesson, or a review if already studied.
  const jump = useWorkspace((s) => (s.courseJump?.pageId === page.id ? s.courseJump : null))
  useEffect(() => {
    if (!jump || !data) return
    if (data.pack.units.some((u) => u.id === jump.unitId)) {
      const mode: SessionMode = unitState(data.state, jump.unitId).learned ? 'review' : 'lesson'
      setActivity({ kind: 'study', unitId: jump.unitId, mode })
    }
    useWorkspace.setState({ courseJump: null })
  }, [jump?.nonce, Boolean(data)])

  if (!last.current) return <div className="page-loading" />
  if (!data || !plan) {
    return (
      <div className="page-scroll">
        <div className="course-page">
          <PageHeader page={page} />
          <div className="course-empty">
            <p>This guided course has no content yet.</p>
            {subject && (
              <button className="btn primary" onClick={() => void importPackInto(subject.id)}>
                <Upload size={14} /> Import a course pack…
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const { pack, state } = data
  const save = (next: CourseData): void => {
    updateContent(page.id, { course: next })
  }
  /** Changes the state starting from the latest saved copy (several quick changes in a row). */
  const change = (fn: (s: CourseData['state']) => CourseData['state']): void => {
    const cur = peekContent(page.id)?.course ?? data
    save({ ...cur, state: fn(cur.state) })
  }
  const onAnswer = (unit: string, question: string, value: number): void => change((s) => recordAnswer(s, unit, question, value))

  const finish = (fb: Feedback): void => {
    const next = applyFeedback(data, fb)
    save(next)
    // The time goes in the study statistics too, unless the timer is already counting it.
    if (fb.kind !== 'exam' && fb.minutes && !useTimer.getState().mode) {
      useStats.getState().add({
        id: newId(),
        pageId: page.id,
        subjectId: subject?.id ?? null,
        mode: 'stopwatch',
        start: Date.now() - fb.minutes * 60_000,
        minutes: fb.minutes
      })
    }
    if (fb.kind === 'exam') {
      const exam = pack.exams.find((e) => e.id === fb.target)
      const weak = (exam?.exercises ?? []).filter((ex) => ['failed', 'skipped'].includes(fb.exercises?.[ex.n] ?? ''))
      const units = new Set(weak.flatMap((ex) => ex.units))
      toast(units.size ? `Plan updated: ${units.size} topics come back from tomorrow` : 'Great result: plan updated', 'success')
      // Exam pages done in the course are done in the Exams folder too.
      const examPage = exam ? materials[exam.material] : undefined
      if (examPage && examPage.status !== 'done') useWorkspace.getState().setStatus(examPage.id, 'done')
      const sc = lastExamResult(next.state, fb.target)?.score
      if (examPage && sc !== undefined) useWorkspace.getState().updatePage(examPage.id, { score: `${Math.round(sc * 100)}%` })
    } else {
      const due = dueDay(unitState(next.state, fb.target))
      toast(`Saved: next review ${relDays(due, startOfDay())}`, 'success')
    }
    setActivity(null)
  }

  /** End of a session of mistakes or flashcards: it goes in the history and in the study time. */
  const endPractice = (target: 'mistakes' | 'cards', r?: { minutes: number; score?: number }): void => {
    if (r) {
      change((s) => logPractice(s, target, r.minutes, r.score))
      if (!useTimer.getState().mode) {
        useStats.getState().add({
          id: newId(),
          pageId: page.id,
          subjectId: subject?.id ?? null,
          mode: 'stopwatch',
          start: Date.now() - r.minutes * 60_000,
          minutes: r.minutes
        })
      }
    }
    setActivity(null)
  }

  const startTask = (t: PlanTask): void => {
    if (t.kind === 'exam') setActivity({ kind: 'exam', examId: t.target })
    else if (t.kind === 'mistakes' || t.kind === 'cards') setActivity({ kind: t.kind })
    else setActivity({ kind: 'study', unitId: t.target, mode: t.kind })
  }

  if (activity?.kind === 'study') {
    const unit = pack.units.find((u) => u.id === activity.unitId)
    if (unit) {
      return (
        <div className="page-scroll">
          <div className="course-page">
            <CourseLinksProvider value={links!}>
            <StudySession
              key={`${unit.id}:${activity.mode}`}
              unit={unit}
              mode={activity.mode}
              materials={materials}
              materialLabels={materialLabels}
              notes={state.notes?.[unit.id]}
              onNotes={(n) => change((s) => ({ ...s, notes: { ...(s.notes ?? {}), [unit.id]: { ...s.notes?.[unit.id], ...n } } }))}
              onAnswer={(q, v) => onAnswer(unit.id, q, v)}
              onExercise={(exam, n, result) => {
                const cur = peekContent(page.id)?.course ?? data
                const difficulty = result === 'solved' ? 2 : result === 'partial' ? 3 : 4
                save(applyFeedback(cur, { kind: 'quiz', target: unit.id, difficulty, score: RESULT_VALUE[result], exercise: { exam: exam.id, n, result } }))
                const learned = !!cur.state.units[unit.id]?.learned
                toast(
                  !learned
                    ? 'Recorded. Finish the lesson to put the unit in the plan'
                    : result === 'solved'
                      ? 'Well done: the unit gets stronger'
                      : 'Recorded: the unit comes back sooner in the plan',
                  'success'
                )
              }}
              onFinish={finish}
              onClose={() => setActivity(null)}
            />
            </CourseLinksProvider>
          </div>
        </div>
      )
    }
  }
  if (activity?.kind === 'mistakes' || activity?.kind === 'cards') {
    return (
      <div className="page-scroll">
        <div className="course-page">
          <CourseLinksProvider value={links!}>
            {activity.kind === 'mistakes' ? (
              <MistakesSession data={data} onAnswer={onAnswer} onClose={(r) => endPractice('mistakes', r)} />
            ) : (
              <FlashcardsSession
                data={data}
                onGrade={(term, known) => change((s) => gradeCard(s, term, known))}
                onClose={(r) => endPractice('cards', r)}
              />
            )}
          </CourseLinksProvider>
        </div>
      </div>
    )
  }
  if (activity?.kind === 'exam') {
    const exam = pack.exams.find((e) => e.id === activity.examId)
    if (exam) {
      return (
        <div className="page-scroll">
          <div className="course-page">
            <CourseLinksProvider value={links!}>
            <ExamSession
              key={exam.id}
              pack={pack}
              exam={exam}
              page={materials[exam.material]}
              started={state.pendingExam?.examId === exam.id}
              onStart={() => save({ ...data, state: { ...state, pendingExam: { examId: exam.id, startedAt: Date.now() } } })}
              onFinish={finish}
              onClose={() => setActivity(null)}
            />
            </CourseLinksProvider>
          </div>
        </div>
      )
    }
  }

  const learned = pack.units.filter((u) => unitState(state, u.id).learned).length
  const done = examsDone(state)
  const ready = Math.round(readiness(pack, state) * 100)
  const level = countdownLevel(subject?.examDate)
  const color = subject?.color ?? undefined

  return (
    <div className="page-scroll">
      <div className="course-page" style={color ? { ['--subject' as string]: color } : undefined}>
        <div className="subject-band" />
        <PageHeader page={page} />
        <p className="course-sub muted">
          {pack.title}
          {pack.edition ? ` · ${pack.edition}` : ''}
        </p>

        <div className="subject-cards course-cards">
          <div className={`stat-card exam-card is-${level ?? 'none'}`}>
            <span className="stat-label">
              <CalendarDays size={14} /> Exam
            </span>
            <span className="stat-big">{countdownText(subject?.examDate) ?? 'Set the date'}</span>
            {subject ? (
              <input
                type="date"
                className="exam-date-input"
                value={subject.examDate ?? ''}
                onChange={(e) => useWorkspace.getState().updatePage(subject.id, { examDate: e.target.value || null })}
                title={subject.examDate ? formatDate(subject.examDate) : 'Set the exam date'}
              />
            ) : (
              <span className="muted small">Move this page inside a subject</span>
            )}
          </div>
          <div className="stat-card">
            <span className="stat-label">
              <Gauge size={14} /> Readiness
            </span>
            <span className="stat-big">
              {ready}
              <span className="stat-of">%</span>
            </span>
            <div className="mastery-bar">
              <span style={{ width: `${ready}%` }} />
            </div>
            <span className="stat-foot">Mastery of the units, weighted by how often they come up</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">
              <BookOpenText size={14} /> Units
            </span>
            <span className="stat-big">
              {learned}
              <span className="stat-of">/{pack.units.length}</span>
              <span className="stat-unit">studied</span>
            </span>
            <div className="mastery-bar">
              <span style={{ width: `${(learned / pack.units.length) * 100}%` }} />
            </div>
          </div>
          <div className="stat-card">
            <span className="stat-label">
              <ClipboardCheck size={14} /> Mock exams
            </span>
            <span className="stat-big">
              {done.size}
              <span className="stat-of">/{pack.exams.length}</span>
              <span className="stat-unit">done</span>
            </span>
            <span className="stat-foot">Real past exams, timed</span>
          </div>
        </div>

        <nav className="course-tabs">
          {VIEWS.map((v) => (
            <button key={v.id} className={`course-tab ${view === v.id ? 'on' : ''}`} onClick={() => setView(v.id)}>
              <v.icon size={15} /> {v.label}
            </button>
          ))}
        </nav>

        {plan.warnings.map((w) => (
          <div key={w} className="course-warning">
            <TriangleAlert size={15} /> {w}
          </div>
        ))}

        {view === 'today' && <TodayView data={data} plan={plan} today={today} onStart={startTask} onUnit={setActivity} />}
        {view === 'stats' && (
          <StatsView
            data={data}
            onOpen={(id) =>
              setActivity({ kind: 'study', unitId: id, mode: unitState(state, id).learned ? 'review' : 'lesson' })
            }
          />
        )}
        {view === 'practice' && (
          <div className="course-view">
            <PracticeCards data={data} onMistakes={() => setActivity({ kind: 'mistakes' })} onCards={() => setActivity({ kind: 'cards' })} />
          </div>
        )}
        {view === 'plan' && <PlanView plan={plan} today={today} onStart={startTask} examDay={plan.examDay} />}
        {view === 'units' && <UnitsView data={data} today={today} onStart={setActivity} />}
        {view === 'exams' && <ExamsView data={data} materials={materials} onOpen={(id) => setActivity({ kind: 'exam', examId: id })} />}
        {view === 'settings' && (
          <SettingsView
            data={data}
            subject={subject}
            materials={materials}
            onSettings={(s) => save({ ...data, state: { ...state, settings: { ...state.settings, ...s } } })}
            onReset={() => save({ ...data, state: initialState(pack, { ...initialState(pack), settings: state.settings }) })}
          />
        )}
      </div>
    </div>
  )
}

// --- Today ----------------------------------------------------------------------------

function TaskIcon({ kind }: { kind: PlanTask['kind'] }) {
  if (kind === 'exam') return <ClipboardCheck size={17} className="task-icon is-exam" />
  if (kind === 'mistakes') return <XCircle size={17} className="task-icon is-mistakes" />
  if (kind === 'cards') return <Layers3 size={17} className="task-icon is-cards" />
  if (kind === 'review') return <RefreshCw size={17} className="task-icon is-review" />
  return <BookOpenText size={17} className="task-icon is-lesson" />
}

const TASK_LABEL: Record<PlanTask['kind'], string> = {
  lesson: 'Study',
  review: 'Review',
  exam: 'Mock exam',
  mistakes: 'Fix',
  cards: 'Practice'
}

function TaskRow({ task, onStart, compact }: { task: PlanTask; onStart?(t: PlanTask): void; compact?: boolean }) {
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
        <button className="btn small primary" onClick={() => onStart(task)}>
          <Play size={13} /> {task.kind === 'exam' && task.minutes === 0 ? 'Record' : 'Start'}
        </button>
      )}
    </div>
  )
}

function TodayView({
  data,
  plan,
  today,
  onStart,
  onUnit
}: {
  data: CourseData
  plan: NonNullable<ReturnType<typeof buildPlan>>
  today: number
  onStart(t: PlanTask): void
  onUnit(a: Activity): void
}) {
  const { pack, state } = data
  const first = plan.days.find((d) => d.day === today)
  const next = plan.days.find((d) => d.day > today && d.tasks.length)
  const doneToday = state.log.filter((l) => startOfDay(l.at) === today)
  const weak = pack.units
    .filter((u) => {
      const s = unitState(state, u.id)
      return s.learned && s.mastery < 0.5
    })
    .sort((a, b) => unitState(state, a.id).mastery - unitState(state, b.id).mastery)
    .slice(0, 4)

  return (
    <div className="course-view">
      {first?.examWeek && plan.examDay !== null && (
        <div className="exam-week">
          <strong>
            Exam week ·{' '}
            {(() => {
              const left = Math.round((plan.examDay - today) / 86_400_000)
              return left <= 0 ? 'the exam is today' : left === 1 ? 'the exam is tomorrow' : `${left} days left`
            })()}
          </strong>
          <span>
            Only the topics that come up often are still worth starting. Every day: your mistakes, the flashcards and
            the weakest units; a mock exam every other day. Keep the cheat sheet at hand with F2.
          </span>
        </div>
      )}
      <section className="course-section">
        <h3>{dayLabel(today, today)}</h3>
        {first?.rest ? (
          <p className="course-note">
            <Coffee size={15} /> Rest day. Enjoy it: the plan continues tomorrow.
          </p>
        ) : first && first.tasks.length ? (
          <>
            {first.tasks.map((t) => (
              <TaskRow key={t.key} task={t} onStart={onStart} />
            ))}
            <p className="muted small">About {formatMinutes(first.minutes) || '0 min'} planned today.</p>
          </>
        ) : (
          <p className="course-note">
            <CheckCircle2 size={15} /> Nothing left for today.
            {next ? ` Next: ${dayLabel(next.day, today).toLowerCase()}.` : ''}
          </p>
        )}
      </section>

      <PracticeCards compact data={data} onMistakes={() => onUnit({ kind: 'mistakes' })} onCards={() => onUnit({ kind: 'cards' })} />

      {doneToday.length > 0 && (
        <section className="course-section">
          <h3>Done today</h3>
          {doneToday.map((l) => (
            <div key={l.id} className="log-row">
              <CheckCircle2 size={15} className="log-ok" />
              <span className="log-title">
                {logTitle(pack, l)}
              </span>
              <span className="muted small">
                {DIFFICULTY_LABEL[l.difficulty]}
                {l.score !== undefined ? ` · ${Math.round(l.score * 100)}%` : ''}
              </span>
            </div>
          ))}
        </section>
      )}

      {weak.length > 0 && (
        <section className="course-section">
          <h3>Weak topics</h3>
          {weak.map((u) => (
            <UnitRow key={u.id} unit={u} data={data} today={today} onStart={onUnit} />
          ))}
        </section>
      )}
    </div>
  )
}

// --- Plan ----------------------------------------------------------------------------

function PlanView({
  plan,
  today,
  onStart,
  examDay
}: {
  plan: NonNullable<ReturnType<typeof buildPlan>>
  today: number
  onStart(t: PlanTask): void
  examDay: number | null
}) {
  return (
    <div className="course-view">
      <p className="muted small">
        The plan is computed again after every activity: what went badly comes back sooner, what went well moves
        further away.
      </p>
      <div className="plan-days">
        {plan.days.map((d) => (
          <div key={d.day} className={`plan-day ${d.day === today ? 'is-today' : ''} ${d.rest ? 'is-rest' : ''}`}>
            <div className="plan-date">
              <span>{dayLabel(d.day, today)}</span>
              {!d.rest && d.minutes > 0 && <span className="muted small">{formatMinutes(d.minutes)}</span>}
            </div>
            {d.rest ? (
              <span className="muted small">Rest</span>
            ) : d.tasks.length ? (
              d.tasks.map((t) => <TaskRow key={t.key} task={t} compact onStart={d.day === today ? onStart : undefined} />)
            ) : (
              <span className="muted small">Free</span>
            )}
          </div>
        ))}
        {examDay !== null && (
          <div className="plan-day is-exam-day">
            <div className="plan-date">
              <span>
                <Target size={14} /> {dayLabel(examDay, today)}
              </span>
            </div>
            <span>Exam day. Good luck!</span>
          </div>
        )}
      </div>
    </div>
  )
}

// --- Units -----------------------------------------------------------------------------

function Pips({ n }: { n: number }) {
  return (
    <span className="pips" title={['', 'Rarely at the exam', 'Often at the exam', 'In almost every exam'][n]}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? 'on' : ''} />
      ))}
    </span>
  )
}

function UnitRow({
  unit,
  data,
  today,
  onStart
}: {
  unit: CourseUnit
  data: CourseData
  today: number
  onStart(a: Activity): void
}) {
  const s = unitState(data.state, unit.id)
  const status = unitStatus(s, today)
  return (
    <div className={`unit-row is-${status}`}>
      <div className="unit-main">
        <span className="unit-title">
          {unit.title} <Pips n={unit.weight} />
        </span>
        <span className="unit-summary">{unit.summary}</span>
      </div>
      <div className="unit-meta">
        <span className={`unit-status is-${status}`}>{UNIT_STATUS_LABEL[status]}</span>
        {s.learned && (
          <>
            <div className="mastery-bar is-small" title={`Mastery ${Math.round(s.mastery * 100)}%`}>
              <span style={{ width: `${Math.round(s.mastery * 100)}%` }} />
            </div>
            <span className="muted small">review {relDays(dueDay(s), today)}</span>
          </>
        )}
      </div>
      <div className="unit-actions">
        {s.learned ? (
          <>
            <button className="btn small" onClick={() => onStart({ kind: 'study', unitId: unit.id, mode: 'review' })}>
              <RefreshCw size={13} /> Review
            </button>
            <button className="btn small" onClick={() => onStart({ kind: 'study', unitId: unit.id, mode: 'practice' })}>
              <ListChecks size={13} /> Quiz
            </button>
          </>
        ) : (
          <button className="btn small primary" onClick={() => onStart({ kind: 'study', unitId: unit.id, mode: 'lesson' })}>
            <Play size={13} /> Study
          </button>
        )}
      </div>
    </div>
  )
}

function UnitsView({ data, today, onStart }: { data: CourseData; today: number; onStart(a: Activity): void }) {
  const groups: { part: string; units: CourseUnit[] }[] = []
  for (const u of data.pack.units) {
    const part = u.part ?? ''
    const g = groups.at(-1)
    if (g && g.part === part) g.units.push(u)
    else groups.push({ part, units: [u] })
  }
  return (
    <div className="course-view">
      {data.pack.examFormat && (
        <details className="course-format">
          <summary>How the exam is made</summary>
          <Md text={data.pack.examFormat} />
        </details>
      )}
      {groups.map((g) => (
        <section key={g.part} className="course-section">
          {g.part && <h3>{g.part}</h3>}
          {g.units.map((u) => (
            <UnitRow key={u.id} unit={u} data={data} today={today} onStart={onStart} />
          ))}
        </section>
      ))}
    </div>
  )
}

// --- Mock exams ------------------------------------------------------------------------

function ExamsView({
  data,
  materials,
  onOpen
}: {
  data: CourseData
  materials: Record<string, PageMeta>
  onOpen(id: string): void
}) {
  const { pack, state } = data
  const sorted = [...pack.exams].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return (
    <div className="course-view">
      <p className="muted small">
        The plan proposes these exams when most units are studied, starting from the most recent ones. You can take
        any of them earlier from here.
      </p>
      {sorted.map((e) => (
        <ExamRow key={e.id} exam={e} data={data} available={Boolean(materials[e.material])} onOpen={onOpen} pending={state.pendingExam?.examId === e.id} />
      ))}
    </div>
  )
}

function ExamRow({
  exam,
  data,
  available,
  pending,
  onOpen
}: {
  exam: PastExam
  data: CourseData
  available: boolean
  pending: boolean
  onOpen(id: string): void
}) {
  const result = lastExamResult(data.state, exam.id)
  return (
    <div className={`exam-row ${result ? 'is-done' : ''}`}>
      <div className="unit-main">
        <span className="unit-title">{exam.title}</span>
        <span className="unit-summary">{exam.exercises.map((ex, i) => (<span key={ex.n}>{i > 0 && ' · '}{ex.n}. <Md inline text={ex.title} /></span>))}</span>
      </div>
      <div className="unit-meta">
        {result ? (
          <span className="unit-status is-solid">
            {result.score !== undefined ? `${Math.round(result.score * 100)}%` : 'Done'} ·{' '}
            {new Date(result.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          </span>
        ) : pending ? (
          <span className="unit-status is-due">Started</span>
        ) : (
          <span className="muted small">{formatMinutes(examMinutes(data.pack, exam))}</span>
        )}
        {!available && <span className="muted small">PDF not imported</span>}
      </div>
      <div className="unit-actions">
        <button className={`btn small ${pending ? 'primary' : ''}`} onClick={() => onOpen(exam.id)}>
          {pending ? 'Record result' : result ? 'Take again' : 'Open'}
        </button>
      </div>
    </div>
  )
}

// --- Settings ---------------------------------------------------------------------------

function SettingRow({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="course-setting">
      <span className="course-setting-label">{label}</span>
      <div className="course-setting-body">
        {children}
        {hint && <span className="muted small">{hint}</span>}
      </div>
    </div>
  )
}

function SettingsView({
  data,
  subject,
  materials,
  onSettings,
  onReset
}: {
  data: CourseData
  subject: PageMeta | null
  materials: Record<string, PageMeta>
  onSettings(s: Partial<CourseSettings>): void
  onReset(): void
}) {
  const { pack, state } = data
  const settings = state.settings
  const missing = pack.materials.filter((m) => !materials[m.key])
  const [confirmReset, setConfirmReset] = useState(false)

  return (
    <div className="course-view">
      <section className="course-section">
        <h3>Study time</h3>
        <SettingRow label="Each day" hint="minutes of study the plan can use">
          <input
            type="number"
            min={15}
            max={720}
            step={15}
            value={settings.dailyMinutes}
            onChange={(e) => onSettings({ dailyMinutes: Math.min(720, Math.max(15, Number(e.target.value) || 120)) })}
          />
        </SettingRow>
        <SettingRow label="Rest days">
          <span className="weekday-picks">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = settings.restDays.includes(d)
              return (
                <button
                  key={d}
                  className={`weekday ${on ? 'on' : ''}`}
                  onClick={() =>
                    onSettings({ restDays: on ? settings.restDays.filter((x) => x !== d) : [...settings.restDays, d] })
                  }
                >
                  {WEEKDAYS[d]}
                </button>
              )
            })}
          </span>
        </SettingRow>
      </section>

      <section className="course-section">
        <h3>Materials</h3>
        <p className="muted small">
          The lessons link to the pages of these PDFs and the mock exams open them. They are found in the subject by
          file name.
        </p>
        <div className="material-list">
          {pack.materials.map((m) => (
            <div key={m.key} className={`material-row ${materials[m.key] ? 'is-ok' : 'is-missing'}`}>
              {materials[m.key] ? <CheckCircle2 size={14} /> : <TriangleAlert size={14} />}
              <span>{m.label}</span>
              <span className="muted small">{m.file}</span>
            </div>
          ))}
        </div>
        {subject && (
          <button
            className={`btn ${missing.length ? 'primary' : ''}`}
            onClick={() => void importMaterials(subject.id, pack.materials)}
          >
            <FolderInput size={14} /> {missing.length ? `Import ${missing.length} missing files from the course folder…` : 'Import again from the course folder…'}
          </button>
        )}
      </section>

      <section className="course-section">
        <h3>Course pack</h3>
        <p className="muted small">
          {pack.title}
          {pack.edition ? ` · ${pack.edition}` : ''} · {pack.units.length} units ·{' '}
          {pack.units.reduce((s, u) => s + u.quiz.length, 0)} questions · {pack.exams.length} past exams · imported{' '}
          {new Date(data.importedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <div className="course-buttons">
          {subject && (
            <button className="btn" onClick={() => void importPackInto(subject.id)}>
              <Upload size={14} /> Update with a newer pack…
            </button>
          )}
          {!confirmReset ? (
            <button className="btn" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} /> Reset progress…
            </button>
          ) : (
            <>
              <span className="muted small">All the feedback and the mastery of every unit will be lost.</span>
              <button
                className="btn danger"
                onClick={() => {
                  onReset()
                  setConfirmReset(false)
                }}
              >
                Reset
              </button>
              <button className="btn" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </>
          )}
        </div>
      </section>

      {state.log.length > 0 && (
        <section className="course-section">
          <h3>History</h3>
          {[...state.log]
            .reverse()
            .slice(0, 60)
            .map((l) => (
              <div key={l.id} className="log-row">
                <span className="log-date muted small">
                  {dayKey(l.at) === dayKey(Date.now())
                    ? 'Today'
                    : new Date(l.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </span>
                <span className="log-title">
                  {logTitle(pack, l)}
                </span>
                <span className="muted small">
                  {DIFFICULTY_LABEL[l.difficulty]}
                  {l.score !== undefined ? ` · ${Math.round(l.score * 100)}%` : ''}
                </span>
                {l.note && <span className="log-note">“{l.note}”</span>}
              </div>
            ))}
        </section>
      )}
    </div>
  )
}
