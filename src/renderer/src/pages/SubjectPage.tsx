import { useMemo, useRef } from 'react'
import { pageLinkProps } from '@/lib/pageLinks'
import type { Editor } from '@tiptap/react'
import { CalendarDays, Clock, Compass, Play, Timer, Upload } from 'lucide-react'
import { coursePagesOf, importPackInto } from '@/lib/course/pack'
import { readiness } from '@/lib/course/planner'
import { usePageContent as useCourseContent } from './usePageContent'
import type { FolderRole, PageMeta } from '@shared/types'
import { pageTitle, useWorkspace } from '@/store/workspace'
import { updateContent } from '@/store/content'
import { lastSevenDays, minutesSince, useStats, weekStart } from '@/store/stats'
import { useTimer } from '@/store/timer'
import {
  ROLE_LABEL,
  SUBJECT_COLORS,
  countdownLevel,
  countdownText,
  formatDate,
  formatMinutes,
  isTrackable,
  naturalCollator,
  progressOf,
  roleFolder
} from '@/lib/study'
import { NoteEditor } from '@/editor/NoteEditor'
import { PageIcon } from '@/components/PageIcon'
import { StatusCheck, StatusPill } from '@/components/Status'
import { ProgressBar } from '@/components/Progress'
import { PageHeader } from './PageHeader'
import { usePageContent } from './usePageContent'

/**
 * Page of a subject: how long until the exam, how far along theory and exams
 * are, how much was studied this week, what to pick up again, and at the
 * bottom free notes about the subject (syllabus, exam rules, …).
 */
