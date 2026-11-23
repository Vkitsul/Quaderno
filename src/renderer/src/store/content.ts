import type { PageContent } from '@shared/types'
import { storage } from '@/lib/storage'

/**
 * Cache of page contents with delayed saving.
 *
 * The editor produces a change at every keystroke: the in-memory copy is
 * updated right away and written to disk only after a short pause. Changing
 * page or closing the window forces the pending writes.
 */

const cache = new Map<string, PageContent>()
const pending = new Map<string, ReturnType<typeof setTimeout>>()
const inflight = new Map<string, Promise<PageContent>>()
const SAVE_DELAY = 600

type SaveListener = (state: 'saving' | 'saved' | 'error') => void
const listeners = new Set<SaveListener>()

export function onSaveState(fn: SaveListener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit(state: 'saving' | 'saved' | 'error'): void {
  for (const fn of listeners) fn(state)
}

export async function loadContent(id: string): Promise<PageContent> {
  const hit = cache.get(id)
  if (hit) return hit
  const running = inflight.get(id)
  if (running) return running
  const p = storage
    .loadContent(id)
    .then((c) => {
      const content = c ?? { id }
      // Una scrittura arrivata mentre si leggeva vince sulla copia su disco.
      const current = cache.get(id) ?? content
      cache.set(id, current)
      return current
    })
    .finally(() => inflight.delete(id))
  inflight.set(id, p)
  return p
}

export function peekContent(id: string): PageContent | undefined {
  return cache.get(id)
}

async function write(id: string): Promise<void> {
  pending.delete(id)
  const content = cache.get(id)
  if (!content) return
  emit('saving')
  try {
    await storage.saveContent(id, content)
    if (pending.size === 0) emit('saved')
  } catch (err) {
    console.error('Save failed', err)
    emit('error')
  }
}

const updateListeners = new Set<(id: string) => void>()

/** Every change made in this window (needed by whoever shows the same page in another tab). */
export function onContentUpdated(fn: (id: string) => void): () => void {
  updateListeners.add(fn)
  return () => updateListeners.delete(fn)
}

/** Replaces (part of) the content and schedules the save. */
export function updateContent(id: string, patch: Partial<PageContent>, immediate = false): PageContent {
  const next: PageContent = { ...(cache.get(id) ?? { id }), ...patch, id }
  // `undefined` means "remove the field" (for example the initial HTML, already converted).
  for (const key of Object.keys(next) as (keyof PageContent)[]) {
    if (next[key] === undefined) delete next[key]
  }
  cache.set(id, next)
  for (const fn of updateListeners) fn(id)
  const t = pending.get(id)
  if (t) clearTimeout(t)
  if (immediate) {
    void write(id)
  } else {
    emit('saving')
    pending.set(id, setTimeout(() => void write(id), SAVE_DELAY))
  }
  return next
}

/**
 * Whoever holds changes not yet delivered (for example an editor waiting for
 * a pause in typing) registers here: before saving everything, they are asked for them.
 */
const flushers = new Set<() => void>()

export function registerFlusher(fn: () => void): () => void {
  flushers.add(fn)
  return () => flushers.delete(fn)
}

/** Writes everything pending right away. */
export async function flushAll(): Promise<void> {
  for (const fn of flushers) {
    try {
      fn()
    } catch (err) {
      console.error(err)
    }
  }
  const ids = [...pending.keys()]
  for (const id of ids) {
    clearTimeout(pending.get(id))
  }
  await Promise.all(ids.map((id) => write(id)))
}

// --- Changes made by another window ----------------------------------------------

const changeListeners = new Set<(id: string) => void>()

/** Tells whoever shows the page that its content changed elsewhere (it must be read again). */
export function onContentChanged(fn: (id: string) => void): () => void {
  changeListeners.add(fn)
  return () => changeListeners.delete(fn)
}

/**
 * Another window saved the page (for example the notes next to a PDF, also
 * open as a page): the in-memory copy is no longer valid. If there are
 * unwritten changes here, they win, being the most recent.
 */
export function contentChangedElsewhere(id: string): void {
  if (pending.has(id) || !cache.has(id)) return
  cache.delete(id)
  for (const fn of changeListeners) fn(id)
}

export function forgetContent(id: string): void {
  const t = pending.get(id)
  if (t) clearTimeout(t)
  pending.delete(id)
  cache.delete(id)
}
