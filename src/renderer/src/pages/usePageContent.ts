import { useEffect, useState } from 'react'
import type { PageContent } from '@shared/types'
import { loadContent, onContentChanged, onContentUpdated, peekContent } from '@/store/content'
import { useTabActive, useTabActiveRef } from '@/lib/tabActive'

/**
 * Content of the page, loaded from the vault the first time it is needed.
 *
 * It always returns the most recent in-memory copy, not the one read at the
 * first load: a component that remounts (for example switching panel) thus
 * starts again from the latest change and does not risk overwriting it.
 *
 * The same page can appear in two places mounted together (the notes next to
 * a PDF, also open in another tab or another window). When it is changed
 * elsewhere null is returned for a moment: whoever shows it unmounts the
 * editor and recreates it with the updated text.
 */
export function usePageContent(id: string): PageContent | null {
  const active = useTabActive()
  const activeRef = useTabActiveRef()
  const [, setLoads] = useState(0)
  const [hold, setHold] = useState(false)
  const [stale, setStale] = useState(false)

  useEffect(() => {
    // No page (an optional lookup that found nothing): nothing to load.
    if (!id) return
    let alive = true
    const load = (): void => {
      void loadContent(id).then(() => alive && setLoads((n) => n + 1))
    }
    if (!peekContent(id)) load()
    // Saved by another window: read it again.
    const offRemote = onContentChanged((changed) => {
      if (changed !== id) return
      setHold(true)
      load()
    })
    // Changed in another tab of this window while this one was hidden.
    const offLocal = onContentUpdated((changed) => {
      if (changed === id && !activeRef.current) setStale(true)
    })
    return () => {
      alive = false
      offRemote()
      offLocal()
    }
  }, [id])

  useEffect(() => {
    if (active && stale) {
      setStale(false)
      setHold(true)
    }
  }, [active, stale])

  // One empty round (null) is enough to unmount the editor; right after it starts again.
  useEffect(() => {
    if (hold) setHold(false)
  }, [hold])

  return hold || !id ? null : (peekContent(id) ?? null)
}

/**
 * Re-renders at every change of the page's content made in this window. For
 * views computed from the content (a guided course), not for editors, which
 * hold their own copy.
 */
export function useContentChanges(id: string): void {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!id) return
    return onContentUpdated((changed) => {
      if (changed === id) setN((n) => n + 1)
    })
  }, [id])
}
