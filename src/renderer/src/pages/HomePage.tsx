import { useMemo } from 'react'
import { pageLinkProps } from '@/lib/pageLinks'
import { CalendarDays, FileText, Folder, LayoutDashboard, NotebookText, Plus } from 'lucide-react'
import type { PageMeta } from '@shared/types'
import { childrenOf, pageTitle, useWorkspace } from '@/store/workspace'
import { lastSevenDays, minutesSince, useStats, weekStart } from '@/store/stats'
import { useUi } from '@/store/ui'
import {
  SUBJECT_COLORS,
  countdownLevel,
  countdownText,
  formatMinutes,
  isTrackable,
  isTrashedDeep,
  progressOf,
  roleFolder,
  subjectOf
} from '@/lib/study'
import { newChildItems } from '@/lib/pageMenu'
import { PageIcon } from '@/components/PageIcon'
import { ProgressBar } from '@/components/Progress'
import { TrackedRow } from './SubjectPage'

/** Start page: the subjects, what to pick up again and how much was studied. */
export function HomePage() {
  const pages = useWorkspace((s) => s.pages)
  const sessions = useStats((s) => s.sessions)
  const subjects = useMemo(() => childrenOf(pages, null).filter((p) => p.kind === 'subject'), [pages])
  const resume = useMemo(
    () =>
      Object.values(pages)
        .filter((p) => isTrackable(p) && p.status === 'doing' && !isTrashedDeep(pages, p.id))
        .sort((a, b) => (b.statusAt ?? 0) - (a.statusAt ?? 0))
        .slice(0, 8),
    [pages]
  )
  const week = minutesSince(sessions, weekStart())
  const days = lastSevenDays(sessions)
  const maxDay = Math.max(60, ...days.map((d) => d.minutes))
  const hasPages = Object.values(pages).some((p) => !p.trashedAt)

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="page-scroll">
      <div className="home-page">
        <p className="home-date">{today}</p>
        <h1 className="home-title">{greeting}! Ready to study?</h1>

        <section>
          <div className="home-section-head">
            <h3>Your subjects</h3>
          </div>
          <div className="subject-grid">
            {subjects.map((s) => (
              <SubjectCard key={s.id} subject={s} />
            ))}
            <button className="subject-card is-new" onClick={() => useUi.getState().set({ newSubjectOpen: true })}>
              <Plus size={22} />
              <strong>New subject</strong>
              <span>With the Theory and Exams folders ready</span>
            </button>
          </div>
        </section>

        <div className="home-columns">
          <section>
            <h3>Pick up again</h3>
            {resume.length === 0 ? (
              <p className="muted small">What you mark “In progress” shows up here, from every subject.</p>
            ) : (
              resume.map((p) => {
                const subj = subjectOf(pages, p.id)
                return <TrackedRow key={p.id} page={p} showPath={subj ? pageTitle(subj) : undefined} />
              })
            )}
          </section>
          <section>
            <h3>Study in the last 7 days</h3>
            <div className="week-chart">
              {days.map((d) => (
                <div key={d.day.getTime()} className="week-col" title={formatMinutes(d.minutes) || 'nothing'}>
                  <span className="week-value">{d.minutes ? formatMinutes(d.minutes) : ''}</span>
                  <span className="week-bar" style={{ height: `${Math.max(3, (d.minutes / maxDay) * 100)}%` }} />
                  <span className="week-day">{d.day.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                </div>
              ))}
            </div>
            <p className="muted small">
              This week: <strong>{formatMinutes(week) || '0 min'}</strong>. Start the timer at the top (Pomodoro or
              mock exam) to record the time.
            </p>
          </section>
        </div>

        {!hasPages && (
          <section>
            <h3>Or start from a free page</h3>
            <div className="empty-actions">
              {newChildItems(null).map((it, i) => {
                const Icon = [NotebookText, LayoutDashboard, FileText, Folder][i] ?? NotebookText
                return (
                  <button key={it.label} className="empty-card" onClick={it.onClick}>
                    <Icon size={22} />
                    <strong>{it.label?.replace('…', '')}</strong>
                    <span>{it.hint}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function SubjectCard({ subject }: { subject: PageMeta }) {
  const pages = useWorkspace((s) => s.pages)
  const sessions = useStats((s) => s.sessions)
  const exams = roleFolder(pages, subject.id, 'exams')
  const theory = roleFolder(pages, subject.id, 'theory')
  const pe = useMemo(() => (exams ? progressOf(pages, exams.id) : null), [pages, exams])
  const pt = useMemo(() => (theory ? progressOf(pages, theory.id) : null), [pages, theory])
  const week = minutesSince(sessions, weekStart(), subject.id)
  const level = countdownLevel(subject.examDate)
  return (
    <button
      className="subject-card"
      style={{ ['--subject' as string]: subject.color ?? SUBJECT_COLORS[0] }}
      {...pageLinkProps(subject.id)}
    >
      <span className="subject-card-title">
        <PageIcon page={subject} size={20} />
        {pageTitle(subject)}
      </span>
      <span className={`subject-countdown is-${level ?? 'none'}`}>
        <CalendarDays size={13} /> {countdownText(subject.examDate) ?? 'Exam date to be set'}
      </span>
      {pe && (
        <span className="subject-card-row">
          <span>Exams</span>
          <ProgressBar progress={pe} height={6} />
          <span className="subject-card-num">
            {pe.done}/{pe.total}
          </span>
        </span>
      )}
      {pt && (
        <span className="subject-card-row">
          <span>Theory</span>
          <ProgressBar progress={pt} height={6} />
          <span className="subject-card-num">
            {pt.done}/{pt.total}
          </span>
        </span>
      )}
      <span className="subject-card-foot">{week ? `${formatMinutes(week)} of study this week` : 'No study recorded this week'}</span>
    </button>
  )
}
