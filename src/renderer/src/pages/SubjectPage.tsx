import { useMemo, useRef } from 'react'
import { pageLinkProps } from '@/lib/pageLinks'
import type { Editor } from '@tiptap/react'
import { CalendarDays, Clock, Play, Timer } from 'lucide-react'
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
 * Pagina di una materia: quanto manca all'esame, a che punto sono teoria ed
 * esami, quanto si è studiato questa settimana, cosa c'è da riprendere, e in
 * fondo gli appunti liberi sulla materia (programma, regole d'esame, …).
 */
export function SubjectPage({ page }: { page: PageMeta }) {
  const pages = useWorkspace((s) => s.pages)
  const sessions = useStats((s) => s.sessions)
  const content = usePageContent(page.id)
  const editorRef = useRef<Editor | null>(null)
  const ws = useWorkspace.getState()

  const theory = roleFolder(pages, page.id, 'theory')
  const exams = roleFolder(pages, page.id, 'exams')

  /** Tutte le pagine con bollino dentro la materia. */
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
              <CalendarDays size={14} /> Esame
            </span>
            <span className="stat-big">{countdownText(page.examDate) ?? 'Data da decidere'}</span>
            <input
              type="date"
              className="exam-date-input"
              value={page.examDate ?? ''}
              onChange={(e) => ws.updatePage(page.id, { examDate: e.target.value || null })}
              title={page.examDate ? formatDate(page.examDate) : 'Imposta la data dell’esame'}
            />
          </div>
          <FolderCard role="exams" folder={exams} />
          <FolderCard role="theory" folder={theory} />
          <div className="stat-card">
            <span className="stat-label">
              <Clock size={14} /> Studio questa settimana
            </span>
            <span className="stat-big">{formatMinutes(week) || '0 min'}</span>
            <div className="mini-bars" title="Ultimi 7 giorni">
              {days.map((d) => (
                <span
                  key={d.day.getTime()}
                  className="mini-bar"
                  style={{ height: `${Math.max(4, (d.minutes / maxDay) * 100)}%` }}
                  title={`${d.day.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' })}: ${formatMinutes(d.minutes) || 'niente'}`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="subject-columns">
          <section className="subject-section">
            <h3>Da riprendere</h3>
            {resume.length === 0 ? (
              <p className="muted small">Niente in sospeso: quello che segni “Da finire” compare qui.</p>
            ) : (
              resume.slice(0, 8).map((p) => <TrackedRow key={p.id} page={p} />)
            )}
          </section>
          <section className="subject-section">
            <h3>Prossimi esami da fare</h3>
            {nextExams.length === 0 ? (
              <p className="muted small">
                {exams ? 'Nessun esame da fare: aggiungine nella cartella Esami.' : 'Questa materia non ha la cartella Esami.'}
              </p>
            ) : (
              nextExams.map((p) => (
                <TrackedRow
                  key={p.id}
                  page={p}
                  action={
                    <button className="btn small" title="Apri l'esame e avvia il timer della simulazione" onClick={() => simulate(p)}>
                      <Play size={13} /> Simula
                    </button>
                  }
                />
              ))
            )}
          </section>
        </div>

        <section className="subject-settings">
          <span className="subject-setting">
            <Timer size={14} /> Durata della simulazione
            <input
              type="number"
              min={10}
              max={600}
              step={10}
              value={page.examMinutes ?? 120}
              onChange={(e) => ws.updatePage(page.id, { examMinutes: Math.max(1, Number(e.target.value) || 120) })}
            />
            minuti
          </span>
          <span className="subject-setting">
            Colore
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                className={`color-dot ${c === color ? 'on' : ''}`}
                style={{ background: c }}
                title="Colore della materia"
                onClick={() => ws.updatePage(page.id, { color: c })}
              />
            ))}
          </span>
        </section>

        <h3 className="subject-notes-title">Appunti sulla materia</h3>
        {content ? (
          <NoteEditor
            key={page.id}
            pageId={page.id}
            initial={content.doc}
            initialHtml={content.html}
            variant="page"
            placeholder="Programma, regole dell'esame, ricevimento del professore… o '/' per i comandi"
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
        <span className="muted small">Cartella non trovata</span>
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
        <span className="stat-unit">{role === 'exams' ? 'esami fatti' : 'completati'}</span>
      </span>
      <ProgressBar progress={progress} height={7} />
      <span className="stat-foot">
        {progress.doing ? `${progress.doing} da finire · ` : ''}
        {progress.todo} da fare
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
