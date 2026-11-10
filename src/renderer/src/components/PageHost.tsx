import { useEffect, useRef } from 'react'
import { tabPage, useWorkspace } from '@/store/workspace'
import { TabActiveContext } from '@/lib/tabActive'
import { NotePage } from '@/pages/NotePage'
import { PdfPage } from '@/pages/PdfPage'
import { CanvasPage } from '@/pages/CanvasPage'
import { FolderPage } from '@/pages/FolderPage'
import { SubjectPage } from '@/pages/SubjectPage'
import { HomePage } from '@/pages/HomePage'

/**
 * Quante schede restano montate (la visibile più le ultime usate). Tornando su
 * una di queste la si ritrova all'istante, con il PDF allo stesso punto; le
 * altre si ricaricano quando le si riapre.
 */
const KEEP_ALIVE = 5

export function PageHost() {
  const tabs = useWorkspace((s) => s.tabs)
  const activeKey = useWorkspace((s) => s.tabs[s.activeTab]?.key)

  // Schede usate di recente (la prima è quella visibile).
  const recent = useRef<string[]>([])
  if (activeKey && recent.current[0] !== activeKey) {
    recent.current = [activeKey, ...recent.current.filter((k) => k !== activeKey)]
  }
  recent.current = recent.current.filter((k) => tabs.some((t) => t.key === k)).slice(0, KEEP_ALIVE)

  // Ordine di montaggio stabile: cambiare scheda non sposta i nodi già presenti
  // (spostarli farebbe perdere la posizione di lettura).
  const mounted = useRef<string[]>([])
  const keep = new Set(recent.current)
  mounted.current = [
    ...mounted.current.filter((k) => keep.has(k)),
    ...recent.current.filter((k) => !mounted.current.includes(k))
  ]

  return (
    <div className="page-host">
      {mounted.current.map((key) => {
        const tab = tabs.find((t) => t.key === key)
        if (!tab) return null
        const pageId = tabPage(tab)
        return <TabPane key={`${key}:${pageId ?? 'home'}`} pageId={pageId} active={key === activeKey} />
      })}
    </div>
  )
}

function TabPane({ pageId, active }: { pageId: string | null; active: boolean }) {
  const page = useWorkspace((s) => (pageId ? s.pages[pageId] : undefined))
  const ref = useRef<HTMLDivElement>(null)

  // Una scheda che si nasconde non deve tenere il cursore: si scriverebbe alla cieca.
  useEffect(() => {
    if (active) return
    const focused = document.activeElement
    if (focused instanceof HTMLElement && ref.current?.contains(focused)) focused.blur()
  }, [active])

  let body
  if (!page || page.trashedAt) body = <HomePage />
  else if (page.kind === 'pdf') body = <PdfPage page={page} />
  else if (page.kind === 'canvas') body = <CanvasPage page={page} />
  else if (page.kind === 'folder') body = <FolderPage page={page} />
  else if (page.kind === 'subject') body = <SubjectPage page={page} />
  else body = <NotePage page={page} />

  return (
    <TabActiveContext.Provider value={active}>
      <div ref={ref} className={`tab-pane ${active ? 'is-active' : ''}`} aria-hidden={!active}>
        {body}
      </div>
    </TabActiveContext.Provider>
  )
}
