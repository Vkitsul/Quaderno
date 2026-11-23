import { useMemo, useState } from 'react'
import { pageLinkProps } from '@/lib/pageLinks'
import {
  FileText,
  FolderInput,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  MoreHorizontal,
  NotebookText,
  Plus,
  Search,
  Timer,
  X
} from 'lucide-react'
import type { PageMeta, StudyStatus } from '@shared/types'
import { childrenOf, pageTitle, useWorkspace } from '@/store/workspace'
import { useTimer } from '@/store/timer'
import { toast } from '@/store/ui'
import {
  STATUS_LABEL,
  STATUSES,
  formatMinutes,
  naturalCollator,
  progressOf,
  subjectOf
} from '@/lib/study'
import { useStoredState } from '@/lib/hooks'
import { isPdf, pickFiles, pickFolder } from '@/lib/files'
import { attachSolution, importPdfs, matchSolutions } from '@/lib/actions'
import { pageMenuItems } from '@/lib/pageMenu'
import { Menu, type Anchor, type MenuItem } from '@/components/Popover'
import { PageIcon } from '@/components/PageIcon'
import { StatusCheck, StatusPill } from '@/components/Status'
import { ProgressBar, ProgressSummary } from '@/components/Progress'
import { RenamePopover } from '@/components/Topbar'
import { PageHeader } from './PageHeader'

/**
 * Folder (for example THEORY or EXAMS of a subject): the list of PDFs and
 * pages with each one's checkbox and status, the overall progress, the
 * status filters, search and importing many PDFs in one go.
 */

type Filter = 'all' | StudyStatus
type Sort = 'name' | 'name-desc' | 'added' | 'status' | 'manual'

const SORT_LABEL: Record<Sort, string> = {
  name: 'Name (A–Z)',
  'name-desc': 'Name (Z–A)',
  added: 'Recently added',
  status: 'By status',
  manual: 'As in the sidebar'
}

