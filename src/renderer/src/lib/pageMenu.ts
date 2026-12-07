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
  Unlink,
  Compass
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
import { importPackInto } from './course/pack'

/** Copies a page (without subpages) right after the original. */
export async function duplicatePage(page: PageMeta): Promise<void> {
  const ws = useWorkspace.getState()
  const content = await loadContent(page.id)
  const copy = ws.createPage(page.kind, page.parentId, {
    title: `${page.title || 'Untitled'} (copy)`,
    icon: page.icon,
    assetId: page.assetId,
    fullWidth: page.fullWidth,
    solutionAssetId: page.solutionAssetId,
    solutionName: page.solutionName
  })
  const { id: _id, ...rest } = structuredClone(content)
  updateContent(copy.id, rest, true)
  // The copy goes right after the original.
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
      label: 'Note',
      icon: NotebookText,
      hint: 'Text, formulas, images',
      onClick: () => ws.openPage(ws.createPage('note', parentId).id)
    },
    {
      label: 'Canvas',
      icon: LayoutDashboard,
      hint: 'Free layout',
      onClick: () => ws.openPage(ws.createPage('canvas', parentId).id)
    },
    {
      label: 'PDF…',
      icon: FileText,
      hint: 'Import from the computer',
      onClick: () => {
        void pickFiles('application/pdf,.pdf').then((files) => {
          if (files.length) void importPdfs(files, parentId)
        })
      }
    },
    {
      label: 'Folder',
      icon: Folder,
      hint: 'To collect PDFs and pages',
      onClick: () => {
        const f = ws.createPage('folder', parentId, { title: 'New folder' })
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

/** Items for a page's progress status. */
export function statusItems(page: PageMeta): MenuItem[] {
  const ws = useWorkspace.getState()
  return [
    ...STATUSES.map((s) => ({
      label: STATUS_LABEL[s],
      checked: page.status === s,
      onClick: () => ws.setStatus(page.id, s)
    })),
    ...(page.status ? [{ separator: true }, { label: 'Remove status', onClick: () => ws.setStatus(page.id, null) }] : [])
  ]
}

export function pageMenuItems(page: PageMeta, cb: Callbacks = {}): MenuItem[] {
  const ws = useWorkspace.getState()
  const container = page.kind === 'subject' || page.kind === 'folder'
  const items: MenuItem[] = []
  // The page open here can only be moved to a window of its own; the others open alongside.
  const here = ws.activeId === page.id
  if (!here) {
    items.push({ label: 'Open in New Tab', icon: SquarePlus, hint: kbd('Ctrl+click'), onClick: () => ws.openInNewTab(page.id) })
  }
  if (canOpenWindows) {
    items.push({
      label: here ? 'Move to New Window' : 'Open in New Window',
      icon: AppWindow,
      hint: here ? undefined : kbd('Shift+click'),
      onClick: () => ws.openInNewWindow(page.id)
    })
  }
  if (items.length) items.push({ separator: true })
  if (cb.rename) items.push({ label: 'Rename', icon: Pencil, onClick: cb.rename })
  if (cb.pickIcon) items.push({ label: 'Change icon', icon: Smile, onClick: cb.pickIcon })
  if (isTrackable(page)) items.push({ label: 'Status', icon: CircleDot, submenu: statusItems(page) })
  items.push({
    label: page.favorite ? 'Remove from Favorites' : 'Add to Favorites',
    icon: page.favorite ? StarOff : Star,
    onClick: () => ws.updatePage(page.id, { favorite: !page.favorite })
  })
  items.push({ label: container ? 'Add inside' : 'New subpage', icon: FilePlus2, submenu: newChildItems(page.id) })
  if (page.kind === 'subject') {
    items.push({ label: 'Import guided course…', icon: Compass, hint: 'Course pack (.json)', onClick: () => void importPackInto(page.id) })
  }
  if (!container && page.kind !== 'course') items.push({ label: 'Duplicate', icon: Copy, onClick: () => void duplicatePage(page) })
  if (page.kind === 'note' || page.kind === 'subject') {
    items.push({ separator: true })
    items.push({ label: 'Export as Markdown', icon: FileDown, onClick: () => void exportMarkdown(page) })
    items.push({ label: 'Print or save as PDF', icon: Printer, onClick: () => printPage(page) })
  }
  if (page.kind === 'pdf') {
    items.push({ separator: true })
    items.push({
      label: page.solutionAssetId ? 'Change solution…' : 'Link solution…',
      icon: KeyRound,
      onClick: () =>
        void pickFiles('application/pdf,.pdf', false).then((f) => {
          if (f[0]) void attachSolution(page.id, f[0]).then(() => toast('Solution linked', 'success'))
        })
    })
    if (page.solutionAssetId) {
      items.push({ label: 'Unlink solution', icon: Unlink, onClick: () => removeSolution(page.id) })
    }
    if (page.assetId && storage.revealAsset) {
      items.push({
        label: 'Show file in folder',
        icon: FolderOpen,
        onClick: () => void storage.revealAsset!(page.assetId!)
      })
    }
  }
  items.push({ separator: true })
  items.push({
    label: 'Move to Trash',
    icon: Trash2,
    danger: true,
    onClick: () => {
      ws.trashPage(page.id)
      toast(container ? 'Moved to trash with all its content' : 'Page moved to trash', 'info', {
        label: 'Undo',
        run: () => useWorkspace.getState().restorePage(page.id)
      })
    }
  })
  return items
}
