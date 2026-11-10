import type { FolderRole, PageMeta, StudyStatus } from '@shared/types'

/**
 * Strumenti per lo studio: bollini di avanzamento, conteggi per cartella e
 * materia, conto alla rovescia verso l'esame.
 */

export const STATUSES: StudyStatus[] = ['todo', 'doing', 'done']

export const STATUS_LABEL: Record<StudyStatus, string> = {
  todo: 'Da fare',
  doing: 'Da finire',
  done: 'Fatto'
}

export const ROLE_LABEL: Record<FolderRole, string> = {
  theory: 'Teoria',
  exams: 'Esami'
}

export const SUBJECT_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#10b981', '#14b8a6', '#64748b']

/** Ordine "naturale": "Esame 2" prima di "Esame 10", senza badare a maiuscole e accenti. */
export const naturalCollator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' })

/** Pagine che contano per l'avanzamento (non le cartelle né le materie). */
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

/** Materia a cui appartiene la pagina (lei stessa, se è una materia). */
export function subjectOf(pages: Record<string, PageMeta>, id: string | null | undefined): PageMeta | null {
  let cur = id ? pages[id] : undefined
  while (cur) {
    if (cur.kind === 'subject') return cur
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return null
}

/** Cartella con ruolo (TEORIA/ESAMI) che contiene la pagina, se c'è. */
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

/** Conteggio dei bollini di tutte le pagine contenute (a qualsiasi profondità). */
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

/** Giorni che mancano a una data AAAA-MM-GG (negativo se è passata). */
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
  if (days > 1) return `Mancano ${days} giorni`
  if (days === 1) return 'Domani!'
  if (days === 0) return 'Oggi! In bocca al lupo'
  return `Esame passato da ${-days} ${days === -1 ? 'giorno' : 'giorni'}`
}

/** Urgenza per il colore del conto alla rovescia. */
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
  return new Date(y, m - 1, d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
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
 * Numeri presenti in un nome di file, in ordine crescente, per abbinare le
 * soluzioni agli esami: "Esame 2019-01-15" e "Soluzione 15_01_2019" danno
 * entrambi "1 15 2019", qualunque sia il formato della data.
 */
export function digitSignature(name: string): string {
  return (name.replace(/\.[^.]+$/, '').match(/\d+/g) ?? [])
    .map(Number)
    .sort((a, b) => a - b)
    .join(' ')
}
