import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ArrowLeft, ArrowRight, Check, ChevronsRight, Loader2, MoreHorizontal, Star, AlertTriangle } from 'lucide-react'
import { ancestorsOf, historyStep, pageTitle, useWorkspace } from '@/store/workspace'
import { useSettings } from '@/store/settings'
import { onSaveState } from '@/store/content'
import { pageMenuItems } from '@/lib/pageMenu'
import { Menu, Popover, type Anchor } from './Popover'
import { EmojiPicker } from './EmojiPicker'
import { PageIcon } from './PageIcon'
import { StatusPill } from './Status'
import { StudyTimer } from './StudyTimer'
import { isTrackable } from '@/lib/study'
import { BACK_KEY, FORWARD_KEY, kbd } from '@/lib/platform'
import { openFromClick } from '@/lib/pageLinks'

function SaveIndicator() {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null
    const off = onSaveState((s) => {
      if (t) clearTimeout(t)
      setState(s)
      if (s === 'saved') t = setTimeout(() => setState('idle'), 1800)
    })
    return () => {
      off()
      if (t) clearTimeout(t)
    }
  }, [])
  if (state === 'idle') return null
  return (
    <span className={`save-indicator is-${state}`}>
      {state === 'saving' && <Loader2 size={13} className="spin" />}
      {state === 'saved' && <Check size={13} />}
      {state === 'error' && <AlertTriangle size={13} />}
      {state === 'saving' ? 'Salvataggio…' : state === 'saved' ? 'Salvato' : 'Errore di salvataggio'}
    </span>
  )
}

export function Topbar() {
  const sidebarOpen = useSettings((s) => s.sidebarOpen)
  const page = useWorkspace((s) => (s.activeId ? s.pages[s.activeId] : undefined))
  const crumbs = useWorkspace(useShallow((s) => (s.activeId ? ancestorsOf(s.pages, s.activeId) : [])))
  const canBack = useWorkspace((s) => historyStep(s, -1) !== null)
  const canForward = useWorkspace((s) => historyStep(s, 1) !== null)
  const [menu, setMenu] = useState<Anchor | null>(null)
  const [rename, setRename] = useState<DOMRect | null>(null)

  return (
    <header className="topbar">
      {!sidebarOpen && (
        <button
          className="icon-btn"
          title={kbd('Apri la barra laterale (Ctrl+\\)')}
          onClick={() => useSettings.getState().set({ sidebarOpen: true })}
        >
          <ChevronsRight size={17} />
        </button>
      )}
      <button className="icon-btn" disabled={!canBack} title={`Indietro (${BACK_KEY})`} onClick={() => useWorkspace.getState().goBack()}>
        <ArrowLeft size={16} />
      </button>
      <button
        className="icon-btn"
        disabled={!canForward}
        title={`Avanti (${FORWARD_KEY})`}
        onClick={() => useWorkspace.getState().goForward()}
      >
        <ArrowRight size={16} />
      </button>

      <nav className="crumbs">
        {page &&
          [...crumbs, page].map((p, i, all) => (
            <span key={p.id} className="crumb-wrap">
              <button
                className="crumb"
                title={i === all.length - 1 ? 'Clicca per rinominare' : undefined}
                onClick={(e) => {
                  if (i === all.length - 1) setRename(e.currentTarget.getBoundingClientRect())
                  else openFromClick(e, p.id)
                }}
                onAuxClick={(e) => {
                  if (e.button === 1 && i < all.length - 1) openFromClick(e, p.id)
                }}
              >
                <PageIcon page={p} size={14} />
                <span className="crumb-title">{pageTitle(p)}</span>
              </button>
              {i < all.length - 1 && <span className="crumb-sep">/</span>}
            </span>
          ))}
      </nav>

      <div className="topbar-right">
        <SaveIndicator />
        {page && page.status && isTrackable(page) && <StatusPill page={page} />}
        <StudyTimer />
        {page && (
          <>
            <button
              className={`icon-btn ${page.favorite ? 'is-fav' : ''}`}
              title={page.favorite ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'}
              onClick={() => useWorkspace.getState().updatePage(page.id, { favorite: !page.favorite })}
            >
              <Star size={16} fill={page.favorite ? 'currentColor' : 'none'} />
            </button>
            <button className="icon-btn" title="Altre azioni" onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}>
              <MoreHorizontal size={17} />
            </button>
          </>
        )}
      </div>

      {rename && page && <RenamePopover pageId={page.id} anchor={rename} onClose={() => setRename(null)} />}

      {menu && page && (
        <Menu
          anchor={menu}
          onClose={() => setMenu(null)}
          items={[
            ...(page.kind === 'note'
              ? [
                  {
                    label: page.fullWidth ? 'Larghezza normale' : 'Larghezza piena',
                    checked: Boolean(page.fullWidth),
                    onClick: () => useWorkspace.getState().updatePage(page.id, { fullWidth: !page.fullWidth })
                  },
                  { separator: true }
                ]
              : []),
            ...pageMenuItems(page)
          ]}
        />
      )}
    </header>
  )
}

/** Rinomina la pagina aperta: titolo e icona, direttamente dalla barra in alto. */
export function RenamePopover({ pageId, anchor, onClose }: { pageId: string; anchor: DOMRect; onClose(): void }) {
  const page = useWorkspace((s) => s.pages[pageId])
  const [value, setValue] = useState(page?.title ?? '')
  const [emoji, setEmoji] = useState<DOMRect | null>(null)
  if (!page) return null
  const commit = (): void => {
    useWorkspace.getState().updatePage(pageId, { title: value.replace(/\s+/g, ' ').trim() })
    onClose()
  }
  return (
    <>
      <Popover anchor={anchor} onClose={commit} className="rename-popover">
        <button className="rename-icon" title="Cambia icona" onClick={(e) => setEmoji(e.currentTarget.getBoundingClientRect())}>
          <PageIcon page={page} size={18} />
        </button>
        <input
          autoFocus
          value={value}
          placeholder={pageTitle({ ...page, title: '' })}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
          }}
        />
      </Popover>
      {emoji && (
        <EmojiPicker
          anchor={emoji}
          onClose={() => setEmoji(null)}
          onPick={(icon) => useWorkspace.getState().updatePage(pageId, { icon })}
        />
      )}
    </>
  )
}
