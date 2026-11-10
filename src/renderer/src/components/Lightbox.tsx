import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useUi } from '@/store/ui'

/** Immagine a schermo intero; rotellina per ingrandire, trascinamento per spostarla. */
export function Lightbox() {
  const url = useUi((s) => s.lightbox)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })

  useEffect(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
    if (!url) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') useUi.getState().set({ lightbox: null })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [url])

  if (!url) return null
  return createPortal(
    <div
      className="lightbox"
      onWheel={(e) => setZoom((z) => Math.max(0.2, Math.min(8, z * Math.exp(-e.deltaY / 400))))}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          useUi.getState().set({ lightbox: null })
          return
        }
        e.preventDefault()
        const start = { x: e.clientX - pan.x, y: e.clientY - pan.y }
        const move = (ev: MouseEvent): void => setPan({ x: ev.clientX - start.x, y: ev.clientY - start.y })
        const up = (): void => {
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', up)
        }
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', up)
      }}
    >
      <img
        src={url}
        alt=""
        draggable={false}
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
      />
      <button className="lightbox-close" onClick={() => useUi.getState().set({ lightbox: null })} title="Chiudi (Esc)">
        <X size={20} />
      </button>
    </div>,
    document.body
  )
}
