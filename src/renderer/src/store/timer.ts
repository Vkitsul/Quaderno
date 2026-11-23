import { create } from 'zustand'
import { newId } from '@/lib/ids'
import { subjectOf } from '@/lib/study'
import { broadcast } from '@/lib/windows'
import { useStats } from './stats'
import { useWorkspace } from './workspace'

/**
 * Study timer.
 *
 * - Pomodoro: 25 minutes of study and 5 of break (15 every four pomodoros).
 * - Mock exam: countdown with the length of the real exam.
 * - Stopwatch: free time.
 *
 * Study time is recorded on the page open when the timer started and on its
 * subject, so hours per subject and per day can be seen.
 *
 * There is a single timer for all windows: it can be seen and controlled
 * from each of them. Only one window (the "leader", the last one that touched
 * it) fires the phases and records the time, so nothing is counted twice.
 */

export type TimerMode = 'pomodoro' | 'exam' | 'stopwatch'

const POMODORO_WORK = 25 * 60_000
const POMODORO_BREAK = 5 * 60_000
const POMODORO_LONG_BREAK = 15 * 60_000

export interface TimerReview {
  pageId: string
  minutes: number
  /** Time ran out (true) or the mock exam was stopped earlier (false). */
  timeUp: boolean
}

interface TimerState {
  mode: TimerMode | null
  phase: 'work' | 'break'
  running: boolean
  /** Start of the current phase, for the recorded sessions. */
  phaseStartedAt: number
  /** When it last started again (null if paused). */
  segmentStart: number | null
  /** Time of the current phase accumulated before `segmentStart`. */
  elapsedMs: number
  /** Length of the phase (countdown) or null (stopwatch). */
  durationMs: number | null
  pageId: string | null
  subjectId: string | null
  pomodoros: number
  /** After a mock exam: ask how it went. */
  review: TimerReview | null
  /** Window that leads the timer (null = this one, in the web version). */
  leader: number | null

  start(mode: TimerMode, opts?: { minutes?: number; pageId?: string | null }): void
  pause(): void
  resume(): void
  stop(): void
  tick(): void
  closeReview(): void
  /** State arrived from another window. */
  receive(state: Record<string, unknown>): void
  /**
   * When the window closes: if it is the last one the time is recorded,
   * otherwise the lead passes to another window and the timer continues there.
   */
  windowClosing(last: boolean): void
}

/** Timer fields shared between windows. */
const SHARED_KEYS = [
  'mode',
  'phase',
  'running',
  'phaseStartedAt',
  'segmentStart',
  'elapsedMs',
  'durationMs',
  'pageId',
  'subjectId',
  'pomodoros',
  'review',
  'leader'
] as const

const myWindow = (): number => useWorkspace.getState().windowId

/** This window leads the timer. */
function leading(s: Pick<TimerState, 'leader'>): boolean {
  return s.leader === null || s.leader === myWindow()
}

function publish(): void {
  const s = useTimer.getState()
  const state: Record<string, unknown> = {}
  for (const key of SHARED_KEYS) state[key] = s[key]
  broadcast({ type: 'timer', state })
}

export function phaseElapsed(s: Pick<TimerState, 'elapsedMs' | 'segmentStart'>, now = Date.now()): number {
  return s.elapsedMs + (s.segmentStart ? now - s.segmentStart : 0)
}

// --- Notices ------------------------------------------------------------------------

let audio: AudioContext | null = null

/** Three short notes: audible without being annoying. */
export function chime(): void {
  try {
    audio ??= new AudioContext()
    const ctx = audio
    const notes = [880, 1108.7, 1318.5]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t = ctx.currentTime + i * 0.18
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.4)
    })
  } catch {
    // Audio not available: the on-screen notice remains.
  }
}

function notify(title: string, body: string): void {
  chime()
  try {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') new Notification(title, { body, silent: true })
  } catch {
    // System notifications are a bonus.
  }
}

/** Records study time on the page and in the statistics. */
function logWork(ms: number, startedAt: number, mode: TimerMode, pageId: string | null, subjectId: string | null): number {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 1) return 0
  useStats.getState().add({ id: newId(), pageId, subjectId, mode, start: startedAt, minutes })
  const ws = useWorkspace.getState()
  const page = pageId ? ws.pages[pageId] : undefined
  if (page) ws.updatePage(page.id, { timeSpent: (page.timeSpent ?? 0) + minutes })
  return minutes
}

