import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { updateContent } from '@/store/content'
import { storage } from './storage'
import { markdownToHtml } from './markdown'
import { isImage, isPdf, stripExtension } from './files'

/**
 * Importazione di file Markdown e di un'intera cartella esportata da Notion
 * ("Esporta tutto il contenuto" → Markdown e CSV).
 *
 * L'esportazione di Notion mette ogni pagina in un file "Titolo <id>.md" e le
 * sue sottopagine e immagini in una cartella con lo stesso nome: si ricostruisce
 * lo stesso albero, si caricano le immagini nell'archivio e le tabelle CSV
 * (i database) diventano tabelle dentro una nota.
 */

export interface ImportReport {
  pages: number
  images: number
  pdfs: number
  skipped: number
}

const NOTION_ID = /\s+[0-9a-f]{32}$|\s+[0-9a-f]{20,}$/i

function cleanName(name: string): string {
  return stripExtension(name).replace(NOTION_ID, '').trim() || 'Senza titolo'
}

function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? '' : p.slice(0, i)
}

function joinPath(dir: string, rel: string): string {
  const parts = (dir ? dir.split('/') : []).concat(rel.split('/'))
  const out: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

function filePath(f: File): string {
  return (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** CSV con campi fra virgolette (come lo scrive Notion). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

function csvToHtml(rows: string[][]): string {
  if (!rows.length) return '<p></p>'
  const [head, ...body] = rows
  const cell = (tag: string, v: string): string => `<${tag}><p>${escapeHtml(v)}</p></${tag}>`
  return `<table><tr>${head.map((h) => cell('th', h)).join('')}</tr>${body
    .map((r) => `<tr>${head.map((_, i) => cell('td', r[i] ?? '')).join('')}</tr>`)
    .join('')}</table>`
}

export async function importFiles(files: File[], parentId: string | null, onProgress?: (msg: string) => void): Promise<ImportReport> {
  const report: ImportReport = { pages: 0, images: 0, pdfs: 0, skipped: 0 }
  const ws = useWorkspace.getState()
  const byPath = new Map(files.map((f) => [filePath(f), f]))
  const mdFiles = files.filter((f) => /\.(md|markdown)$/i.test(f.name))
  const csvFiles = files.filter((f) => /\.csv$/i.test(f.name) && !/_all\.csv$/i.test(f.name))
  const pdfFiles = files.filter(isPdf)

  // La radice comune (la cartella scelta) non diventa una pagina.
  const allDirs = files.map((f) => dirname(filePath(f)))
  const rootDir = allDirs.reduce((acc, d) => {
    while (acc && !(d === acc || d.startsWith(`${acc}/`))) acc = dirname(acc)
    return acc
  }, allDirs[0] ?? '')

  /** Cartella → pagina che la rappresenta (la nota con lo stesso nome, o una creata apposta). */
  const pageForDir = new Map<string, string | null>([[rootDir, parentId]])
  const pageForMd = new Map<string, PageMeta>()

  const ensureDir = (dir: string): string | null => {
    if (pageForDir.has(dir)) return pageForDir.get(dir)!
    const parent = ensureDir(dirname(dir) === dir ? rootDir : dirname(dir))
    // Se esiste "Cartella.md" accanto alla cartella, è quella la pagina madre.
    const twin = mdFiles.find((f) => stripExtension(filePath(f)) === dir)
    if (twin) {
      const p = pageForMd.get(filePath(twin)) ?? createMdPage(twin, parent)
      pageForDir.set(dir, p.id)
      return p.id
    }
    const name = dir.split('/').pop() ?? dir
    const page = ws.createPage('note', parent, { title: cleanName(name) })
    report.pages++
    pageForDir.set(dir, page.id)
    return page.id
  }

  const createMdPage = (f: File, parent: string | null): PageMeta => {
    const page = ws.createPage('note', parent, { title: cleanName(f.name) })
    pageForMd.set(filePath(f), page)
    report.pages++
    return page
  }

  // Prima si creano tutte le pagine (i genitori prima dei figli), poi i contenuti.
  const sortedMd = [...mdFiles].sort((a, b) => filePath(a).split('/').length - filePath(b).split('/').length || filePath(a).localeCompare(filePath(b)))
  for (const f of sortedMd) {
    if (pageForMd.has(filePath(f))) continue
    const parent = ensureDir(dirname(filePath(f)))
    if (!pageForMd.has(filePath(f))) createMdPage(f, parent)
  }

  const assetForPath = new Map<string, string>()
  const uploadAsset = async (path: string): Promise<string | null> => {
    const hit = assetForPath.get(path)
    if (hit) return hit
    const f = byPath.get(path)
    if (!f) return null
    const meta = await storage.putAsset(f, f.name)
    assetForPath.set(path, meta.id)
    if (isImage(f)) report.images++
    return meta.id
  }

  let n = 0
  for (const f of sortedMd) {
    n++
    onProgress?.(`Importo ${cleanName(f.name)} (${n}/${sortedMd.length})…`)
    const page = pageForMd.get(filePath(f))!
    const dir = dirname(filePath(f))
    let md = await f.text()
    // Il titolo in cima al file è già il titolo della pagina.
    const h1 = /^\s*#\s+(.+)\n/.exec(md)
    if (h1) {
      ws.updatePage(page.id, { title: h1[1].trim() })
      md = md.slice(h1[0].length)
    }
    // Immagini locali: si caricano nell'archivio.
    const imageRefs = [...md.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1])
    for (const ref of imageRefs) {
      if (/^(https?:|data:)/i.test(ref)) continue
      try {
        await uploadAsset(joinPath(dir, decodeURIComponent(ref)))
      } catch {
        report.skipped++
      }
    }
    // I collegamenti ad altri file .md dell'esportazione diventano testo semplice.
    md = md.replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+\.md)\)/gi, '$1')
    const html = markdownToHtml(md, (src) => {
      if (/^(https?:|data:)/i.test(src)) return null
      try {
        const id = assetForPath.get(joinPath(dir, decodeURIComponent(src)))
        return id ? `asset:${id}` : null
      } catch {
        return null
      }
    })
    updateContent(page.id, { html }, true)
    ws.setSearchText(page.id, htmlToText(html))
  }

  for (const f of csvFiles) {
    const rows = parseCsv(await f.text())
    const parent = ensureDir(dirname(filePath(f)))
    const page = ws.createPage('note', parent, { title: cleanName(f.name), icon: '🗃️', fullWidth: true })
    report.pages++
    const html = csvToHtml(rows)
    updateContent(page.id, { html }, true)
    ws.setSearchText(page.id, rows.map((r) => r.join(' ')).join('\n'))
  }

  for (const f of pdfFiles) {
    onProgress?.(`Importo ${f.name}…`)
    const parent = ensureDir(dirname(filePath(f)))
    const meta = await storage.putAsset(f, f.name)
    ws.createPage('pdf', parent, { title: stripExtension(f.name), assetId: meta.id })
    report.pdfs++
  }

  report.skipped += files.filter((f) => !/\.(md|markdown|csv|pdf)$/i.test(f.name) && !assetForPath.has(filePath(f)) && !isImage(f)).length
  useWorkspace.setState({ justCreated: null })
  return report
}