export function SubjectPage({ page }: { page: PageMeta }) {
  const pages = useWorkspace((s) => s.pages)
  const sessions = useStats((s) => s.sessions)
  const content = usePageContent(page.id)
  const editorRef = useRef<Editor | null>(null)
  const ws = useWorkspace.getState()

  const theory = roleFolder(pages, page.id, 'theory')
  const exams = roleFolder(pages, page.id, 'exams')

  /** All pages with a status inside the subject. */
  const tracked = useMemo(() => {
    const out: PageMeta[] = []
    const walk = (id: string): void => {
      for (const p of Object.values(pages)) {
        if (p.parentId !== id || p.trashedAt) continue
        if (isTrackable(p) && p.status) out.push(p)
        walk(p.id)
      }
    }
    walk(page.id)
    return out
  }, [pages, page.id])

  const inFolder = (folder: PageMeta | null, p: PageMeta): boolean => {
    if (!folder) return false
    let cur: PageMeta | undefined = p
    while (cur) {
      if (cur.parentId === folder.id) return true
      cur = cur.parentId ? pages[cur.parentId] : undefined
    }
    return false
  }

  const resume = tracked.filter((p) => p.status === 'doing').sort((a, b) => (b.statusAt ?? 0) - (a.statusAt ?? 0))
  const nextExams = tracked
    .filter((p) => p.status === 'todo' && p.kind === 'pdf' && inFolder(exams, p))
    .sort((a, b) => naturalCollator.compare(pageTitle(a), pageTitle(b)))
    .slice(0, 5)

  const week = minutesSince(sessions, weekStart(), page.id)
  const days = lastSevenDays(sessions, page.id)
  const maxDay = Math.max(30, ...days.map((d) => d.minutes))
  const level = countdownLevel(page.examDate)
  const color = page.color ?? SUBJECT_COLORS[0]

  const simulate = (exam: PageMeta): void => {
    ws.openPage(exam.id)
    useTimer.getState().start('exam', { pageId: exam.id, minutes: page.examMinutes })
  }

  return (
    <div className="page-scroll">
      <div className="subject-page" style={{ ['--subject' as string]: color }}>
        <div className="subject-band" />
        <PageHeader page={page} onEnter={() => editorRef.current?.commands.focus('start')} />

        <div className="subject-cards">
          <div className={`stat-card exam-card is-${level ?? 'none'}`}>
            <span className="stat-label">
              <CalendarDays size={14} /> Exam
            </span>
            <span className="stat-big">{countdownText(page.examDate) ?? 'Date to be decided'}</span>
            <input
              type="date"
              className="exam-date-input"
              value={page.examDate ?? ''}
              onChange={(e) => ws.updatePage(page.id, { examDate: e.target.value || null })}
              title={page.examDate ? formatDate(page.examDate) : 'Set the exam date'}
            />
          </div>
          <CourseCard subject={page} />
          <FolderCard role="exams" folder={exams} />
          <FolderCard role="theory" folder={theory} />
          <div className="stat-card">
            <span className="stat-label">
              <Clock size={14} /> Study this week
            </span>
            <span className="stat-big">{formatMinutes(week) || '0 min'}</span>
            <div className="mini-bars" title="Last 7 days">
              {days.map((d) => (
                <span
                  key={d.day.getTime()}
                  className="mini-bar"
                  style={{ height: `${Math.max(4, (d.minutes / maxDay) * 100)}%` }}
                  title={`${d.day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric' })}: ${formatMinutes(d.minutes) || 'nothing'}`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="subject-columns">
          <section className="subject-section">
            <h3>Pick up again</h3>
            {resume.length === 0 ? (
              <p className="muted small">Nothing pending: what you mark “In progress” shows up here.</p>
            ) : (
              resume.slice(0, 8).map((p) => <TrackedRow key={p.id} page={p} />)
            )}
          </section>
          <section className="subject-section">
            <h3>Next exams to do</h3>
            {nextExams.length === 0 ? (
              <p className="muted small">
                {exams ? 'No exams to do: add some in the Exams folder.' : 'This subject has no Exams folder.'}
              </p>
            ) : (
              nextExams.map((p) => (
                <TrackedRow
                  key={p.id}
                  page={p}
                  action={
                    <button className="btn small" title="Open the exam and start the mock exam timer" onClick={() => simulate(p)}>
                      <Play size={13} /> Simulate
                    </button>
                  }
                />
              ))
            )}
          </section>
        </div>

        <section className="subject-settings">
          <span className="subject-setting">
            <Timer size={14} /> Mock exam length
            <input
              type="number"
              min={10}
              max={600}
              step={10}
              value={page.examMinutes ?? 120}
              onChange={(e) => ws.updatePage(page.id, { examMinutes: Math.max(1, Number(e.target.value) || 120) })}
            />
            minutes
          </span>
          <span className="subject-setting">
            Color
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                className={`color-dot ${c === color ? 'on' : ''}`}
                style={{ background: c }}
                title="Subject color"
                onClick={() => ws.updatePage(page.id, { color: c })}
              />
            ))}
          </span>
        </section>

        <h3 className="subject-notes-title">Notes on the subject</h3>
        {content ? (
          <NoteEditor
            key={page.id}
            pageId={page.id}
            initial={content.doc}
            initialHtml={content.html}
            variant="page"
            placeholder="Syllabus, exam rules, professor's office hours… or '/' for commands"
            onReady={(e) => (editorRef.current = e)}
            onChange={(doc, editor) => {
              updateContent(page.id, { doc, html: undefined })
              useWorkspace.getState().setSearchText(page.id, editor.getText({ blockSeparator: '\n' }))
            }}
          />
        ) : (
          <div className="page-loading" />
        )}
        <div className="page-tail" onClick={() => editorRef.current?.commands.focus('end')} />
      </div>
    </div>
  )
}

function FolderCard({ role, folder }: { role: FolderRole; folder: PageMeta | null }) {
  const pages = useWorkspace((s) => s.pages)
  const progress = useMemo(() => (folder ? progressOf(pages, folder.id) : null), [pages, folder])
  if (!folder || !progress) {
    return (
      <div className="stat-card is-missing">
        <span className="stat-label">{ROLE_LABEL[role]}</span>
        <span className="muted small">Folder not found</span>
      </div>
    )
  }
  return (
    <button className="stat-card is-link" {...pageLinkProps(folder.id)}>
      <span className="stat-label">
        <PageIcon page={folder} size={14} /> {pageTitle(folder)}
      </span>
      <span className="stat-big">
        {progress.done}
        <span className="stat-of">/{progress.total}</span>
        <span className="stat-unit">{role === 'exams' ? 'exams done' : 'completed'}</span>
      </span>
      <ProgressBar progress={progress} height={7} />
      <span className="stat-foot">
        {progress.doing ? `${progress.doing} in progress · ` : ''}
        {progress.todo} to do
      </span>
    </button>
  )
}

export function TrackedRow({ page, action, showPath }: { page: PageMeta; action?: React.ReactNode; showPath?: string }) {
  return (
    <div className="tracked-row" {...pageLinkProps(page.id)}>
      <StatusCheck page={page} size={16} />
      <PageIcon page={page} size={15} />
      <span className="tracked-title">
        {pageTitle(page)}
        {showPath && <span className="tracked-path"> · {showPath}</span>}
      </span>
      <span onClick={(e) => e.stopPropagation()} onAuxClick={(e) => e.stopPropagation()} className="tracked-actions">
        {action}
        <StatusPill page={page} />
      </span>
    </div>
  )
}

/** The subject's guided course: readiness and a link, or how to add one. */
function CourseCard({ subject }: { subject: PageMeta }) {
  const pages = useWorkspace((s) => s.pages)
  const course = coursePagesOf(pages, subject.id)[0]
  if (!course) {
    return (
      <button className="stat-card is-link course-card is-empty" onClick={() => void importPackInto(subject.id)}>
        <span className="stat-label">
          <Compass size={14} /> Guided course
        </span>
        <span className="muted small">Study plan, lessons, quizzes and mock exams up to the exam date.</span>
        <span className="course-card-cta">
          <Upload size={13} /> Import a course pack…
        </span>
      </button>
    )
  }
  return <CourseCardLinked page={course} />
}

function CourseCardLinked({ page }: { page: PageMeta }) {
  const content = useCourseContent(page.id)
  const data = content?.course
  const ready = data ? Math.round(readiness(data.pack, data.state) * 100) : null
  const learned = data ? data.pack.units.filter((u) => data.state.units[u.id]?.learned).length : 0
  return (
    <button className="stat-card is-link course-card" {...pageLinkProps(page.id)}>
      <span className="stat-label">
        <Compass size={14} /> {pageTitle(page)}
      </span>
      <span className="stat-big">
        {ready ?? '…'}
        <span className="stat-of">%</span>
        <span className="stat-unit">ready</span>
      </span>
      <div className="mastery-bar">
        <span style={{ width: `${ready ?? 0}%` }} />
      </div>
      <span className="stat-foot">{data ? `${learned}/${data.pack.units.length} units studied · open today's plan` : ''}</span>
    </button>
  )
}