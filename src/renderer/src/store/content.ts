import type { PageContent } from '@shared/types'
import { storage } from '@/lib/storage'

/**
 * Cache dei contenuti delle pagine con salvataggio ritardato.
 *
 * L'editor produce una modifica a ogni tasto: si aggiorna subito la copia in
 * memoria e si scrive su disco solo dopo una breve pausa. Cambiando pagina o
 * chiudendo la finestra si forza la scrittura di quanto è in sospeso.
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
    console.error('Salvataggio non riuscito', err)
    emit('error')
  }
}

const updateListeners = new Set<(id: string) => void>()

/** Ogni modifica fatta in questa finestra (serve a chi mostra la stessa pagina in un'altra scheda). */
export function onContentUpdated(fn: (id: string) => void): () => void {
  updateListeners.add(fn)
  return () => updateListeners.delete(fn)
}

/** Sostituisce (in parte) il contenuto e pianifica il salvataggio. */
export function updateContent(id: string, patch: Partial<PageContent>, immediate = false): PageContent {
  const next: PageContent = { ...(cache.get(id) ?? { id }), ...patch, id }
  // `undefined` significa "togli il campo" (per esempio l'HTML iniziale già convertito).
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
 * Chi tiene modifiche non ancora consegnate (per esempio un editor che aspetta
 * una pausa nella scrittura) si registra qui: prima di salvare tutto, gliele si chiede.
 */
const flushers = new Set<() => void>()

export function registerFlusher(fn: () => void): () => void {
  flushers.add(fn)
  return () => flushers.delete(fn)
}

/** Scrive subito tutto ciò che è in attesa. */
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

// --- Modifiche fatte da un'altra finestra -------------------------------------

const changeListeners = new Set<(id: string) => void>()

/** Avvisa chi mostra la pagina che il suo contenuto è cambiato altrove (va riletto). */
export function onContentChanged(fn: (id: string) => void): () => void {
  changeListeners.add(fn)
  return () => changeListeners.delete(fn)
}

/**
 * Un'altra finestra ha salvato la pagina (per esempio gli appunti accanto a un
 * PDF, aperti anche come pagina): la copia in memoria non vale più. Se qui ci
 * sono modifiche non ancora scritte vincono quelle, che sono le più recenti.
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
