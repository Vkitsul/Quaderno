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
import { examsDone, readiness, unitState } from '@/lib/course/planner'
import { PASS, estimateGrade, gradeBefore } from '@/lib/course/grade'
import { GradeScale, LoadAxis, LoadBars } from '@/course/Instruments'
import { NowPanel } from '@/course/NowPanel'
import type { Session } from '@/lib/course/session'
import { SessionTime } from '@/course/SessionTime'
import { StudyCalendar } from '@/course/StudyCalendar'
import { useSession, useToday, type SubjectCourse } from '@/course/useSession'
import { PageIcon } from '@/components/PageIcon'
import { ProgressBar } from '@/components/Progress'
import { TrackedRow } from './SubjectPage'

/**
 * Start page. With guided courses it is the study space of the whole session:
 * the courses, one calendar for all of them and today's activities. Below,
 * the other subjects, what to pick up again and how much was studied.
 */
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
  const { ready, courses, session } = useSession()
  const todayStart = useToday()
  const inCourse = new Set(courses.map((c) => c.subject.id))
  const others = subjects.filter((s) => !inCourse.has(s.id))
  const week = minutesSince(sessions, weekStart())
  const days = lastSevenDays(sessions)
  const maxDay = Math.max(60, ...days.map((d) => d.minutes))
  const hasPages = Object.values(pages).some((p) => !p.trashedAt)

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  if (!ready) return <div className="page-loading" />
  return (
    <div className="page-scroll">
      <div className={`home-page ${session ? 'has-session' : ''}`}>
        <div className="home-top">
          <div>
            {!session && <p className="home-date">{today}</p>}
            <h1 className="home-title">{session ? today : `${greeting}! Ready to study?`}</h1>
          </div>
          {session?.shared && <SessionTime session={session} />}
        </div>

        {session && <NowPanel courses={courses} session={session} today={todayStart} />}

        {courses.length > 0 && (
          <div className={`course-table ${session ? '' : 'no-load'}`}>
            <div className="course-table-head">
              <span>Exam</span>
              <span>Grade if it were today</span>
              <span>Units</span>
              {session && <LoadAxis session={session} />}
            </div>
            {courses.map((c) => (
              <CourseLine key={c.page.id} course={c} session={session} today={todayStart} />
            ))}
          </div>
        )}

        {session && <StudyCalendar courses={courses} session={session} today={todayStart} />}

        <section>
          <div className="home-section-head">
            <h3>{courses.length ? 'Other subjects' : 'Your subjects'}</h3>
          </div>
          <div className="subject-grid">
            {others.map((s) => (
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

/** A guided course of the session: countdown, grade, units and the days it takes. */
function CourseLine({ course, session, today }: { course: SubjectCourse; session: Session | null; today: number }) {
  const { subject, page, data } = course
  const learned = data.pack.units.filter((u) => unitState(data.state, u.id).learned).length
  const ready = Math.round(readiness(data.pack, data.state) * 100)
  const grade = useMemo(() => estimateGrade(data).grade, [data])
  const before = gradeBefore(data.state, today)
  const gain = before === null ? 0 : Math.round((grade - before) * 10) / 10
  return (
    <button
      className="course-line"
      style={{ ['--subject' as string]: subject.color ?? SUBJECT_COLORS[0] }}
      title="Open the guided course"
      {...pageLinkProps(page.id)}
    >
      <span className="course-line-name">
        <i />
        <span>
          <strong>{pageTitle(subject)}</strong>
          <span className={`subject-countdown is-${countdownLevel(subject.examDate) ?? 'none'}`}>
            {countdownText(subject.examDate) ?? 'Exam date to be set'}
          </span>
        </span>
      </span>
      <span className="course-line-grade">
        <span className={`course-line-num ${Math.round(grade) >= PASS ? 'is-pass' : ''}`}>
          {Math.round(grade)}
          {gain !== 0 && <em className={gain > 0 ? 'is-up' : 'is-down'}>{gain > 0 ? '+' : '−'}{Math.abs(gain).toFixed(1)}</em>}
        </span>
        <GradeScale grade={grade} since={before} />
      </span>
      <span className="course-line-units">
        <strong>
          {learned}/{data.pack.units.length}
        </strong>
        <span>{ready}% ready</span>
        <span>
          {examsDone(data.state).size} mock {examsDone(data.state).size === 1 ? 'exam' : 'exams'}
        </span>
      </span>
      {session && <LoadBars session={session} id={page.id} />}
    </button>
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
