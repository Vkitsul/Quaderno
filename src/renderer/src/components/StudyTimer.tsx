import { useEffect, useRef, useState } from 'react'
import { Coffee, Pause, Play, Square, Timer, Watch, GraduationCap, CheckCircle2 } from 'lucide-react'
import { phaseElapsed, useTimer, type TimerMode } from '@/store/timer'
import { minutesSince, useStats, weekStart } from '@/store/stats'
import { pageTitle, useWorkspace } from '@/store/workspace'
import { formatMinutes, subjectOf } from '@/lib/study'
import { Popover } from './Popover'

/**
 * Timer nella barra in alto: da fermo è un'icona; in funzione mostra il tempo
 * (che scende per Pomodoro e simulazione, sale per il cronometro). Finita una
 * simulazione d'esame chiede com'è andata e aggiorna il bollino.
 */

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

const MODE_LABEL: Record<TimerMode, string> = {
  pomodoro: 'Pomodoro',
  exam: 'Simulazione d’esame',
  stopwatch: 'Cronometro'
}

export function StudyTimer() {
  const t = useTimer()
  const [open, setOpen] = useState(false)
  const [, force] = useState(0)
  const btnRef = useRef<HTMLButtonElement>(null)

  // Un battito al secondo mentre il timer è attivo.
  useEffect(() => {
    if (!t.mode) return
    const id = setInterval(() => {
      useTimer.getState().tick()
      force((n) => n + 1)
    }, 1000)
    return () => clearInterval(id)
  }, [t.mode])

  // A fine simulazione si apre da sola la domanda "com'è andata?".
  useEffect(() => {
    if (t.review) setOpen(true)
  }, [t.review])

  const elapsed = phaseElapsed(t)
  const shown = t.durationMs !== null ? t.durationMs - elapsed : elapsed
  const urgent = t.mode === 'exam' && t.durationMs !== null && t.durationMs - elapsed < 10 * 60_000

  return (
    <>
      {t.mode ? (
        <button
          ref={btnRef}
          className={`timer-pill is-${t.mode} is-${t.phase} ${t.running ? '' : 'is-paused'} ${urgent ? 'is-urgent' : ''}`}
          onClick={() => setOpen(!open)}
          title={MODE_LABEL[t.mode]}
        >
          {t.phase === 'break' ? <Coffee size={14} /> : t.mode === 'exam' ? <GraduationCap size={14} /> : <Timer size={14} />}
          <span className="timer-clock">{clock(shown)}</span>
          {!t.running && <Pause size={12} />}
        </button>
      ) : (
        <button
          ref={btnRef}
          className={`icon-btn ${open ? 'on' : ''}`}
          title="Timer di studio (Pomodoro, simulazione d’esame)"
          onClick={() => setOpen(!open)}
        >
          <Timer size={16} />
        </button>
      )}
      {open && btnRef.current && (
        <Popover
          anchor={btnRef.current.getBoundingClientRect()}
          onClose={() => {
            setOpen(false)
            // Passando a un'altra finestra la domanda resta lì, pronta per una risposta.
            if (useTimer.getState().review && document.hasFocus()) useTimer.getState().closeReview()
          }}
          ignore={[btnRef.current]}
          className="timer-popover"
        >
          {t.review ? (
            <Review onDone={() => setOpen(false)} />
          ) : t.mode ? (
            <Running onStopped={() => !useTimer.getState().review && setOpen(false)} />
          ) : (
            <Start onStarted={() => setOpen(false)} />
          )}
        </Popover>
      )}
    </>
  )
}

