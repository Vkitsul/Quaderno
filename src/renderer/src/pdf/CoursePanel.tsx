import { useMemo } from 'react'
import { BookOpen, ClipboardCheck, Compass, GraduationCap, Timer, X } from 'lucide-react'
import type { CourseUnit, GlossaryEntry, PastExam } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { UNIT_STATUS_LABEL, exerciseBudget, exerciseSpent, startOfDay, unitState, unitStatus, unitTitle } from '@/lib/course/planner'
import { Md } from '@/course/Md'
import { openRef, openUnit, refText, type CourseLinks } from '@/course/links'
import { ExerciseClock, clock, toggleExercise, useTick } from '@/course/ExerciseClock'

/**
 * What the guided course knows about the PDF being read. For a book: the
 * units that explain the current page and the map of the whole file. For a
 * past exam: the topics of each exercise and where the worked solution is.
 */

/** Pages further than this from the last reference are not attributed to it. */
const MAX_SPAN = 8

export interface PdfCourseInfo {
  links: CourseLinks
  /** Key of this PDF among the pack's materials. */
  key: string
  exams: PastExam[]
  /** Distinct referenced pages, sorted, with what they explain. */
  map: { page: number; units: CourseUnit[]; terms: GlossaryEntry[] }[]
}

export function usePdfCourseInfo(links: CourseLinks | null, page: PageMeta): PdfCourseInfo | null {
  return useMemo(() => {
    if (!links) return null
    const key = Object.keys(links.materials).find((k) => links.materials[k].id === page.id)
    if (!key) return null
    const { pack } = links.data
    const byPage = new Map<number, { units: CourseUnit[]; terms: GlossaryEntry[] }>()
    const at = (p: number): { units: CourseUnit[]; terms: GlossaryEntry[] } => {
      let e = byPage.get(p)
      if (!e) byPage.set(p, (e = { units: [], terms: [] }))
      return e
    }
    for (const u of pack.units) {
      for (const r of u.refs) {
        if (r.material !== key || !r.page) continue
        const e = at(r.page)
        if (!e.units.includes(u)) e.units.push(u)
      }
    }
    for (const g of pack.glossary ?? []) {
      for (const r of g.refs ?? []) {
        if (r.material === key && r.page) at(r.page).terms.push(g)
      }
    }
    const map = [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([p, e]) => ({ page: p, ...e }))
    const exams = pack.exams.filter((e) => e.material === key)
    if (!map.length && !exams.length) return null
    return { links, key, exams, map }
  }, [links, page.id])
}

/** Index in the map of the section that contains the page, or -1. */
export function sectionOf(info: PdfCourseInfo, page: number): number {
  let found = -1
  for (let i = 0; i < info.map.length && info.map[i].page <= page; i++) found = i
  if (found >= 0 && page - info.map[found].page > MAX_SPAN) return -1
  return found
}

/** Units explained on this page (or in the section it belongs to). */
export function unitsOnPage(info: PdfCourseInfo, page: number): CourseUnit[] {
  const i = sectionOf(info, page)
  return i < 0 ? [] : info.map[i].units
}

