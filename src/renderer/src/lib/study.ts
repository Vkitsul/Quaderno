import type { FolderRole, PageMeta, StudyStatus } from '@shared/types'

/**
 * Study tools: progress statuses, counts per folder and subject, countdown to
 * the exam.
 */

export const STATUSES: StudyStatus[] = ['todo', 'doing', 'done']

export const STATUS_LABEL: Record<StudyStatus, string> = {
  todo: 'To do',
  doing: 'In progress',
  done: 'Done'
}

export const ROLE_LABEL: Record<FolderRole, string> = {
  theory: 'Theory',
  exams: 'Exams'
}

export const SUBJECT_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#10b981', '#14b8a6', '#64748b']

/** "Natural" order: "Exam 2" before "Exam 10", ignoring case and accents. */
export const naturalCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Pages that count for progress (not folders or subjects). */
export function isTrackable(p: PageMeta): boolean {
  return p.kind === 'note' || p.kind === 'pdf' || p.kind === 'canvas'
}

export function isTrashedDeep(pages: Record<string, PageMeta>, id: string): boolean {
  let cur: PageMeta | undefined = pages[id]
  while (cur) {
    if (cur.trashedAt) return true
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return false
}

/** Subject the page belongs to (itself, if it is a subject). */
export function subjectOf(pages: Record<string, PageMeta>, id: string | null | undefined): PageMeta | null {
  let cur = id ? pages[id] : undefined
  while (cur) {
    if (cur.kind === 'subject') return cur
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return null
}

/** Folder with a role (THEORY/EXAMS) that contains the page, if any. */
export function roleFolderOf(pages: Record<string, PageMeta>, id: string | null | undefined): PageMeta | null {
  let cur = id ? pages[id] : undefined
  while (cur) {
    if (cur.kind === 'folder' && cur.folderRole) return cur
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return null
}

export function roleFolder(pages: Record<string, PageMeta>, subjectId: string, role: FolderRole): PageMeta | null {
  return (
    Object.values(pages).find((p) => p.parentId === subjectId && p.folderRole === role && !p.trashedAt) ?? null
  )
}

export interface Progress {
  todo: number
  doing: number
  done: number
  total: number
}

export const EMPTY_PROGRESS: Progress = { todo: 0, doing: 0, done: 0, total: 0 }

/** Count of the statuses of all contained pages (at any depth). */
export function progressOf(pages: Record<string, PageMeta>, rootId: string): Progress {
  const byParent = new Map<string, PageMeta[]>()
  for (const p of Object.values(pages)) {
    if (!p.parentId || p.trashedAt) continue
    const list = byParent.get(p.parentId)
    if (list) list.push(p)
    else byParent.set(p.parentId, [p])
  }
  const out: Progress = { todo: 0, doing: 0, done: 0, total: 0 }
  const walk = (id: string): void => {
    for (const c of byParent.get(id) ?? []) {
      if (isTrackable(c) && c.status) {
        out[c.status]++
        out.total++
      }
      walk(c.id)
    }
  }
  walk(rootId)
  return out
}

export function percent(p: Progress): number {
  return p.total ? Math.round((p.done / p.total) * 100) : 0
}

/** Days left until a YYYY-MM-DD date (negative if it has passed). */
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return null
  const target = new Date(y, m - 1, d)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

export function countdownText(date: string | null | undefined): string | null {
  const days = daysUntil(date)
  if (days === null) return null
  if (days > 1) return `${days} days to go`
  if (days === 1) return 'Tomorrow!'
  if (days === 0) return 'Today! Good luck'
  return `Exam was ${-days} ${days === -1 ? 'day' : 'days'} ago`
}

/** Urgency, for the color of the countdown. */
export function countdownLevel(date: string | null | undefined): 'far' | 'near' | 'close' | 'past' | null {
  const days = daysUntil(date)
  if (days === null) return null
  if (days < 0) return 'past'
  if (days <= 7) return 'close'
  if (days <= 21) return 'near'
  return 'far'
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return ''
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function formatMinutes(min: number | undefined | null): string {
  const m = Math.round(min ?? 0)
  if (m <= 0) return ''
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

/**
 * Numbers in a file name, in ascending order, to match solutions to exams:
 * "Exam 2019-01-15" and "Solution 15_01_2019" both give "1 15 2019",
 * whatever the date format.
 */
export function digitSignature(name: string): string {
  return (name.replace(/\.[^.]+$/, '').match(/\d+/g) ?? [])
    .map(Number)
    .sort((a, b) => a - b)
    .join(' ')
}