const STATUS_ORDER: Record<string, number> = { doing: 0, todo: 1, done: 2, none: 3 }

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function FolderPage({ page }: { page: PageMeta }) {
  const pages = useWorkspace((s) => s.pages)
  const children = useMemo(() => childrenOf(pages, page.id), [pages, page.id])
  const subject = useMemo(() => subjectOf(pages, page.id), [pages, page.id])
  const progress = useMemo(() => progressOf(pages, page.id), [pages, page.id])
  const [filter, setFilter] = useStoredState<Filter>(`quaderno:folder-filter:${page.id}`, 'all')
  const [sort, setSort] = useStoredState<Sort>(`quaderno:folder-sort:${page.id}`, 'name')
  const [query, setQuery] = useState('')
  const [dropping, setDropping] = useState(false)
  const [addMenu, setAddMenu] = useState<Anchor | null>(null)
  const [rowMenu, setRowMenu] = useState<{ anchor: Anchor; page: PageMeta } | null>(null)
  const [renaming, setRenaming] = useState<{ anchor: DOMRect; id: string } | null>(null)
  const isExams = page.folderRole === 'exams'

  const folders = children.filter((c) => c.kind === 'folder')
  const items = children.filter((c) => c.kind !== 'folder' && c.kind !== 'subject')

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: items.length, todo: 0, doing: 0, done: 0 }
    for (const it of items) if (it.status) c[it.status]++
    return c
  }, [items])

  const visible = useMemo(() => {
    const q = normalize(query.trim())
    const list = items.filter(
      (it) => (filter === 'all' || it.status === filter) && (!q || normalize(pageTitle(it)).includes(q))
    )
    const byName = (a: PageMeta, b: PageMeta): number => naturalCollator.compare(pageTitle(a), pageTitle(b))
    switch (sort) {
      case 'name':
        return list.sort(byName)
      case 'name-desc':
        return list.sort((a, b) => byName(b, a))
      case 'added':
        return list.sort((a, b) => b.createdAt - a.createdAt)
      case 'status':
        return list.sort(
          (a, b) => STATUS_ORDER[a.status ?? 'none'] - STATUS_ORDER[b.status ?? 'none'] || byName(a, b)
        )
      default:
        return list
    }
  }, [items, filter, query, sort])

  const ws = useWorkspace.getState()

  const addPdfs = async (files: File[]): Promise<void> => {
    if (!files.length) return
    await importPdfs(files, page.id, { open: false })
  }

  const addItems: MenuItem[] = [
    {
      label: 'PDFs from the computer…',
      icon: FileText,
      hint: 'many at once too',
      onClick: () => void pickFiles('application/pdf,.pdf').then(addPdfs)
    },
    {
      label: 'All PDFs in a folder…',
      icon: FolderInput,
      onClick: () => void pickFolder().then((files) => addPdfs(files.filter(isPdf)))
    },
    { separator: true },
    { label: 'Note', icon: NotebookText, onClick: () => ws.openPage(ws.createPage('note', page.id).id) },
    { label: 'Canvas', icon: LayoutDashboard, onClick: () => ws.openPage(ws.createPage('canvas', page.id).id) },
    {
      label: 'Subfolder',
      icon: FolderPlus,
      onClick: () => {
        const f = ws.createPage('folder', page.id, { title: 'New folder' })
        useWorkspace.setState({ justCreated: null })
        ws.openPage(f.id)
      }
    },
    ...(isExams
      ? [
          { separator: true },
          {
            label: 'Match solutions…',
            icon: KeyRound,
            hint: 'by file name',
            onClick: () =>
              void pickFiles('application/pdf,.pdf').then(async (files) => {
                if (!files.length) return
                const { matched, unmatched } = await matchSolutions(page.id, files)
                toast(
                  unmatched.length
                    ? `${matched} solutions matched, ${unmatched.length} to link by hand (the exam's ⋯ menu)`
                    : `${matched} solutions matched`,
                  matched ? 'success' : 'info'
                )
              })
          }
        ]
      : [])
  ]

  const rowItems = (it: PageMeta): MenuItem[] => {
    const extra: MenuItem[] = []
    if (it.kind === 'pdf') {
      extra.push({
        label: 'Mock exam with the timer',
        icon: Timer,
        onClick: () => {
          ws.openPage(it.id)
          useTimer.getState().start('exam', { pageId: it.id })
        }
      })
      extra.push({
        label: it.solutionAssetId ? 'Change solution…' : 'Link solution…',
        icon: KeyRound,
        onClick: () =>
          void pickFiles('application/pdf,.pdf', false).then((f) => {
            if (f[0]) void attachSolution(it.id, f[0]).then(() => toast('Solution linked', 'success'))
          })
      })
      extra.push({ separator: true })
    }
    return [
      ...extra,
      ...pageMenuItems(it, {
        rename: () => {
          const a = rowMenu?.anchor
          const rect = a instanceof DOMRect ? a : new DOMRect(a?.x ?? 200, a?.y ?? 200, 0, 0)
          setRenaming({ anchor: rect, id: it.id })
        }
      })
    ]
  }

  return (
    <div
      className={`page-scroll folder-scroll ${dropping ? 'is-dropping' : ''}`}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return
        e.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropping(false)
      }}
      onDrop={(e) => {
        const files = Array.from(e.dataTransfer.files)
        setDropping(false)
        if (!files.length) return
        e.preventDefault()
        void addPdfs(files)
      }}
    >
      <div className="folder-page">
        {subject && (
          <button className="folder-subject" onClick={() => ws.openPage(subject.id)}>
            <PageIcon page={subject} size={15} /> {pageTitle(subject)}
          </button>
        )}
        <PageHeader page={page} compact />

        <div className="folder-progress">
          <ProgressBar progress={progress} height={10} />
          <ProgressSummary progress={progress} />
        </div>

        <div className="folder-toolbar">
          <div className="filter-chips" role="tablist">
            {(['all', ...STATUSES] as Filter[]).map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                className={`chip is-${f} ${filter === f ? 'on' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f !== 'all' && <span className={`status-pill-dot is-${f}`} />}
                {f === 'all' ? 'All' : STATUS_LABEL[f]}
                <span className="chip-count">{counts[f]}</span>
              </button>
            ))}
          </div>
          <div className="folder-search">
            <Search size={14} />
            <input value={query} placeholder="Search by name…" onChange={(e) => setQuery(e.target.value)} />
            {query && (
              <button className="icon-btn small" onClick={() => setQuery('')} title="Clear">
                <X size={13} />
              </button>
            )}
          </div>
          <select className="folder-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} title="Sort">
            {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
          <button className="btn primary small" onClick={(e) => setAddMenu(e.currentTarget.getBoundingClientRect())}>
            <Plus size={15} /> Add
          </button>
        </div>

        {filter === 'all' && !query && folders.length > 0 && (
          <div className="folder-subfolders">
            {folders.map((f) => (
              <SubfolderCard key={f.id} folder={f} />
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <div className="folder-empty">
            <FileText size={30} strokeWidth={1.5} />
            <strong>{isExams ? 'Add the past exam papers' : 'Add lecture notes, notes and lessons'}</strong>
            <span>
              Drag the PDFs here (even 50 at once) or choose a folder on your computer: each one gets its own checkbox
              and status to keep track of what you have done.
            </span>
            <div className="folder-empty-actions">
              <button className="btn primary" onClick={() => void pickFiles('application/pdf,.pdf').then(addPdfs)}>
                <FileText size={15} /> Choose PDFs
              </button>
              <button className="btn" onClick={() => void pickFolder().then((f) => addPdfs(f.filter(isPdf)))}>
                <FolderInput size={15} /> From a folder
              </button>
              <button className="btn" onClick={() => ws.openPage(ws.createPage('note', page.id).id)}>
                <NotebookText size={15} /> New note
              </button>
            </div>
          </div>
        ) : (
          <div className={`folder-list ${isExams ? 'with-score' : ''}`}>
            <div className="folder-head">
              <span />
              <span>Name</span>
              {isExams && <span>Score</span>}
              <span>Time</span>
              <span>Status</span>
              <span />
            </div>
            {visible.map((it) => (
              <div
                key={it.id}
                className={`folder-row is-${it.status ?? 'none'}`}
                {...pageLinkProps(it.id)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setRowMenu({ anchor: { x: e.clientX, y: e.clientY }, page: it })
                }}
              >
                <StatusCheck page={it} />
                <span className="folder-row-name">
                  <PageIcon page={it} size={16} />
                  <span className="folder-row-title">{pageTitle(it)}</span>
                  {it.solutionAssetId && (
                    <span className="badge-solution" title={`Solution: ${it.solutionName ?? ''}`}>
                      <KeyRound size={11} /> solution
                    </span>
                  )}
                </span>
                {isExams && (
                  <input
                    className="folder-score"
                    value={it.score ?? ''}
                    placeholder="—"
                    title="Score or grade of the mock exam"
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => ws.updatePage(it.id, { score: e.target.value })}
                  />
                )}
                <span className="folder-time">{formatMinutes(it.timeSpent)}</span>
                <span onClick={(e) => e.stopPropagation()}>
                  <StatusPill page={it} />
                </span>
                <button
                  className="icon-btn small"
                  title="More actions"
                  onClick={(e) => {
                    e.stopPropagation()
                    setRowMenu({ anchor: e.currentTarget.getBoundingClientRect(), page: it })
                  }}
                >
                  <MoreHorizontal size={15} />
                </button>
              </div>
            ))}
            {visible.length === 0 && (
              <div className="folder-none">
                No items {filter !== 'all' ? `“${STATUS_LABEL[filter]}”` : ''} {query ? `for “${query}”` : ''}
              </div>
            )}
          </div>
        )}
        <div className="page-tail" />
      </div>

      {dropping && <div className="folder-drop">Drop the PDFs to add them to “{pageTitle(page)}”</div>}
      {addMenu && <Menu anchor={addMenu} onClose={() => setAddMenu(null)} items={addItems} />}
      {rowMenu && <Menu anchor={rowMenu.anchor} onClose={() => setRowMenu(null)} items={rowItems(rowMenu.page)} />}
      {renaming && <RenamePopover pageId={renaming.id} anchor={renaming.anchor} onClose={() => setRenaming(null)} />}
    </div>
  )
}

function SubfolderCard({ folder }: { folder: PageMeta }) {
  const pages = useWorkspace((s) => s.pages)
  const progress = useMemo(() => progressOf(pages, folder.id), [pages, folder.id])
  return (
    <button className="subfolder-card" {...pageLinkProps(folder.id)}>
      <span className="subfolder-title">
        <PageIcon page={folder} size={16} /> {pageTitle(folder)}
      </span>
      <ProgressBar progress={progress} height={6} />
      <span className="subfolder-count">
        {progress.done}/{progress.total} done
      </span>
    </button>
  )
}
