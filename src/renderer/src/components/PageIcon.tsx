import { BookOpen, ClipboardList, Compass, FileText, Folder, GraduationCap, LayoutDashboard, NotebookText } from 'lucide-react'
import type { PageKind, PageMeta } from '@shared/types'

const KIND_ICON: Record<PageKind, typeof FileText> = {
  note: NotebookText,
  pdf: FileText,
  canvas: LayoutDashboard,
  subject: GraduationCap,
  folder: Folder,
  course: Compass
}

type IconPage = Pick<PageMeta, 'icon' | 'kind'> & Partial<Pick<PageMeta, 'folderRole' | 'color'>>

export function PageIcon({ page, size = 16 }: { page: IconPage | undefined; size?: number }) {
  if (page?.icon) {
    return (
      <span className="page-emoji" style={{ fontSize: size * 0.95, width: size + 2, height: size + 2 }}>
        {page.icon}
      </span>
    )
  }
  const kind = page?.kind ?? 'note'
  let Icon = KIND_ICON[kind]
  if (kind === 'folder' && page?.folderRole === 'theory') Icon = BookOpen
  if (kind === 'folder' && page?.folderRole === 'exams') Icon = ClipboardList
  return (
    <Icon
      size={size}
      className={`page-kind-icon kind-${kind}`}
      strokeWidth={1.8}
      style={kind === 'subject' && page?.color ? { color: page.color } : undefined}
    />
  )
}

export const KIND_LABEL: Record<PageKind, string> = {
  note: 'Note',
  pdf: 'PDF',
  canvas: 'Canvas',
  subject: 'Subject',
  folder: 'Folder',
  course: 'Guided course'
}