export const useTimer = create<TimerState>((set, get) => ({
  mode: null,
  phase: 'work',
  running: false,
  phaseStartedAt: 0,
  segmentStart: null,
  elapsedMs: 0,
  durationMs: null,
  pageId: null,
  subjectId: null,
  pomodoros: 0,
  review: null,
  leader: null,

  start(mode, opts = {}) {
    if (get().mode) get().stop()
    const ws = useWorkspace.getState()
    const pageId = opts.pageId !== undefined ? opts.pageId : ws.activeId
    const page = pageId ? ws.pages[pageId] : undefined
    const subject = subjectOf(ws.pages, pageId)
    const now = Date.now()
    let durationMs: number | null = null
    if (mode === 'pomodoro') durationMs = POMODORO_WORK
    if (mode === 'exam') durationMs = Math.max(1, opts.minutes ?? subject?.examMinutes ?? 120) * 60_000
    // Starting the mock exam moves the exam to "In progress".
    if (mode === 'exam' && page?.status === 'todo') ws.setStatus(page.id, 'doing')
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined)
    }
    set({
      mode,
      phase: 'work',
      running: true,
      phaseStartedAt: now,
      segmentStart: now,
      elapsedMs: 0,
      durationMs,
      pageId: page ? page.id : null,
      subjectId: subject?.id ?? null,
      pomodoros: 0,
      review: null,
      leader: myWindow() || null
    })
    publish()
  },

  pause() {
    const s = get()
    if (!s.mode || !s.running) return
    set({ running: false, elapsedMs: phaseElapsed(s), segmentStart: null, leader: myWindow() || null })
    publish()
  },

  resume() {
    const s = get()
    if (!s.mode || s.running) return
    set({ running: true, segmentStart: Date.now(), leader: myWindow() || null })
    publish()
  },

  stop() {
    const s = get()
    if (!s.mode) return
    const elapsed = phaseElapsed(s)
    const minutes = s.phase === 'work' ? logWork(elapsed, s.phaseStartedAt, s.mode, s.pageId, s.subjectId) : 0
    const review =
      s.mode === 'exam' && s.pageId ? { pageId: s.pageId, minutes: Math.max(minutes, Math.round(elapsed / 60_000)), timeUp: false } : null
    set({ mode: null, running: false, segmentStart: null, elapsedMs: 0, durationMs: null, review, leader: myWindow() || null })
    publish()
  },

  tick() {
    const s = get()
    if (!s.mode || !s.running || s.durationMs === null || !leading(s)) return
    const elapsed = phaseElapsed(s)
    if (elapsed < s.durationMs) return
    const now = Date.now()
    if (s.mode === 'exam') {
      const minutes = logWork(s.durationMs, s.phaseStartedAt, 'exam', s.pageId, s.subjectId)
      notify('Time is up', 'The mock exam is over: put down your pen!')
      set({
        mode: null,
        running: false,
        segmentStart: null,
        elapsedMs: 0,
        durationMs: null,
        review: s.pageId ? { pageId: s.pageId, minutes, timeUp: true } : null
      })
      publish()
      return
    }
    // Pomodoro: study and break alternate.
    if (s.phase === 'work') {
      logWork(s.durationMs, s.phaseStartedAt, 'pomodoro', s.pageId, s.subjectId)
      const pomodoros = s.pomodoros + 1
      const long = pomodoros % 4 === 0
      notify('Pomodoro complete', long ? 'Great work: long 15-minute break.' : 'Take a 5-minute break.')
      set({
        phase: 'break',
        pomodoros,
        phaseStartedAt: now,
        segmentStart: now,
        elapsedMs: 0,
        durationMs: long ? POMODORO_LONG_BREAK : POMODORO_BREAK
      })
    } else {
      notify('Break is over', 'Back to it: another 25 minutes of study.')
      set({ phase: 'work', phaseStartedAt: now, segmentStart: now, elapsedMs: 0, durationMs: POMODORO_WORK })
    }
    publish()
  },

  closeReview() {
    if (!get().review) return
    set({ review: null })
    publish()
  },

  receive(state) {
    const patch: Partial<TimerState> = {}
    for (const key of SHARED_KEYS) if (key in state) (patch as Record<string, unknown>)[key] = state[key]
    set(patch)
  },

  windowClosing(last) {
    const s = get()
    if (!s.mode || !leading(s)) return
    if (last) {
      s.stop()
      return
    }
    const other = useWorkspace.getState().windows.find((w) => w !== myWindow())
    if (other === undefined) {
      s.stop()
      return
    }
    set({ leader: other })
    publish()
  }
}))
