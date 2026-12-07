import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, ScrollText, X } from 'lucide-react'
import type { PageMeta } from '@shared/types'
import { isInTrash, pageTitle, useWorkspace } from '@/store/workspace'
import { useUi } from '@/store/ui'
import { pdfFilter, useSettings } from '@/store/settings'
import { usePdfDoc } from '@/lib/hooks'
import { subjectOf } from '@/lib/study'
import { useSubjectCourse } from '@/course/links'
import { PdfView, type PdfViewApi } from '@/pdf/PdfView'

/**
 * The cheat sheet of the subject being studied, over any page of it: F2 shows
 * it, F2 again hides it, and it opens again where it was left.
 */

export const CHEAT_KEY = 'F2'

const CHEAT_NAME = /cheat|formulari|riassunt|\bcs/i

/** PDFs of a subject, the likely cheat sheets first. */
function subjectPdfs(pages: Record<string, PageMeta>, subjectId: string): PageMeta[] {
  return Object.values(pages)
    .filter((p) => p.kind === 'pdf' && p.assetId && !isInTrash(pages, p.id) && subjectOf(pages, p.id)?.id === subjectId)
    .sort((a, b) => Number(CHEAT_NAME.test(b.title)) - Number(CHEAT_NAME.test(a.title)) || a.title.localeCompare(b.title))
}

/**
 * The cheat sheet of the subject of a page: the PDF chosen for the subject,
 * else the one named by its guided course, else a PDF called like a cheat sheet.
 */
export function useCheatSheet(pageId: string | null): { subject: PageMeta | null; sheet: PageMeta | null; pdfs: PageMeta[] } {
  const pages = useWorkspace((s) => s.pages)
  const subject = subjectOf(pages, pageId)
  const course = useSubjectCourse(pageId ?? '')
  return useMemo(() => {
    if (!subject) return { subject: null, sheet: null, pdfs: [] }
    const pdfs = subjectPdfs(pages, subject.id)
    const chosen = subject.cheatSheetId ? pdfs.find((p) => p.id === subject.cheatSheetId) : undefined
    const key = course?.data.pack.cheatSheet
    const fromCourse = key ? course?.materials[key] : undefined
    const guess = pdfs.find((p) => CHEAT_NAME.test(p.title))
    return { subject, sheet: chosen ?? fromCourse ?? guess ?? null, pdfs }
  }, [pages, subject, course])
}

export function toggleCheatSheet(): void {
  const ui = useUi.getState()
  ui.set({ cheatOpen: !ui.cheatOpen })
}

export function CheatSheetOverlay() {
  const open = useUi((s) => s.cheatOpen)
  const activeId = useWorkspace((s) => s.activeId)
  const { subject, sheet, pdfs } = useCheatSheet(activeId)
  // Once opened it stays mounted (hidden): the next F2 finds it at the same page.
  const [shown, setShown] = useState<string | null>(null)
  if (open && sheet && shown !== sheet.id) setShown(sheet.id)

  if (!open && !shown) return null
  const close = (): void => useUi.getState().set({ cheatOpen: false })
  const choose = (id: string): void => {
    if (subject) useWorkspace.getState().updatePage(subject.id, { cheatSheetId: id || null })
  }

  return (
    <div className={`cheat-overlay ${open ? '' : 'is-hidden'}`} aria-hidden={!open}>
      {sheet && shown === sheet.id ? (
        <CheatView key={sheet.id} sheet={sheet} pdfs={pdfs} onChoose={choose} onClose={close} />
      ) : (
        <div className="cheat-empty">
          <div className="cheat-head">
            <ScrollText size={15} className="solution-icon" />
            <span className="solution-name">Cheat sheet</span>
            <button className="icon-btn small" title={`Close (${CHEAT_KEY})`} onClick={close}>
              <X size={15} />
            </button>
          </div>
          <div className="cheat-msg">
            {!subject ? (
              <p>Open a page of a subject: {CHEAT_KEY} shows the cheat sheet of that subject.</p>
            ) : pdfs.length ? (
              <>
                <p>Which PDF of {pageTitle(subject)} is your cheat sheet?</p>
                <div className="cheat-pick">
                  {pdfs.map((p) => (
                    <button key={p.id} className="btn small" onClick={() => choose(p.id)}>
                      {pageTitle(p)}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p>{pageTitle(subject)} has no PDF yet: import your cheat sheet into the subject, then press {CHEAT_KEY} again.</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function CheatView({
  sheet,
  pdfs,
  onChoose,
  onClose
}: {
  sheet: PageMeta
  pdfs: PageMeta[]
  onChoose(id: string): void
  onClose(): void
}) {
  const load = usePdfDoc(sheet.assetId)
  const view = useSettings((s) => s.pdf)
  const apiRef = useRef<PdfViewApi | null>(null)
  const [cur, setCur] = useState(1)
  const [total, setTotal] = useState(0)

  return (
    <>
      <div className="cheat-head">
        <ScrollText size={15} className="solution-icon" />
        <select className="cheat-select" value={sheet.id} onChange={(e) => onChoose(e.target.value)} title="Choose the cheat sheet of this subject">
          {pdfs.map((p) => (
            <option key={p.id} value={p.id}>
              {pageTitle(p)}
            </option>
          ))}
        </select>
        <button className="icon-btn small" title="Previous page" onClick={() => apiRef.current?.prev()}>
          <ChevronLeft size={15} />
        </button>
        <span className="solution-page">
          {cur}/{total || '…'}
        </span>
        <button className="icon-btn small" title="Next page" onClick={() => apiRef.current?.next()}>
          <ChevronRight size={15} />
        </button>
        <button className="icon-btn small" title="Zoom out" onClick={() => apiRef.current?.zoomOut()}>
          <Minus size={15} />
        </button>
        <button className="icon-btn small" title="Zoom in" onClick={() => apiRef.current?.zoomIn()}>
          <Plus size={15} />
        </button>
        <button className="icon-btn small" title={`Hide (${CHEAT_KEY})`} onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="solution-body">
        {load.status === 'ready' && (
          <PdfView
            doc={load.doc}
            initialScale="page-width"
            filter={pdfFilter(view)}
            dark={view.invert >= 0.5}
            onReady={(api) => (apiRef.current = api)}
            onPageChange={(p, t) => {
              setCur(p)
              setTotal(t)
            }}
          />
        )}
        {load.status === 'loading' && <div className="pdf-embed-msg">Opening the cheat sheet…</div>}
        {load.status === 'error' && <div className="pdf-embed-msg error">{load.error}</div>}
      </div>
    </>
  )
}
