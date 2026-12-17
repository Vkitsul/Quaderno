import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { CourseData, SessionSettings } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { loadContent, onContentChanged, onContentUpdated, peekContent, updateContent } from '@/store/content'
import { useWorkspace } from '@/store/workspace'
import { coursePagesOf, linkSolutions } from '@/lib/course/pack'
import { parseDay, startOfDay } from '@/lib/course/planner'
import { buildSession, type Session } from '@/lib/course/session'

/** Today's date, refreshed when the day changes while the page stays open. */
export function useToday(): number {
  const [today, setToday] = useState(() => startOfDay())
  useEffect(() => {
    const t = setInterval(() => setToday(startOfDay()), 60_000)
    return () => clearInterval(t)
  }, [])
  return today
}

/** A guided course with the subject it belongs to. */
export interface SubjectCourse {
  subject: PageMeta
  page: PageMeta
  data: CourseData
}

/**
 * The guided courses of every subject and the one plan of those with an exam
 * ahead. `ready` is false while their contents are being read.
 */
export function useSession(): { ready: boolean; courses: SubjectCourse[]; session: Session | null } {
  const pages = useWorkspace((s) => s.pages)
  const today = useToday()
  const [tick, refresh] = useReducer((n: number) => n + 1, 0)
  // A page saved by another window leaves the cache for a moment: its last copy stays on screen.
  const last = useRef(new Map<string, CourseData | undefined>())

  const found = useMemo(
    () =>
      Object.values(pages)
        .filter((p) => p.kind === 'subject')
        // The next exam first; without a date, last.
        .sort((a, b) => (a.examDate || '9').localeCompare(b.examDate || '9') || a.order - b.order)
        .flatMap((subject) => {
          const page = coursePagesOf(pages, subject.id).sort((a, b) => a.order - b.order)[0]
          return page ? [{ subject, page }] : []
        }),
    [pages]
  )
  const ids = found.map((c) => c.page.id).join()

  useEffect(() => {
    let alive = true
    const mine = new Set(ids ? ids.split(',') : [])
    const load = (id: string): void => void loadContent(id).then(() => alive && refresh())
    mine.forEach(load)
    const offLocal = onContentUpdated((id) => mine.has(id) && refresh())
    const offRemote = onContentChanged((id) => mine.has(id) && load(id))
    return () => {
      alive = false
      offLocal()
      offRemote()
    }
  }, [ids])

  const state = useMemo(() => {
    let ready = true
    const courses: SubjectCourse[] = []
    for (const c of found) {
      const content = peekContent(c.page.id)
      if (content) last.current.set(c.page.id, content.course)
      else if (!last.current.has(c.page.id)) ready = false
      const data = last.current.get(c.page.id)
      if (data) courses.push({ ...c, data })
    }
    const ahead = courses.filter((c) => (parseDay(c.subject.examDate) ?? 0) >= today)
    const session = ready && ahead.length ? buildSession(ahead.map((c) => ({ id: c.page.id, examDate: c.subject.examDate, data: c.data }))) : null
    return { ready, courses, session }
  }, [found, tick, today])

  useEffect(() => {
    for (const c of state.courses) linkSolutions(c.subject.id, c.data.pack.materials)
  }, [state.courses])

  return state
}

/** Changes the study time of the session, in every course that shares it. */
export function saveSessionSettings(session: Session, patch: Partial<SessionSettings>): void {
  const next: SessionSettings = { ...session.settings, ...patch, at: Date.now() }
  for (const id of session.plans.keys()) {
    const course = peekContent(id)?.course
    if (!course) continue
    const settings = { ...course.state.settings, session: next }
    updateContent(id, { course: { ...course, state: { ...course.state, settings } } })
  }
}