export function CoursePanel({
  info,
  current,
  onPage,
  onClose
}: {
  info: PdfCourseInfo
  current: number
  onPage(p: number): void
  onClose(): void
}) {
  const { links } = info
  const today = startOfDay()
  const section = sectionOf(info, current)
  const here = section >= 0 ? info.map[section] : null

  const UnitCard = ({ u }: { u: CourseUnit }) => {
    const s = unitState(links.data.state, u.id)
    const status = unitStatus(s, today)
    return (
      <div className="cp-unit">
        <div className="cp-unit-head">
          <span className="cp-unit-title">{u.title}</span>
          <span className={`unit-status is-${status}`}>{UNIT_STATUS_LABEL[status]}</span>
        </div>
        <span className="cp-unit-summary">{u.summary}</span>
        <div className="cp-unit-actions">
          <button className="btn small primary" onClick={() => openUnit(links.coursePageId, u.id)}>
            <GraduationCap size={13} /> {s.learned ? 'Review and quiz' : 'Study the lesson'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="course-panel">
      <div className="cp-head">
        <Compass size={15} />
        <span>Guided course</span>
        <button className="icon-btn small" title="Close" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="cp-scroll">
        {info.exams.map((exam) => (
          <section key={exam.id} className="cp-section">
            <h4>
              <ClipboardCheck size={14} /> {exam.title}
            </h4>
            {exam.exercises.map((ex) => (
              <div key={ex.n} className="cp-ex">
                <div className="cp-ex-head">
                  <span className="exam-ex-n">Ex. {ex.n}</span>
                  <Md inline text={ex.title} />
                  <span className="muted small">{ex.points} pt</span>
                  <ExerciseClock coursePageId={links.coursePageId} data={links.data} exam={exam} n={ex.n} />
                </div>
                <div className="exam-ex-units">
                  {ex.units.map((u) => (
                    <button key={u} className="unit-chip" title="Open the lesson" onClick={() => openUnit(links.coursePageId, u)}>
                      {unitTitle(links.data.pack, u)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="cp-actions">
              {exam.solutionRef && (
                <button
                  className="btn small ref-btn"
                  disabled={!links.materials[exam.solutionRef.material]}
                  onClick={() => openRef(links.materials, exam.solutionRef!)}
                >
                  <BookOpen size={13} /> Worked solution: {refText(exam.solutionRef, links.materialLabels)}
                </button>
              )}
              <button className="btn small" onClick={() => useWorkspace.getState().openPage(links.coursePageId)}>
                <ClipboardCheck size={13} /> Record it as a mock exam
              </button>
            </div>
          </section>
        ))}

        {info.map.length > 0 && (
          <>
            <section className="cp-section">
              <h4>On page {current}</h4>
              {here ? (
                <>
                  {here.units.map((u) => (
                    <UnitCard key={u.id} u={u} />
                  ))}
                  {here.terms.length > 0 && (
                    <div className="cp-terms">
                      {here.terms.map((g) => (
                        <div key={g.term} className="cp-term">
                          <strong>{g.term}</strong>
                          <Md text={g.definition} className="gloss-def" />
                        </div>
                      ))}
                    </div>
                  )}
                  {here.page !== current && (
                    <button className="btn small" onClick={() => onPage(here.page)}>
                      Section starts at p. {here.page}
                    </button>
                  )}
                </>
              ) : (
                <p className="muted small">No unit of the course points to this page.</p>
              )}
            </section>

            <section className="cp-section">
              <h4>
                <BookOpen size={14} /> Map of this file
              </h4>
              <div className="cp-map">
                {info.map.map((m, i) => (
                  <button
                    key={m.page}
                    className={`cp-map-row ${i === section ? 'on' : ''}`}
                    onClick={() => onPage(m.page)}
                    title={`Go to page ${m.page}`}
                  >
                    <span className="cp-map-page">p. {m.page}</span>
                    <span className="cp-map-what">
                      {[...m.units.map((u) => u.title), ...m.terms.map((g) => g.term)].join(' · ')}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  )
}

/** Over an exam PDF while its mock exam is timed: the exercise being worked on, with its clock. */
export function RunningExercise({ info }: { info: PdfCourseInfo }) {
  const p = info.links.data.state.pendingExam
  const exam = p ? info.exams.find((e) => e.id === p.examId) : undefined
  const n = p?.current?.n
  const now = useTick(Boolean(n))
  if (!p || !exam || !n) return null
  const budget = exerciseBudget(info.links.data.pack, exam, n)
  const spent = exerciseSpent(p, n, now)
  return (
    <button
      className={`pdf-course-hint is-clock ${spent > budget * 60_000 ? 'is-over' : ''}`}
      title="Pause this exercise"
      onClick={() => toggleExercise(info.links.coursePageId, n)}
    >
      <Timer size={13} />
      <span>
        Ex. {n} · {clock(spent)} / ~{Math.round(budget)} min
      </span>
    </button>
  )
}
