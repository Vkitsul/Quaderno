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
    <Modal open={open} onClose={close} title="Cestino" className="trash-dialog">
      <div className="modal-body">
        {trashed.length === 0 ? (
          <p className="muted">Il cestino è vuoto.</p>
        ) : (
          <div className="trash-list">
            {trashed.map((p) => (
              <div key={p.id} className="trash-row">
                <PageIcon page={p} />
                <span className="trash-title">{pageTitle(p)}</span>
                <span className="trash-date">
                  {new Date(p.trashedAt!).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
                </span>
                <button className="btn small" onClick={() => useWorkspace.getState().restorePage(p.id)}>
                  <RotateCcw size={14} /> Ripristina
                </button>
                <button
                  className="icon-btn small danger"
                  title="Elimina per sempre"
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
              <span className="muted">Le pagine e i loro file verranno eliminati per sempre.</span>
              <button className="btn" onClick={() => setConfirm(false)}>
                Annulla
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  void useWorkspace.getState().emptyTrash()
                  setConfirm(false)
                }}
              >
                Elimina tutto
              </button>
            </>
          ) : (
            <button className="btn danger" onClick={() => setConfirm(true)}>
              Svuota il cestino
            </button>
          )}
        </div>
      )}
    </Modal>
  )
}