function Start({ onStarted }: { onStarted(): void }) {
  const ws = useWorkspace()
  const sessions = useStats((s) => s.sessions)
  const page = ws.activeId ? ws.pages[ws.activeId] : undefined
  const subject = subjectOf(ws.pages, ws.activeId)
  const [minutes, setMinutes] = useState(subject?.examMinutes ?? 120)
  const week = minutesSince(sessions, weekStart())

  const go = (mode: TimerMode): void => {
    useTimer.getState().start(mode, { minutes })
    onStarted()
  }

  return (
    <div className="timer-start">
      <div className="timer-target">
        {page ? (
          <>
            Il tempo si registra su <strong>{pageTitle(page)}</strong>
            {subject && subject.id !== page.id ? <> ({pageTitle(subject)})</> : null}
          </>
        ) : (
          'Apri una pagina per registrare il tempo su di essa e sulla sua materia.'
        )}
      </div>
      <button className="timer-option" onClick={() => go('pomodoro')}>
        <Timer size={18} />
        <span>
          <strong>Pomodoro</strong>
          <small>25 minuti di studio, poi 5 di pausa</small>
        </span>
      </button>
      <div className="timer-option is-exam">
        <GraduationCap size={18} />
        <span>
          <strong>Simulazione d’esame</strong>
          <small>
            conto alla rovescia di{' '}
            <input
              type="number"
              min={5}
              max={600}
              step={5}
              value={minutes}
              onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 120))}
            />{' '}
            minuti
          </small>
        </span>
        <button className="btn small primary" onClick={() => go('exam')}>
          <Play size={13} /> Via
        </button>
      </div>
      <button className="timer-option" onClick={() => go('stopwatch')}>
        <Watch size={18} />
        <span>
          <strong>Cronometro</strong>
          <small>tempo libero, lo fermi tu</small>
        </span>
      </button>
      <div className="timer-week">Questa settimana hai studiato {formatMinutes(week) || '0 min'}</div>
    </div>
  )
}

function Running({ onStopped }: { onStopped(): void }) {
  const t = useTimer()
  const pages = useWorkspace((s) => s.pages)
  const page = t.pageId ? pages[t.pageId] : undefined
  return (
    <div className="timer-running">
      <div className="timer-running-mode">
        {MODE_LABEL[t.mode!]}
        {t.mode === 'pomodoro' && <span className="muted"> · {t.phase === 'work' ? 'studio' : 'pausa'} · {t.pomodoros} completati</span>}
      </div>
      {page && <div className="timer-target">su {pageTitle(page)}</div>}
      <div className="timer-controls">
        {t.running ? (
          <button className="btn" onClick={() => useTimer.getState().pause()}>
            <Pause size={14} /> Pausa
          </button>
        ) : (
          <button className="btn" onClick={() => useTimer.getState().resume()}>
            <Play size={14} /> Riprendi
          </button>
        )}
        <button
          className="btn danger"
          onClick={() => {
            useTimer.getState().stop()
            onStopped()
          }}
        >
          <Square size={14} /> {t.mode === 'exam' ? 'Consegna' : 'Termina'}
        </button>
      </div>
    </div>
  )
}

function Review({ onDone }: { onDone(): void }) {
  const review = useTimer((s) => s.review)!
  const page = useWorkspace((s) => s.pages[review.pageId])
  const [score, setScore] = useState(page?.score ?? '')
  if (!page) return null
  const finish = (status: 'done' | 'doing' | null): void => {
    const ws = useWorkspace.getState()
    if (status) ws.setStatus(page.id, status)
    if (score.trim() !== (page.score ?? '')) ws.updatePage(page.id, { score: score.trim() })
    useTimer.getState().closeReview()
    onDone()
  }
  return (
    <div className="timer-review">
      <div className="timer-review-title">
        <CheckCircle2 size={18} /> {review.timeUp ? 'Tempo scaduto!' : 'Simulazione consegnata'}
      </div>
      <p className="muted small">
        {pageTitle(page)} · {formatMinutes(review.minutes) || 'meno di un minuto'}
      </p>
      <label className="timer-score">
        Punteggio
        <input value={score} placeholder="es. 24/30" onChange={(e) => setScore(e.target.value)} autoFocus />
      </label>
      <div className="timer-controls">
        <button className="btn primary" onClick={() => finish('done')}>
          Fatto
        </button>
        <button className="btn" onClick={() => finish('doing')}>
          Da finire
        </button>
        <button className="btn" onClick={() => finish(null)}>
          Lascia com’è
        </button>
      </div>
    </div>
  )
}
