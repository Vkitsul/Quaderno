import { useEffect, useRef, useState } from 'react'
import { Coffee, Pause, Play, Square, Timer, Watch, GraduationCap, CheckCircle2 } from 'lucide-react'
import { phaseElapsed, useTimer, type TimerMode } from '@/store/timer'
import { minutesSince, useStats, weekStart } from '@/store/stats'
import { pageTitle, useWorkspace } from '@/store/workspace'
import { formatMinutes, subjectOf } from '@/lib/study'
import { Popover } from './Popover'

/**
 * Timer in the top bar: when stopped it is an icon; when running it shows the
 * time (counting down for Pomodoro and mock exam, up for the stopwatch). After
 * a mock exam it asks how it went and updates the status.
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
  exam: 'Mock exam',
  stopwatch: 'Stopwatch'
}

export function StudyTimer() {
  const t = useTimer()
  const [open, setOpen] = useState(false)
  const [, force] = useState(0)
  const btnRef = useRef<HTMLButtonElement>(null)

  // One beat per second while the timer is active.
  useEffect(() => {
    if (!t.mode) return
    const id = setInterval(() => {
      useTimer.getState().tick()
      force((n) => n + 1)
    }, 1000)
    return () => clearInterval(id)
  }, [t.mode])

  // At the end of a mock exam the "how did it go?" question opens by itself.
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
          title="Study timer (Pomodoro, mock exam)"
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
            // Switching to another window the question stays there, ready for an answer.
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
            Time is recorded on <strong>{pageTitle(page)}</strong>
            {subject && subject.id !== page.id ? <> ({pageTitle(subject)})</> : null}
          </>
        ) : (
          'Open a page to record the time on it and on its subject.'
        )}
      </div>
      <button className="timer-option" onClick={() => go('pomodoro')}>
        <Timer size={18} />
        <span>
          <strong>Pomodoro</strong>
          <small>25 minutes of study, then a 5-minute break</small>
        </span>
      </button>
      <div className="timer-option is-exam">
        <GraduationCap size={18} />
        <span>
          <strong>Mock exam</strong>
          <small>
            countdown of{' '}
            <input
              type="number"
              min={5}
              max={600}
              step={5}
              value={minutes}
              onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 120))}
            />{' '}
            minutes
          </small>
        </span>
        <button className="btn small primary" onClick={() => go('exam')}>
          <Play size={13} /> Start
        </button>
      </div>
      <button className="timer-option" onClick={() => go('stopwatch')}>
        <Watch size={18} />
        <span>
          <strong>Stopwatch</strong>
          <small>free time, you stop it</small>
        </span>
      </button>
      <div className="timer-week">This week you studied {formatMinutes(week) || '0 min'}</div>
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
        {t.mode === 'pomodoro' && <span className="muted"> · {t.phase === 'work' ? 'study' : 'break'} · {t.pomodoros} completed</span>}
      </div>
      {page && <div className="timer-target">on {pageTitle(page)}</div>}
      <div className="timer-controls">
        {t.running ? (
          <button className="btn" onClick={() => useTimer.getState().pause()}>
            <Pause size={14} /> Pause
          </button>
        ) : (
          <button className="btn" onClick={() => useTimer.getState().resume()}>
            <Play size={14} /> Resume
          </button>
        )}
        <button
          className="btn danger"
          onClick={() => {
            useTimer.getState().stop()
            onStopped()
          }}
        >
          <Square size={14} /> {t.mode === 'exam' ? 'Hand in' : 'Finish'}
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
        <CheckCircle2 size={18} /> {review.timeUp ? 'Time is up!' : 'Mock exam handed in'}
      </div>
      <p className="muted small">
        {pageTitle(page)} · {formatMinutes(review.minutes) || 'less than a minute'}
      </p>
      <label className="timer-score">
        Score
        <input value={score} placeholder="e.g. 24/30" onChange={(e) => setScore(e.target.value)} autoFocus />
      </label>
      <div className="timer-controls">
        <button className="btn primary" onClick={() => finish('done')}>
          Done
        </button>
        <button className="btn" onClick={() => finish('doing')}>
          In progress
        </button>
        <button className="btn" onClick={() => finish(null)}>
          Leave as is
        </button>
      </div>
    </div>
  )
}
