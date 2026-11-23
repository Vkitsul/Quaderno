import { storage } from './storage'
import { acquirePdf, releasePdf } from './pdfjs'
import { useWorkspace } from '@/store/workspace'

/**
 * PDF text for quick search.
 *
 * The text of each PDF is extracted only once, in the background and one
 * document at a time, and saved separately (one PDF page per chunk, separated
 * by "\f"): so Ctrl+K also finds sentences in lecture notes and knows which page they are on.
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
      // Let the interface breathe every now and then.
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
      // The same file already read for another page (for example a copy).
      const pages = useWorkspace.getState().pages
      const twin = Object.values(pages).find((p) => p.id !== pageId && p.assetId === assetId && t[p.id] !== undefined)
      let text: string
      try {
        text = twin ? t[twin.id] : await extract(assetId)
      } catch (err) {
        console.warn('PDF text not extracted', err)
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

/** At startup: extract the text of the PDFs that do not have it yet. */
export async function indexMissingPdfs(): Promise<void> {
  const t = await loadPdfTexts()
  for (const p of Object.values(useWorkspace.getState().pages)) {
    if (p.kind === 'pdf' && p.assetId && t[p.id] === undefined) queuePdfIndex(p.id, p.assetId)
  }
}

/** Text extracted (or removed) in another window. */
export function receivePdfText(pageId: string, text: string | null): void {
  if (!texts) return
  if (text === null) delete texts[pageId]
  else texts[pageId] = text
}

export function forgetPdfText(pageId: string): void {
  if (texts) delete texts[pageId]
  void storage.deletePdfText(pageId).catch(() => undefined)
}

/** Number of the PDF page that contains character `index` of the extracted text. */
export function pdfPageAt(text: string, index: number): number {
  let page = 1
  for (let i = text.indexOf('\f'); i >= 0 && i < index; i = text.indexOf('\f', i + 1)) page++
  return page
}
