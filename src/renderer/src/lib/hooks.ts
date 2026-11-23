import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { storage } from './storage'
import { acquirePdf, releasePdf } from './pdfjs'

/** URL of a vault file, usable in `<img src>`. */
export function useAssetUrl(assetId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setUrl(null)
    if (!assetId) return
    storage
      .assetUrl(assetId)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(null))
    return () => {
      alive = false
    }
  }, [assetId])
  return url
}

export type PdfLoad =
  | { status: 'loading'; doc: null; error: null }
  | { status: 'ready'; doc: PDFDocumentProxy; error: null }
  | { status: 'error'; doc: null; error: string }

/** Shared PDF document: loaded once and released when nobody uses it. */
export function usePdfDoc(assetId: string | null | undefined): PdfLoad {
  const [state, setState] = useState<PdfLoad>({ status: 'loading', doc: null, error: null })
  useEffect(() => {
    if (!assetId) {
      setState({ status: 'error', doc: null, error: 'No file linked' })
      return
    }
    let alive = true
    setState({ status: 'loading', doc: null, error: null })
    acquirePdf(assetId)
      .then((doc) => alive && setState({ status: 'ready', doc, error: null }))
      .catch((err: unknown) => {
        if (!alive) return
        const msg = err instanceof Error ? err.message : String(err)
        setState({
          status: 'error',
          doc: null,
          error: /password/i.test(msg) ? 'The PDF is password protected.' : `Cannot open the PDF (${msg}).`
        })
      })
    return () => {
      alive = false
      releasePdf(assetId)
    }
  }, [assetId])
  return state
}

/** State remembered on this computer (filters, sort orders): survives restarts. */
export function useStoredState<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const read = (): T => {
    try {
      return (localStorage.getItem(key) as T | null) ?? initial
    } catch {
      return initial
    }
  }
  const [value, setValue] = useState<T>(read)
  useEffect(() => setValue(read()), [key])
  const update = (v: T): void => {
    setValue(v)
    try {
      localStorage.setItem(key, v)
    } catch {
      // Just a convenience.
    }
  }
  return [value, update]
}

/** Value that follows `value` after `ms` milliseconds of quiet. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** Effective theme, resolving "same as system". */
export function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = (): void => setDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return dark
}
