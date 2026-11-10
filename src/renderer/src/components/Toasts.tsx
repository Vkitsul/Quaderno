import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useUi } from '@/store/ui'

export function Toasts() {
  const toasts = useUi((s) => s.toasts)
  return createPortal(
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast is-${t.kind}`}>
          <span>{t.text}</span>
          {t.action && (
            <button
              className="toast-action"
              onClick={() => {
                t.action!.run()
                useUi.getState().dismiss(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="toast-close" onClick={() => useUi.getState().dismiss(t.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body
  )
}
