import type { AssetMeta, PageMeta } from '@shared/types'
import { storage } from './storage'
import { isPdf, stripExtension } from './files'
import { isInTrash, useWorkspace } from '@/store/workspace'
import { toast } from '@/store/ui'
import { digitSignature, naturalCollator } from './study'

/**
 * Actions that involve several parts of the app (vault, page tree, notices),
 * gathered here so they are not duplicated across sidebar, menus and editor.
 */

/**
 * Imports PDFs as notebook pages, in natural name order ("Exam 2" before
 * "Exam 10"). Returns the created pages.
 * With `open: false` it stays on the current page (for example the EXAMS folder).
 */
export async function importPdfs(
  files: File[],
  parentId: string | null,
  opts: { open?: boolean } = {}
): Promise<PageMeta[]> {
  const pdfs = files.filter(isPdf).sort((a, b) => naturalCollator.compare(a.name, b.name))
  if (!pdfs.length) {
    toast('No PDFs among the chosen files.', 'error')
    return []
  }
  const created: PageMeta[] = []
  if (pdfs.length > 3) toast(`Importing ${pdfs.length} PDFs…`)
  for (const f of pdfs) {
    try {
      const meta = await storage.putAsset(f, f.name)
      const page = useWorkspace.getState().createPage('pdf', parentId, {
        title: stripExtension(f.name),
        assetId: meta.id
      })
      created.push(page)
    } catch (err) {
      console.error(err)
      toast(`Cannot import ${f.name}`, 'error')
    }
  }
  useWorkspace.setState({ justCreated: null })
  if (created.length === 1 && opts.open !== false) useWorkspace.getState().openPage(created[0].id)
  if (created.length > 1) toast(`${created.length} PDFs imported`, 'success')
  return created
}

/** Links the file with its solution to a PDF (an exam). */
export async function attachSolution(pageId: string, file: File): Promise<void> {
  if (!isPdf(file)) {
    toast('The solution must be a PDF.', 'error')
    return
  }
  const meta = await storage.putAsset(file, file.name)
  useWorkspace.getState().updatePage(pageId, { solutionAssetId: meta.id, solutionName: file.name })
}

export function removeSolution(pageId: string): void {
  useWorkspace.getState().updatePage(pageId, { solutionAssetId: null, solutionName: null })
}

/**
 * Automatically matches the solutions to the exams of a folder: a file goes
 * with the exam that has the same digits in its name ("Solution 15-01-2019.pdf"
 * with "Exam 15-01-2019.pdf"). It matches only when the match is unique.
 */
export async function matchSolutions(folderId: string, files: File[]): Promise<{ matched: number; unmatched: string[] }> {
  const ws = useWorkspace.getState()
  const exams = Object.values(ws.pages).filter(
    (p) => p.kind === 'pdf' && !isInTrash(ws.pages, p.id) && isInside(ws.pages, p.id, folderId)
  )
  const bySignature = new Map<string, PageMeta[]>()
  for (const e of exams) {
    const sig = digitSignature(e.title)
    if (!sig) continue
    bySignature.set(sig, [...(bySignature.get(sig) ?? []), e])
  }
  let matched = 0
  const unmatched: string[] = []
  for (const f of files.filter(isPdf)) {
    const candidates = bySignature.get(digitSignature(f.name)) ?? []
    if (candidates.length === 1) {
      await attachSolution(candidates[0].id, f)
      matched++
    } else {
      unmatched.push(f.name)
    }
  }
  return { matched, unmatched }
}

function isInside(pages: Record<string, PageMeta>, id: string, ancestorId: string): boolean {
  let cur = pages[id]?.parentId ? pages[pages[id].parentId!] : undefined
  while (cur) {
    if (cur.id === ancestorId) return true
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return false
}

/**
 * PDFs opened from File Explorer: the page containing them opens, or one is
 * created. Each goes to a tab of its own, like a link opened in the browser
 * (the active tab is reused only if it is Home).
 */
export function openExternalPdfs(files: AssetMeta[]): void {
  const ws = useWorkspace.getState()
  const ids: string[] = []
  for (const f of files) {
    const pages = useWorkspace.getState().pages
    const existing = Object.values(pages).find((p) => p.kind === 'pdf' && p.assetId === f.id && !isInTrash(pages, p.id))
    const id = existing ? existing.id : ws.createPage('pdf', null, { title: stripExtension(f.name), assetId: f.id }).id
    if (!ids.includes(id)) ids.push(id)
  }
  useWorkspace.setState({ justCreated: null })
  for (const id of ids) {
    if (useWorkspace.getState().activeId === null) ws.openPage(id)
    else ws.openInNewTab(id)
  }
}

/**
 * Opens the PDF with this file in the reader. If no page contains it yet (for
 * example a PDF embedded in a note) one is created next to the note.
 */
export function openPdfAsset(assetId: string, name: string, nearPageId: string | null, page?: number): void {
  const ws = useWorkspace.getState()
  const existing = Object.values(ws.pages).find(
    (p) => p.kind === 'pdf' && p.assetId === assetId && !isInTrash(ws.pages, p.id)
  )
  if (existing) {
    ws.openPage(existing.id, page ? { pdfPage: page } : undefined)
    return
  }
  const created = ws.createPage('pdf', nearPageId, { title: stripExtension(name), assetId })
  useWorkspace.setState({ justCreated: null })
  ws.openPage(created.id, page ? { pdfPage: page } : undefined)
}
