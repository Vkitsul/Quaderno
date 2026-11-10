import {
  AppWindow,
  CircleDot,
  Copy,
  FileDown,
  FilePlus2,
  Folder,
  FolderOpen,
  KeyRound,
  LayoutDashboard,
  NotebookText,
  Pencil,
  Printer,
  Smile,
  SquarePlus,
  Star,
  StarOff,
  Trash2,
  FileText,
  Unlink
} from 'lucide-react'
import type { PageMeta } from '@shared/types'
import type { MenuItem } from '@/components/Popover'
import { loadContent, updateContent } from '@/store/content'
import { useWorkspace } from '@/store/workspace'
import { toast } from '@/store/ui'
import { storage } from './storage'
import { pickFiles } from './files'
import { attachSolution, importPdfs, removeSolution } from './actions'
import { exportMarkdown, printPage } from './export'
import { STATUS_LABEL, STATUSES, isTrackable } from './study'
import { canOpenWindows } from './windows'
import { kbd } from './platform'

/** Copia una pagina (senza le sottopagine) subito dopo l'originale. */
export async function duplicatePage(page: PageMeta): Promise<void> {
  const ws = useWorkspace.getState()
  const content = await loadContent(page.id)
  const copy = ws.createPage(page.kind, page.parentId, {
    title: `${page.title || 'Senza titolo'} (copia)`,
    icon: page.icon,
    assetId: page.assetId,
    fullWidth: page.fullWidth,
    solutionAssetId: page.solutionAssetId,
    solutionName: page.solutionName
  })
  const { id: _id, ...rest } = structuredClone(content)
  updateContent(copy.id, rest, true)
  // La copia va subito dopo l'originale.
  const siblings = Object.values(useWorkspace.getState().pages)
    .filter((p) => p.parentId === page.parentId && !p.trashedAt && p.id !== copy.id)
    .sort((a, b) => a.order - b.order)
  const next = siblings[siblings.findIndex((p) => p.id === page.id) + 1]
  ws.movePage(copy.id, page.parentId, next?.id ?? null)
  useWorkspace.setState({ justCreated: null })
  ws.openPage(copy.id)
}

export function newChildItems(parentId: string | null): MenuItem[] {
  const ws = useWorkspace.getState()
  return [
    {
      label: 'Nota',
      icon: NotebookText,
      hint: 'Testo, formule, immagini',
      onClick: () => ws.openPage(ws.createPage('note', parentId).id)
    },
    {
      label: 'Lavagna',
      icon: LayoutDashboard,
      hint: 'Disposizione libera',
      onClick: () => ws.openPage(ws.createPage('canvas', parentId).id)
    },
    {
      label: 'PDF…',
      icon: FileText,
      hint: 'Importa dal computer',
      onClick: () => {
        void pickFiles('application/pdf,.pdf').then((files) => {
          if (files.length) void importPdfs(files, parentId)
        })
      }
    },
    {
      label: 'Cartella',
      icon: Folder,
      hint: 'Per raccogliere PDF e pagine',
      onClick: () => {
        const f = ws.createPage('folder', parentId, { title: 'Nuova cartella' })
        useWorkspace.setState({ justCreated: null })
        ws.openPage(f.id)
      }
    }
  ]
}

interface Callbacks {
  rename?(): void
  pickIcon?(): void
}

/** Voci per il bollino di avanzamento di una pagina. */
export function statusItems(page: PageMeta): MenuItem[] {
  const ws = useWorkspace.getState()
  return [
    ...STATUSES.map((s) => ({
      label: STATUS_LABEL[s],
      checked: page.status === s,
      onClick: () => ws.setStatus(page.id, s)
    })),
    ...(page.status ? [{ separator: true }, { label: 'Togli il bollino', onClick: () => ws.setStatus(page.id, null) }] : [])
  ]
}

export function pageMenuItems(page: PageMeta, cb: Callbacks = {}): MenuItem[] {
  const ws = useWorkspace.getState()
  const container = page.kind === 'subject' || page.kind === 'folder'
  const items: MenuItem[] = []
  // La pagina aperta qui si può solo spostare in una finestra a sé; le altre si aprono a fianco.
  const here = ws.activeId === page.id
  if (!here) {
    items.push({ label: 'Apri in una nuova scheda', icon: SquarePlus, hint: kbd('Ctrl+clic'), onClick: () => ws.openInNewTab(page.id) })
  }
  if (canOpenWindows) {
    items.push({
      label: here ? 'Sposta in una nuova finestra' : 'Apri in una nuova finestra',
      icon: AppWindow,
      hint: here ? undefined : kbd('Maiusc+clic'),
      onClick: () => ws.openInNewWindow(page.id)
    })
  }
  if (items.length) items.push({ separator: true })
  if (cb.rename) items.push({ label: 'Rinomina', icon: Pencil, onClick: cb.rename })
  if (cb.pickIcon) items.push({ label: 'Cambia icona', icon: Smile, onClick: cb.pickIcon })
  if (isTrackable(page)) items.push({ label: 'Stato', icon: CircleDot, submenu: statusItems(page) })
  items.push({
    label: page.favorite ? 'Togli dai preferiti' : 'Aggiungi ai preferiti',
    icon: page.favorite ? StarOff : Star,
    onClick: () => ws.updatePage(page.id, { favorite: !page.favorite })
  })
  items.push({ label: container ? 'Aggiungi dentro' : 'Nuova sottopagina', icon: FilePlus2, submenu: newChildItems(page.id) })
  if (!container) items.push({ label: 'Duplica', icon: Copy, onClick: () => void duplicatePage(page) })
  if (page.kind === 'note' || page.kind === 'subject') {
    items.push({ separator: true })
    items.push({ label: 'Esporta in Markdown', icon: FileDown, onClick: () => void exportMarkdown(page) })
    items.push({ label: 'Stampa o salva in PDF', icon: Printer, onClick: () => printPage(page) })
  }
  if (page.kind === 'pdf') {
    items.push({ separator: true })
    items.push({
      label: page.solutionAssetId ? 'Cambia la soluzione…' : 'Collega la soluzione…',
      icon: KeyRound,
      onClick: () =>
        void pickFiles('application/pdf,.pdf', false).then((f) => {
          if (f[0]) void attachSolution(page.id, f[0]).then(() => toast('Soluzione collegata', 'success'))
        })
    })
    if (page.solutionAssetId) {
      items.push({ label: 'Scollega la soluzione', icon: Unlink, onClick: () => removeSolution(page.id) })
    }
    if (page.assetId && storage.revealAsset) {
      items.push({
        label: 'Mostra il file nella cartella',
        icon: FolderOpen,
        onClick: () => void storage.revealAsset!(page.assetId!)
      })
    }
  }
  items.push({ separator: true })
  items.push({
    label: 'Sposta nel cestino',
    icon: Trash2,
    danger: true,
    onClick: () => {
      ws.trashPage(page.id)
      toast(container ? 'Spostata nel cestino con tutto il contenuto' : 'Pagina spostata nel cestino', 'info', {
        label: 'Annulla',
        run: () => useWorkspace.getState().restorePage(page.id)
      })
    }
  })
  return items
}
