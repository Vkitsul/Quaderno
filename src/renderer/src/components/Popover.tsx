import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'

/**
 * Small floating window anchored to a point or a rectangle of the screen.
 * It moves by itself to stay inside the window and closes with Esc or by
 * clicking outside.
 */

export type Anchor = DOMRect | { x: number; y: number }

interface PopoverProps {
  anchor: Anchor
  onClose(): void
  children: ReactNode
  className?: string
  placement?: 'below' | 'right' | 'above'
  /** Do not close when clicking these elements (for example the button that opened the menu). */
  ignore?: (HTMLElement | null)[]
}

function toRect(a: Anchor): DOMRect {
  return a instanceof DOMRect ? a : new DOMRect(a.x, a.y, 0, 0)
}

export function Popover({ anchor, onClose, children, className, placement = 'below', ignore }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = toRect(anchor)
    const w = el.offsetWidth
    const h = el.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    let left: number
    let top: number
    if (placement === 'right') {
      left = r.right + 4
      top = r.top - 6
      if (left + w > vw - 8) left = r.left - w - 4
    } else if (placement === 'above') {
      left = r.left
      top = r.top - h - 6
      if (top < 8) top = r.bottom + 6
    } else {
      left = r.left
      top = r.bottom + 6
      if (top + h > vh - 8) top = Math.max(8, r.top - h - 6)
    }
    left = Math.max(8, Math.min(left, vw - w - 8))
    top = Math.max(8, Math.min(top, vh - h - 8))
    setPos({ left, top })
  }, [anchor, placement])

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (ref.current?.contains(t)) return
      if (ignore?.some((el) => el?.contains(t))) return
      // Submenus live in separate portals: clicking them does not close the parent menu.
      if ((t as HTMLElement).closest?.('.popover')) return
      closeRef.current()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    const onBlur = (): void => closeRef.current()
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  return createPortal(
    <div
      ref={ref}
      className={`popover ${className ?? ''}`}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
    >
      {children}
    </div>,
    document.body
  )
}

export interface MenuItem {
  label?: string
  icon?: LucideIcon
  hint?: string
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  separator?: boolean
  heading?: string
  onClick?(): void
  submenu?: MenuItem[]
}

interface MenuProps {
  items: MenuItem[]
  anchor: Anchor
  onClose(): void
  placement?: 'below' | 'right' | 'above'
  ignore?: (HTMLElement | null)[]
}

export function Menu({ items, anchor, onClose, placement, ignore }: MenuProps) {
  const [sub, setSub] = useState<{ index: number; rect: DOMRect } | null>(null)
  return (
    <Popover anchor={anchor} onClose={onClose} className="menu" placement={placement} ignore={ignore}>
      {/* The mousedown must not take the focus away from the editor the menu was opened from. */}
      <div onMouseDown={(e) => e.preventDefault()}>
      {items.map((it, i) => {
        if (it.separator) return <div key={i} className="menu-sep" />
        if (it.heading) return <div key={i} className="menu-heading">{it.heading}</div>
        const Icon = it.icon
        return (
          <button
            key={i}
            className={`menu-item ${it.danger ? 'danger' : ''} ${sub?.index === i ? 'is-open' : ''}`}
            disabled={it.disabled}
            onMouseEnter={(e) => {
              if (it.submenu) setSub({ index: i, rect: e.currentTarget.getBoundingClientRect() })
              else setSub(null)
            }}
            onClick={(e) => {
              if (it.submenu) {
                setSub({ index: i, rect: e.currentTarget.getBoundingClientRect() })
                return
              }
              onClose()
              it.onClick?.()
            }}
          >
            <span className="menu-icon">{Icon ? <Icon size={16} /> : it.checked ? '✓' : null}</span>
            <span className="menu-label">{it.label}</span>
            {it.hint && <span className="menu-hint">{it.hint}</span>}
            {it.submenu && <ChevronRight size={14} className="menu-chevron" />}
          </button>
        )
      })}
      </div>
      {sub && items[sub.index]?.submenu && (
        <Menu
          items={items[sub.index].submenu!}
          anchor={sub.rect}
          placement="right"
          onClose={() => {
            setSub(null)
            onClose()
          }}
        />
      )}
    </Popover>
  )
}
