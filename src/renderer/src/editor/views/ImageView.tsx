import { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Captions,
  Maximize2,
  MoveHorizontal,
  Trash2,
  WrapText
} from 'lucide-react'
import { useAssetUrl } from '@/lib/hooks'
import { storage } from '@/lib/storage'
import { useUi } from '@/store/ui'

type Align = 'left' | 'center' | 'right'
type Wrap = 'left' | 'right' | null

export function ImageView({ node, updateAttributes, selected, editor, deleteNode }: ReactNodeViewProps) {
  const { assetId, src, alt, width, align, wrap, caption } = node.attrs as {
    assetId: string | null
    src: string | null
    alt: string
    width: number | null
    align: Align
    wrap: Wrap
    caption: string
  }
  const assetUrl = useAssetUrl(assetId)
  const url = assetId ? assetUrl : src
  const [liveWidth, setLiveWidth] = useState<number | null>(null)
  const [showCaption, setShowCaption] = useState(Boolean(caption))
  const frameRef = useRef<HTMLDivElement>(null)
  const editable = editor.isEditable

  // Le immagini incollate come dati (data:) si spostano nell'archivio, così il
  // documento resta leggero.
  useEffect(() => {
    if (assetId || !src?.startsWith('data:')) return
    let alive = true
    void fetch(src)
      .then((r) => r.blob())
      .then((b) => storage.putAsset(b, alt || 'immagine incollata'))
      .then((meta) => alive && updateAttributes({ assetId: meta.id, src: null }))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [assetId, src])

  function startResize(e: React.PointerEvent, side: 'left' | 'right'): void {
    e.preventDefault()
    e.stopPropagation()
    const frame = frameRef.current
    if (!frame) return
    const startX = e.clientX
    const startW = frame.getBoundingClientRect().width
    const maxW = (editor.view.dom as HTMLElement).clientWidth
    // Centrata, l'immagine cresce da entrambi i lati: il bordo deve seguire il mouse.
    const factor = align === 'center' && !wrap ? 2 : 1
    let latest = startW
    const move = (ev: PointerEvent): void => {
      const dx = (ev.clientX - startX) * (side === 'right' ? 1 : -1) * factor
      latest = Math.round(Math.max(60, Math.min(maxW, startW + dx)))
      setLiveWidth(latest)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('is-resizing')
      setLiveWidth(null)
      updateAttributes({ width: latest >= maxW - 2 ? null : latest })
    }
    document.body.classList.add('is-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const w = liveWidth ?? width
  const cls = [
    'media-block',
    'image-block',
    `align-${align}`,
    wrap ? `wrap-${wrap}` : '',
    selected ? 'is-selected' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <NodeViewWrapper className={cls} style={wrap && w ? { width: `${w}px` } : undefined}>
      <div
        className="media-frame"
        ref={frameRef}
        style={{ width: w ? `${w}px` : undefined }}
        data-drag-handle=""
        onDoubleClick={() => url && useUi.getState().set({ lightbox: url })}
      >
        {url ? (
          <img src={url} alt={alt} draggable={false} />
        ) : (
          <div className="media-placeholder">Caricamento dell'immagine…</div>
        )}
        {editable && (
          <>
            <div className="resize-handle side left" onPointerDown={(e) => startResize(e, 'left')} />
            <div className="resize-handle side right" onPointerDown={(e) => startResize(e, 'right')} />
          </>
        )}
        {selected && editable && (
          <div className="media-toolbar" contentEditable={false} onMouseDown={(e) => e.preventDefault()}>
            <button
              className={!wrap && align === 'left' ? 'on' : ''}
              title="Allinea a sinistra"
              onClick={() => updateAttributes({ align: 'left', wrap: null })}
            >
              <AlignLeft size={15} />
            </button>
            <button
              className={!wrap && align === 'center' ? 'on' : ''}
              title="Centra"
              onClick={() => updateAttributes({ align: 'center', wrap: null })}
            >
              <AlignCenter size={15} />
            </button>
            <button
              className={!wrap && align === 'right' ? 'on' : ''}
              title="Allinea a destra"
              onClick={() => updateAttributes({ align: 'right', wrap: null })}
            >
              <AlignRight size={15} />
            </button>
            <span className="sep" />
            <button
              className={wrap === 'left' ? 'on' : ''}
              title="A sinistra, con il testo intorno"
              onClick={() => updateAttributes({ wrap: wrap === 'left' ? null : 'left', width: width ?? 320 })}
            >
              <WrapText size={15} />
            </button>
            <button
              className={wrap === 'right' ? 'on' : ''}
              title="A destra, con il testo intorno"
              onClick={() => updateAttributes({ wrap: wrap === 'right' ? null : 'right', width: width ?? 320 })}
            >
              <WrapText size={15} style={{ transform: 'scaleX(-1)' }} />
            </button>
            <button title="Larghezza piena" onClick={() => updateAttributes({ width: null, wrap: null })}>
              <MoveHorizontal size={15} />
            </button>
            <span className="sep" />
            <button
              className={showCaption ? 'on' : ''}
              title="Didascalia"
              onClick={() => {
                if (showCaption) updateAttributes({ caption: '' })
                setShowCaption(!showCaption)
              }}
            >
              <Captions size={15} />
            </button>
            <button title="Apri a schermo intero" onClick={() => url && useUi.getState().set({ lightbox: url })}>
              <Maximize2 size={15} />
            </button>
            <button title="Elimina" className="danger" onClick={() => deleteNode()}>
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>
      {(showCaption || caption) && (
        <input
          className="media-caption"
          style={{ width: w ? `${w}px` : undefined }}
          value={caption}
          placeholder="Scrivi una didascalia…"
          readOnly={!editable}
          onChange={(e) => updateAttributes({ caption: e.target.value })}
        />
      )}
    </NodeViewWrapper>
  )
}
