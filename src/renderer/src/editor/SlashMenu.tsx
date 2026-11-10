import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { SlashItem } from './slashItems'

export interface SlashMenuHandle {
  onKeyDown(e: KeyboardEvent): boolean
}

interface Props {
  items: SlashItem[]
  command(item: SlashItem): void
}

export const SlashMenu = forwardRef<SlashMenuHandle, Props>(function SlashMenu({ items, command }, ref) {
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => setIndex(0), [items])

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  useImperativeHandle(ref, () => ({
    onKeyDown(e) {
      if (!items.length) return false
      if (e.key === 'ArrowDown') {
        setIndex((i) => (i + 1) % items.length)
        return true
      }
      if (e.key === 'ArrowUp') {
        setIndex((i) => (i - 1 + items.length) % items.length)
        return true
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        const it = items[index]
        if (it) command(it)
        return true
      }
      return false
    }
  }))

  if (!items.length) {
    return <div className="slash-menu empty">Nessun blocco trovato</div>
  }

  let lastGroup = ''
  return (
    <div className="slash-menu" ref={listRef} onMouseDown={(e) => e.preventDefault()}>
      {items.map((it, i) => {
        const header = it.group !== lastGroup ? it.group : null
        lastGroup = it.group
        const Icon = it.icon
        return (
          <div key={it.id}>
            {header && <div className="slash-group">{header}</div>}
            <button
              data-index={i}
              className={`slash-item ${i === index ? 'is-active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => command(it)}
            >
              <span className="slash-icon">
                <Icon size={18} />
              </span>
              <span className="slash-text">
                <span className="slash-title">{it.title}</span>
                <span className="slash-hint">{it.hint}</span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
})
