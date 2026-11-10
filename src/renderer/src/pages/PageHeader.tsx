import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SmilePlus } from 'lucide-react'
import type { PageMeta } from '@shared/types'
import { DEFAULT_TITLES, useWorkspace } from '@/store/workspace'
import { EmojiPicker } from '@/components/EmojiPicker'
import type { Anchor } from '@/components/Popover'

interface Props {
  page: PageMeta
  /** Invio nel titolo: si passa al contenuto. */
  onEnter?(): void
  compact?: boolean
}

/** Icona e titolo grande in cima alla pagina, modificabili sul posto. */
export function PageHeader({ page, onEnter, compact }: Props) {
  const [emoji, setEmoji] = useState<Anchor | null>(null)
  const [title, setTitle] = useState(page.title)
  const ref = useRef<HTMLTextAreaElement>(null)
  const justCreated = useWorkspace((s) => s.justCreated === page.id)

  // Il titolo cambiato altrove (barra laterale) si riflette qui.
  useEffect(() => {
    if (document.activeElement !== ref.current) setTitle(page.title)
  }, [page.title])

  useEffect(() => {
    if (!justCreated) return
    ref.current?.focus()
    useWorkspace.setState({ justCreated: null })
  }, [justCreated])

  // Il campo del titolo cresce con il testo: si rimisura a ogni modifica, quando
  // cambia la larghezza della colonna e quando il carattere finisce di caricarsi.
  useLayoutEffect(() => {
    const ta = ref.current
    if (!ta) return
    const fit = (): void => {
      ta.style.height = '0px'
      ta.style.height = `${ta.scrollHeight}px`
    }
    fit()
    let lastWidth = ta.clientWidth
    const ro = new ResizeObserver(() => {
      if (ta.clientWidth !== lastWidth) {
        lastWidth = ta.clientWidth
        fit()
      }
    })
    ro.observe(ta)
    void document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [title, compact])

  const commit = (value: string): void => {
    useWorkspace.getState().updatePage(page.id, { title: value.replace(/\s+/g, ' ').trim() })
  }

  return (
    <div className={`page-header ${compact ? 'is-compact' : ''}`}>
      {page.icon ? (
        <button
          className="page-header-icon"
          title="Cambia icona"
          onClick={(e) => setEmoji(e.currentTarget.getBoundingClientRect())}
        >
          {page.icon}
        </button>
      ) : (
        <button
          className="page-header-add-icon"
          onClick={(e) => setEmoji(e.currentTarget.getBoundingClientRect())}
        >
          <SmilePlus size={15} /> Aggiungi icona
        </button>
      )}
      <textarea
        ref={ref}
        className="page-title"
        rows={1}
        value={title}
        placeholder={DEFAULT_TITLES[page.kind]}
        spellCheck={false}
        onChange={(e) => {
          // Il titolo è una riga sola: un a capo incollato o digitato porta al testo.
          const value = e.target.value
          const nl = value.indexOf('\n')
          const clean = nl >= 0 ? value.slice(0, nl) : value
          setTitle(clean)
          commit(clean)
          if (nl >= 0) onEnter?.()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === title.length)) {
            e.preventDefault()
            onEnter?.()
          }
        }}
      />
      {emoji && (
        <EmojiPicker
          anchor={emoji}
          onClose={() => setEmoji(null)}
          onPick={(icon) => useWorkspace.getState().updatePage(page.id, { icon })}
        />
      )}
    </div>
  )
}
