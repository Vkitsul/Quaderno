import { useEffect, useState } from 'react'
import type { PageContent } from '@shared/types'
import { loadContent, onContentChanged, onContentUpdated, peekContent } from '@/store/content'
import { useTabActive, useTabActiveRef } from '@/lib/tabActive'

/**
 * Contenuto della pagina, caricato dall'archivio la prima volta che serve.
 *
 * Restituisce sempre la copia più recente in memoria, non quella letta al
 * primo caricamento: un componente che si rimonta (per esempio cambiando
 * pannello) riparte così dall'ultima modifica e non rischia di sovrascriverla.
 *
 * La stessa pagina può comparire in due punti montati insieme (gli appunti
 * accanto a un PDF, aperti anche in un'altra scheda o in un'altra finestra).
 * Quando la si modifica altrove si restituisce null per un attimo: chi la
 * mostra smonta l'editor e lo ricrea con il testo aggiornato.
 */
export function usePageContent(id: string): PageContent | null {
  const active = useTabActive()
  const activeRef = useTabActiveRef()
  const [, setLoads] = useState(0)
  const [hold, setHold] = useState(false)
  const [stale, setStale] = useState(false)

  useEffect(() => {
    let alive = true
    const load = (): void => {
      void loadContent(id).then(() => alive && setLoads((n) => n + 1))
    }
    if (!peekContent(id)) load()
    // Salvata da un'altra finestra: si rilegge.
    const offRemote = onContentChanged((changed) => {
      if (changed !== id) return
      setHold(true)
      load()
    })
    // Modificata in un'altra scheda di questa finestra mentre questa era nascosta.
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

  // Un giro a vuoto (null) basta a smontare l'editor; subito dopo si riparte.
  useEffect(() => {
    if (hold) setHold(false)
  }, [hold])

  return hold ? null : (peekContent(id) ?? null)
}
