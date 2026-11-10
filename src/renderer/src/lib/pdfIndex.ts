import { storage } from './storage'
import { acquirePdf, releasePdf } from './pdfjs'
import { useWorkspace } from '@/store/workspace'

/**
 * Testo dei PDF per la ricerca rapida.
 *
 * Il testo di ogni PDF si estrae una volta sola, in sottofondo e un documento
 * alla volta, e si salva a parte (una pagina del PDF per blocco, separate da
 * "\f"): così Ctrl+K trova anche le frasi delle dispense e sa a che pagina sono.
 */

const MAX_PAGES = 800
const MAX_CHARS = 600_000

let texts: Record<string, string> | null = null
let loading: Promise<Record<string, string>> | null = null
const queue: { pageId: string; assetId: string }[] = []
let running = false

export function loadPdfTexts(): Promise<Record<string, string>> {
  if (texts) return Promise.resolve(texts)
  loading ??= storage
    .loadPdfTexts()
    .then((t) => (texts = t))
    .catch(() => (texts = {}))
  return loading
}

async function extract(assetId: string): Promise<string> {
  const doc = await acquirePdf(assetId)
  try {
    const parts: string[] = []
    let total = 0
    const last = Math.min(doc.numPages, MAX_PAGES)
    for (let n = 1; n <= last; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      let text = ''
      for (const it of content.items) {
        if ('str' in it) text += it.str + (it.hasEOL ? '\n' : '')
      }
      text = text.replace(/[ \t]+/g, ' ').replace(/\f/g, ' ')
      parts.push(text)
      total += text.length
      page.cleanup()
      if (total > MAX_CHARS) break
      // Ogni tanto si lascia respirare l'interfaccia.
      if (n % 8 === 0) await new Promise((r) => setTimeout(r, 30))
    }
    return parts.join('\f')
  } finally {
    releasePdf(assetId)
  }
}

async function run(): Promise<void> {
  if (running) return
  running = true
  try {
    const t = await loadPdfTexts()
    while (queue.length) {
      const { pageId, assetId } = queue.shift()!
      if (t[pageId] !== undefined) continue
      // Lo stesso file già letto per un'altra pagina (per esempio una copia).
      const pages = useWorkspace.getState().pages
      const twin = Object.values(pages).find((p) => p.id !== pageId && p.assetId === assetId && t[p.id] !== undefined)
      let text: string
      try {
        text = twin ? t[twin.id] : await extract(assetId)
      } catch (err) {
        console.warn('Testo del PDF non estratto', err)
        text = ''
      }
      t[pageId] = text
      await storage.savePdfText(pageId, text).catch(() => undefined)
    }
  } finally {
    running = false
  }
}

export function queuePdfIndex(pageId: string, assetId: string): void {
  queue.push({ pageId, assetId })
  void run()
}

/** All'avvio: si estrae il testo dei PDF che non lo hanno ancora. */
export async function indexMissingPdfs(): Promise<void> {
  const t = await loadPdfTexts()
  for (const p of Object.values(useWorkspace.getState().pages)) {
    if (p.kind === 'pdf' && p.assetId && t[p.id] === undefined) queuePdfIndex(p.id, p.assetId)
  }
}

/** Testo estratto (o tolto) in un'altra finestra. */
export function receivePdfText(pageId: string, text: string | null): void {
  if (!texts) return
  if (text === null) delete texts[pageId]
  else texts[pageId] = text
}

export function forgetPdfText(pageId: string): void {
  if (texts) delete texts[pageId]
  void storage.deletePdfText(pageId).catch(() => undefined)
}

/** Numero di pagina del PDF che contiene il carattere `index` del testo estratto. */
export function pdfPageAt(text: string, index: number): number {
  let page = 1
  for (let i = text.indexOf('\f'); i >= 0 && i < index; i = text.indexOf('\f', i + 1)) page++
  return page
}
