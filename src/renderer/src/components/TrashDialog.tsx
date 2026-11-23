import { useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { pageTitle, useWorkspace } from '@/store/workspace'
import { useUi } from '@/store/ui'
import { Modal } from './Modal'
import { PageIcon } from './PageIcon'

export function TrashDialog() {
  const open = useUi((s) => s.trashOpen)
  const pages = useWorkspace((s) => s.pages)
  const [confirm, setConfirm] = useState(false)
  const trashed = Object.values(pages)
    .filter((p) => p.trashedAt)
    .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0))
  const close = (): void => {
    setConfirm(false)
    useUi.getState().set({ trashOpen: false })
  }

  return (
    <Modal open={open} onClose={close} title="Trash" className="trash-dialog">
      <div className="modal-body">
        {trashed.length === 0 ? (
          <p className="muted">The trash is empty.</p>
        ) : (
          <div className="trash-list">
            {trashed.map((p) => (
              <div key={p.id} className="trash-row">
                <PageIcon page={p} />
                <span className="trash-title">{pageTitle(p)}</span>
                <span className="trash-date">
                  {new Date(p.trashedAt!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </span>
                <button className="btn small" onClick={() => useWorkspace.getState().restorePage(p.id)}>
                  <RotateCcw size={14} /> Restore
                </button>
                <button
                  className="icon-btn small danger"
                  title="Delete forever"
                  onClick={() => void useWorkspace.getState().purgePage(p.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {trashed.length > 0 && (
        <div className="modal-foot">
          {confirm ? (
            <>
              <span className="muted">The pages and their files will be deleted forever.</span>
              <button className="btn" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  void useWorkspace.getState().emptyTrash()
                  setConfirm(false)
                }}
              >
                Delete all
              </button>
            </>
          ) : (
            <button className="btn danger" onClick={() => setConfirm(true)}>
              Empty trash
            </button>
          )}
        </div>
      )}
    </Modal>
  )
}
