import type { AssetMeta, PageMeta } from '@shared/types'
import { storage } from './storage'
import { isPdf, stripExtension } from './files'
import { isInTrash, useWorkspace } from '@/store/workspace'
import { toast } from '@/store/ui'
import { digitSignature, naturalCollator } from './study'

/**
 * Azioni che coinvolgono più parti dell'app (archivio, albero delle pagine,
 * avvisi), raccolte qui per non duplicarle fra barra laterale, menu e editor.
 */

/**
 * Importa dei PDF come pagine del quaderno, in ordine naturale di nome
 * ("Esame 2" prima di "Esame 10"). Restituisce le pagine create.
 * Con `open: false` resta sulla pagina attuale (per esempio la cartella ESAMI).
 */
export async function importPdfs(
  files: File[],
  parentId: string | null,
  opts: { open?: boolean } = {}
): Promise<PageMeta[]> {
  const pdfs = files.filter(isPdf).sort((a, b) => naturalCollator.compare(a.name, b.name))
  if (!pdfs.length) {
    toast('Nessun PDF fra i file scelti.', 'error')
    return []
  }
  const created: PageMeta[] = []
  if (pdfs.length > 3) toast(`Importazione di ${pdfs.length} PDF…`)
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
      toast(`Impossibile importare ${f.name}`, 'error')
    }
  }
  useWorkspace.setState({ justCreated: null })
  if (created.length === 1 && opts.open !== false) useWorkspace.getState().openPage(created[0].id)
  if (created.length > 1) toast(`${created.length} PDF importati`, 'success')
  return created
}

/** Collega a un PDF (un esame) il file con la sua soluzione. */
export async function attachSolution(pageId: string, file: File): Promise<void> {
  if (!isPdf(file)) {
    toast('La soluzione deve essere un PDF.', 'error')
    return
  }
  const meta = await storage.putAsset(file, file.name)
  useWorkspace.getState().updatePage(pageId, { solutionAssetId: meta.id, solutionName: file.name })
}

export function removeSolution(pageId: string): void {
  useWorkspace.getState().updatePage(pageId, { solutionAssetId: null, solutionName: null })
}

/**
 * Abbina in automatico le soluzioni agli esami di una cartella: un file va con
 * l'esame che ha le stesse cifre nel nome ("Soluzione 15-01-2019.pdf" con
 * "Esame 15-01-2019.pdf"). Si abbina solo quando la corrispondenza è unica.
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
 * PDF aperti da Esplora risorse: si apre la pagina che li contiene, o se ne
 * crea una. Ognuno va in una scheda sua, come un link aperto nel browser (la
 * scheda attiva si riusa solo se è la Home).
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
 * Apre nel lettore il PDF con questo file. Se nessuna pagina lo contiene ancora
 * (per esempio un PDF incorporato in una nota) la si crea accanto alla nota.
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
