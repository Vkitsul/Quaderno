import { create } from 'zustand'
import type { StudySession } from '@shared/types'
import { storage } from '@/lib/storage'

/**
 * Study sessions recorded by the timer, saved in the notebook folder
 * (stats/, one file per computer) to show study hours per subject and per
 * day.
 */

interface StatsState {
  loaded: boolean
  sessions: StudySession[]
  load(): Promise<void>
  add(session: StudySession): void
  /** Session recorded in another window (already saved). */
  receive(session: StudySession): void
}

export const useStats = create<StatsState>((set) => ({
  loaded: false,
  sessions: [],
  async load() {
    const data = (await storage.loadData('stats').catch(() => null)) as { sessions?: StudySession[] } | null
    set({ sessions: data?.sessions ?? [], loaded: true })
  },
  add(session) {
    if (session.minutes < 1) return
    set((s) => ({ sessions: [...s.sessions, session] }))
    void storage.appendSession(session).catch((err) => console.error('Session not saved', err))
  },
  receive(session) {
    set((s) => (s.sessions.some((x) => x.id === session.id) ? s : { sessions: [...s.sessions, session] }))
  }
}))

/** Start (Monday at 0:00) of the week containing `t`. */
export function weekStart(t = Date.now()): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return d.getTime()
}

export function minutesSince(sessions: StudySession[], since: number, subjectId?: string | null): number {
  let total = 0
  for (const s of sessions) {
    if (s.start < since) continue
    if (subjectId !== undefined && s.subjectId !== subjectId) continue
    total += s.minutes
  }
  return total
}

/** Study minutes for each of the last 7 days (oldest first). */
export function lastSevenDays(sessions: StudySession[], subjectId?: string | null): { day: Date; minutes: number }[] {
  const out: { day: Date; minutes: number }[] = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  for (let i = 6; i >= 0; i--) {
    const day = new Date(today)
    day.setDate(today.getDate() - i)
    const from = day.getTime()
    const to = from + 86_400_000
    let minutes = 0
    for (const s of sessions) {
      if (s.start >= from && s.start < to && (subjectId === undefined || s.subjectId === subjectId)) minutes += s.minutes
    }
    out.push({ day, minutes })
  }
  return out
}
