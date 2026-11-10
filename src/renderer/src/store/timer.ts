import { create } from 'zustand'
import { newId } from '@/lib/ids'
import { subjectOf } from '@/lib/study'
import { broadcast } from '@/lib/windows'
import { useStats } from './stats'
import { useWorkspace } from './workspace'

/**
 * Timer di studio.
 *
 * - Pomodoro: 25 minuti di studio e 5 di pausa (15 ogni quattro pomodori).
 * - Simulazione d'esame: conto alla rovescia con la durata dell'esame vero.
 * - Cronometro: tempo libero.
 *
 * Il tempo di studio si registra sulla pagina aperta quando si è partiti e
 * sulla sua materia, così si vedono le ore per materia e per giorno.
 *
 * Il timer è uno solo per tutte le finestre: lo si vede e lo si comanda da
 * ognuna. Una sola finestra però (la "guida", quella che l'ha toccato per
 * ultima) fa scattare le fasi e registra il tempo, così niente viene contato due volte.
 */

export type TimerMode = 'pomodoro' | 'exam' | 'stopwatch'

const POMODORO_WORK = 25 * 60_000
const POMODORO_BREAK = 5 * 60_000
const POMODORO_LONG_BREAK = 15 * 60_000

export interface TimerReview {
  pageId: string
  minutes: number
  /** Il tempo è finito (true) o si è fermata la simulazione prima (false). */
  timeUp: boolean
}

interface TimerState {
  mode: TimerMode | null
  phase: 'work' | 'break'
  running: boolean
  /** Inizio della fase corrente, per le sessioni registrate. */
  phaseStartedAt: number
  /** Quando è ripartito l'ultima volta (null se in pausa). */
  segmentStart: number | null
  /** Tempo della fase corrente accumulato prima di `segmentStart`. */
  elapsedMs: number
  /** Durata della fase (conto alla rovescia) o null (cronometro). */
  durationMs: number | null
  pageId: string | null
  subjectId: string | null
  pomodoros: number
  /** Dopo una simulazione d'esame: si chiede com'è andata. */
  review: TimerReview | null
  /** Finestra che guida il timer (null = questa, nella versione web). */
  leader: number | null

  start(mode: TimerMode, opts?: { minutes?: number; pageId?: string | null }): void
  pause(): void
  resume(): void
  stop(): void
  tick(): void
  closeReview(): void
  /** Stato arrivato da un'altra finestra. */
  receive(state: Record<string, unknown>): void
  /**
   * Chiudendo la finestra: se è l'ultima il tempo si registra, altrimenti la
   * guida passa a un'altra finestra e il timer continua lì.
   */
  windowClosing(last: boolean): void
}

/** Campi del timer condivisi fra le finestre. */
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

/** Questa finestra guida il timer. */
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

// --- Avvisi ------------------------------------------------------------------------

let audio: AudioContext | null = null

/** Tre note brevi: si sentono senza essere fastidiose. */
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
    // Audio non disponibile: resta l'avviso a schermo.
  }
}

function notify(title: string, body: string): void {
  chime()
  try {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') new Notification(title, { body, silent: true })
  } catch {
    // Le notifiche di sistema sono un di più.
  }
}

/** Registra del tempo di studio sulla pagina e fra le statistiche. */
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
    // Iniziando la simulazione, l'esame passa a "Da finire".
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
      notify('Tempo scaduto', 'La simulazione d’esame è finita: posa la penna!')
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
    // Pomodoro: si alternano studio e pausa.
    if (s.phase === 'work') {
      logWork(s.durationMs, s.phaseStartedAt, 'pomodoro', s.pageId, s.subjectId)
      const pomodoros = s.pomodoros + 1
      const long = pomodoros % 4 === 0
      notify('Pomodoro completato', long ? 'Ottimo lavoro: pausa lunga di 15 minuti.' : 'Fai una pausa di 5 minuti.')
      set({
        phase: 'break',
        pomodoros,
        phaseStartedAt: now,
        segmentStart: now,
        elapsedMs: 0,
        durationMs: long ? POMODORO_LONG_BREAK : POMODORO_BREAK
      })
    } else {
      notify('Fine della pausa', 'Si riparte: altri 25 minuti di studio.')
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
