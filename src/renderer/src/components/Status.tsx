import { useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { PageMeta, StudyStatus } from '@shared/types'
import { STATUS_LABEL, STATUSES } from '@/lib/study'
import { useWorkspace } from '@/store/workspace'
import { Menu } from './Popover'

/**
 * Progress statuses: "To do", "In progress", "Done".
 *
 * - StatusCheck: the list checkbox (done yes / no);
 * - StatusPill: the colored label, with the menu to choose the status;
 * - StatusDot: the discreet dot in the sidebar.
 */

export function StatusDot({ status, title }: { status: StudyStatus | null | undefined; title?: string }) {
  if (!status) return null
  return <span className={`status-dot is-${status}`} title={title ?? STATUS_LABEL[status]} />
}

export function StatusCheck({ page, size = 18 }: { page: PageMeta; size?: number }) {
  const done = page.status === 'done'
  return (
    <button
      type="button"
      className={`status-check is-${page.status ?? 'none'}`}
      style={{ width: size, height: size }}
      title={done ? 'Mark as to do' : 'Mark as done'}
      onClick={(e) => {
        e.stopPropagation()
        useWorkspace.getState().setStatus(page.id, done ? 'todo' : 'done')
      }}
    >
      {done && <Check size={size - 6} strokeWidth={3} />}
    </button>
  )
}

export function StatusPill({ page, allowRemove = true }: { page: PageMeta; allowRemove?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const status = page.status ?? null
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`status-pill is-${status ?? 'none'}`}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(!open)
        }}
      >
        <span className={`status-pill-dot is-${status ?? 'none'}`} />
        {status ? STATUS_LABEL[status] : 'Add status'}
        <ChevronDown size={12} />
      </button>
      {open && ref.current && (
        <Menu
          anchor={ref.current.getBoundingClientRect()}
          onClose={() => setOpen(false)}
          ignore={[ref.current]}
          items={[
            ...STATUSES.map((s) => ({
              label: STATUS_LABEL[s],
              checked: s === status,
              onClick: () => useWorkspace.getState().setStatus(page.id, s)
            })),
            ...(allowRemove && status
              ? [{ separator: true }, { label: 'Remove status', onClick: () => useWorkspace.getState().setStatus(page.id, null) }]
              : [])
          ]}
        />
      )}
    </>
  )
}
