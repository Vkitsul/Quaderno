import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { storage } from './storage'

/**
 * Loading PDFs with pdf.js.
 *
 * The same PDF can be open at the same time in the reader, embedded in a note
 * and on a canvas: the document is loaded only once and released when nobody
 * uses it anymore.
 */

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export { pdfjsLib }

const base = (dir: string): string => new URL(`pdfjs/${dir}/`, document.baseURI).href

interface Entry {
  promise: Promise<PDFDocumentProxy>
  /** Needed to release the document: in pdf.js 6 the loading task is destroyed, not the document. */
  task: Promise<{ destroy(): Promise<void> }>
  refs: number
  timer?: ReturnType<typeof setTimeout>
}

const docs = new Map<string, Entry>()

export function acquirePdf(assetId: string): Promise<PDFDocumentProxy> {
  const hit = docs.get(assetId)
  if (hit) {
    hit.refs++
    if (hit.timer) clearTimeout(hit.timer)
    hit.timer = undefined
    return hit.promise
  }
  const task = storage.assetUrl(assetId).then((url) =>
    pdfjsLib.getDocument({
      url,
      cMapUrl: base('cmaps'),
      cMapPacked: true,
      standardFontDataUrl: base('standard_fonts'),
      wasmUrl: base('wasm'),
      iccUrl: base('iccs')
    })
  )
  const promise = task.then((t) => t.promise)
  const entry: Entry = { promise, task, refs: 1 }
  docs.set(assetId, entry)
  promise.catch(() => docs.delete(assetId))
  return promise
}

export function releasePdf(assetId: string): void {
  const entry = docs.get(assetId)
  if (!entry) return
  entry.refs--
  if (entry.refs > 0) return
  // Wait a moment: going from the reader to the note with the same PDF
  // should not reload it from scratch.
  entry.timer = setTimeout(() => {
    if (entry.refs > 0) return
    docs.delete(assetId)
    void entry.task.then((t) => t.destroy()).catch(() => undefined)
  }, 30000)
}

/** Snips an area of a page as a high resolution PNG image. */
export async function renderRegion(
  doc: PDFDocumentProxy,
  pageNumber: number,
  rect: { x: number; y: number; w: number; h: number },
  rotation = 0
): Promise<Blob> {
  const page = await doc.getPage(pageNumber)
  const base1 = page.getViewport({ scale: 1, rotation })
  // ~2400 px on the long side of the page: sharp even zoomed in, without huge files.
  const scale = Math.min(4, 2400 / Math.max(base1.width, base1.height))
  const viewport = page.getViewport({ scale, rotation })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport }).promise
  const sx = Math.round(rect.x * canvas.width)
  const sy = Math.round(rect.y * canvas.height)
  const sw = Math.max(1, Math.round(rect.w * canvas.width))
  const sh = Math.max(1, Math.round(rect.h * canvas.height))
  const out = document.createElement('canvas')
  out.width = sw
  out.height = sh
  out.getContext('2d')!.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh)
  return new Promise((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Snip failed'))), 'image/png')
  )
}
