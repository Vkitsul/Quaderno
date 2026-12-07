import { useCallback, useEffect, useRef, useState } from 'react'
import { useTabActiveRef } from '@/lib/tabActive'
import type { Editor } from '@tiptap/react'
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Minus,
  NotebookPen,
  PanelLeft,
  Plus,
  RotateCw,
  Scissors,
  Search,
  Trash2,
  MessageSquarePlus,
  Quote,
  X,
  ChevronUp,
  ChevronDown,
  KeyRound,
  Compass
} from 'lucide-react'
import type { DocJSON, Highlight, HighlightColor, NormRect, PageMeta, PdfState } from '@shared/types'
import { usePdfDoc } from '@/lib/hooks'
import { renderRegion } from '@/lib/pdfjs'
import { storage } from '@/lib/storage'
import { newId } from '@/lib/ids'
import { pdfFilter, useSettings } from '@/store/settings'
import { updateContent } from '@/store/content'
import { pageTitle, useWorkspace } from '@/store/workspace'
import { toast } from '@/store/ui'
import { PdfView, type FindResult, type PdfViewApi, type TextSelectionInfo } from '@/pdf/PdfView'
import { ReadingControls } from '@/pdf/ReadingControls'
import { PdfSidePanel, type SideTab } from '@/pdf/PdfSidePanel'
import { PdfNotesPanel } from '@/pdf/PdfNotesPanel'
import { SolutionPanel } from '@/pdf/SolutionPanel'
import { CoursePanel, RunningExercise, unitsOnPage, usePdfCourseInfo } from '@/pdf/CoursePanel'
import { useSubjectCourse } from '@/course/links'
import { pickFiles } from '@/lib/files'
import { attachSolution } from '@/lib/actions'
import { Popover } from '@/components/Popover'
import { usePageContent } from './usePageContent'
import { kbd } from '@/lib/platform'

const COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'pink', 'orange']
const COLOR_NAMES: Record<HighlightColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Light blue',
  pink: 'Pink',
  orange: 'Orange'
}

const ZOOMS: [string, string][] = [
  ['page-width', 'Page width'],
  ['page-fit', 'Whole page'],
  ['page-actual', 'Actual size'],
  ['0.5', '50%'],
  ['0.75', '75%'],
  ['1', '100%'],
  ['1.25', '125%'],
  ['1.5', '150%'],
  ['2', '200%'],
  ['3', '300%']
]

export function PdfPage({ page }: { page: PageMeta }) {
  const content = usePageContent(page.id)
  const load = usePdfDoc(page.assetId)

  if (!content || load.status === 'loading') {
    return <div className="pdf-page is-loading">Opening PDF…</div>
  }
  if (load.status === 'error') {
    return (
      <div className="pdf-page is-error">
        <p>{load.error}</p>
      </div>
    )
  }
  return <Reader key={page.id} page={page} doc={load.doc} initial={content.pdf ?? { highlights: [] }} />
}

type Popup =
  | { kind: 'selection'; info: TextSelectionInfo }
  | { kind: 'highlight'; h: Highlight; anchor: DOMRect }
  | null

function Reader({ page, doc, initial }: { page: PageMeta; doc: import('pdfjs-dist').PDFDocumentProxy; initial: PdfState }) {
  const view = useSettings((s) => s.pdf)
  const notesOpen = useSettings((s) => s.pdfNotesOpen)
  const notesWidth = useSettings((s) => s.pdfNotesWidth)
  const sideOpen = useSettings((s) => s.pdfSidebarOpen)
  const [state, setState] = useState<PdfState>(initial)
  const stateRef = useRef(state)
  const apiRef = useRef<PdfViewApi | null>(null)
  const visibleRef = useTabActiveRef()
  const notesEditor = useRef<Editor | null>(null)
  const [pageNum, setPageNum] = useState(initial.lastPage ?? 1)
  const pageNumRef = useRef(pageNum)
  pageNumRef.current = pageNum
  const [pageInput, setPageInput] = useState(String(initial.lastPage ?? 1))
  const [scale, setScale] = useState<{ value: number; preset?: string }>({ value: 1, preset: initial.scaleValue })
  const [spread, setSpread] = useState(false)
  const [tab, setTab] = useState<SideTab>('thumbs')
  const [popup, setPopup] = useState<Popup>(null)
  const [cropMode, setCropMode] = useState(false)
  // Right panel: notes or the exam's solution.
  const [rightTab, setRightTab] = useState<'notes' | 'solution' | 'course'>('notes')
  const hasSolution = Boolean(page.solutionAssetId)
  // The guided course of the subject, if this PDF is one of its materials.
  const course = usePdfCourseInfo(useSubjectCourse(page.id), page)
  const showRight = (tab: 'notes' | 'solution' | 'course'): void => {
    setRightTab(tab)
    if (!useSettings.getState().pdfNotesOpen) useSettings.getState().set({ pdfNotesOpen: true })
  }
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findResult, setFindResult] = useState<FindResult | null>(null)
  const findRef = useRef<HTMLInputElement>(null)
  const filter = pdfFilter(view)
  const dark = view.invert >= 0.5

  // --- Saving the PDF state ------------------------------------------------
  const save = useCallback(
    (patch: Partial<PdfState>) => {
      const next = { ...stateRef.current, ...patch }
      stateRef.current = next
      setState(next)
      updateContent(page.id, { pdf: next })
    },
    [page.id]
  )

  // Last page read and zoom are remembered (without saving at every pixel of scrolling).
  useEffect(() => {
    const t = setTimeout(() => {
      if (stateRef.current.lastPage !== pageNum) save({ lastPage: pageNum })
    }, 700)
    return () => clearTimeout(t)
  }, [pageNum, save])

  // --- Jumps requested by other pages ("📄 p. 12" references) -------------
  const jump = useWorkspace((s) => (s.pdfJump?.pageId === page.id ? s.pdfJump : null))
  useEffect(() => {
    if (!jump) return
    const go = (): void => {
      const api = apiRef.current
      if (!api) {
        setTimeout(go, 100)
        return
      }
      api.goToPage(jump.page)
      // From quick search: the searched word is highlighted too.
      if (jump.query) {
        setFindOpen(true)
        setFindQuery(jump.query)
      }
    }
    go()
    useWorkspace.setState({ pdfJump: null })
  }, [jump?.nonce])

  // --- Keyboard shortcuts --------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const api = apiRef.current
      if (!api || !visibleRef.current) return
      const mod = e.ctrlKey || e.metaKey
      const t = e.target as HTMLElement
      const typing = t.closest('input, textarea, select, [contenteditable="true"]')
      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFindOpen(true)
        requestAnimationFrame(() => findRef.current?.select())
      } else if (mod && (e.key === '+' || e.key === '=')) {
        e.preventDefault()
        api.zoomIn()
      } else if (mod && e.key === '-') {
        e.preventDefault()
        api.zoomOut()
      } else if (mod && e.key === '0') {
        e.preventDefault()
        api.setScale('page-width')
      } else if (!typing && !mod && !e.altKey) {
        // Left/right arrows: previous/next page (up and down scroll normally).
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          api.next()
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          api.prev()
        } else if (e.key === 'Escape') {
          setCropMode(false)
          setPopup(null)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // --- Highlights ------------------------------------------------------------
  function addHighlight(info: TextSelectionInfo, color: HighlightColor): Highlight[] {
    const created: Highlight[] = []
    for (const [p, rects] of info.byPage) {
      created.push({ id: newId(), page: p, rects, color, text: info.text, createdAt: Date.now() })
    }
    save({ highlights: [...stateRef.current.highlights, ...created] })
    window.getSelection()?.removeAllRanges()
    return created
  }

  function updateHighlight(id: string, patch: Partial<Highlight>): void {
    save({ highlights: stateRef.current.highlights.map((h) => (h.id === id ? { ...h, ...patch } : h)) })
  }

  function deleteHighlight(id: string): void {
    const removed = stateRef.current.highlights.find((h) => h.id === id)
    save({ highlights: stateRef.current.highlights.filter((h) => h.id !== id) })
    if (removed) {
      toast('Highlight deleted', 'info', {
        label: 'Undo',
        run: () => save({ highlights: [...stateRef.current.highlights, removed] })
      })
    }
  }

  // --- Notes -----------------------------------------------------------------
  function ensureNotesEditor(): Promise<Editor | null> {
    showRight('notes')
    return new Promise((resolve) => {
      let tries = 0
      const wait = (): void => {
        const ed = notesEditor.current
        if (ed && !ed.isDestroyed) resolve(ed)
        else if (tries++ > 40) resolve(null)
        else setTimeout(wait, 50)
      }
      wait()
    })
  }

  /** Adds blocks at the end of the notes (or where the cursor is, if one was writing there). */
  async function appendToNotes(blocks: DocJSON[]): Promise<void> {
    const ed = await ensureNotesEditor()
    if (!ed) return
    const { doc: pm, selection } = ed.state
    const lastEmpty = pm.lastChild?.type.name === 'paragraph' && pm.lastChild.content.size === 0
    let at = pm.content.size
    if (ed.isFocused && selection.$from.depth >= 1) at = selection.$from.after(1)
    else if (lastEmpty && pm.lastChild) at = pm.content.size - pm.lastChild.nodeSize
    ed.chain().insertContentAt(at, blocks).focus().run()
    ed.commands.scrollIntoView()
  }

  function refNode(p: number): DocJSON {
    return { type: 'pdfRef', attrs: { pageId: page.id, page: p, label: pageTitle(page) } }
  }

  async function quoteToNotes(text: string, p: number): Promise<void> {
    await appendToNotes([
      {
        type: 'blockquote',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: `${text} ` }, refNode(p)] }]
      }
    ])
  }

  async function onCrop(p: number, rect: NormRect): Promise<void> {
    setCropMode(false)
    try {
      const blob = await renderRegion(doc, p, rect, apiRef.current?.viewer.pagesRotation ?? 0)
      const meta = await storage.putAsset(blob, `${pageTitle(page)} p${p}.png`)
      await appendToNotes([
        { type: 'image', attrs: { assetId: meta.id, alt: `${pageTitle(page)}, page ${p}` } },
        { type: 'paragraph', content: [refNode(p)] }
      ])
      toast('Snip added to the notes', 'success')
    } catch (err) {
      console.error(err)
      toast('Snip failed', 'error')
    }
  }

  // --- Search ----------------------------------------------------------------
  const runFind = (opts: { again?: boolean; previous?: boolean } = {}): void => {
    if (!findQuery.trim()) return
    apiRef.current?.find(findQuery, opts)
  }
  useEffect(() => {
    if (!findOpen) return
    const t = setTimeout(() => {
      if (findQuery.trim()) apiRef.current?.find(findQuery)
      else {
        apiRef.current?.closeFind()
        setFindResult(null)
      }
    }, 200)
    return () => clearTimeout(t)
  }, [findQuery, findOpen])

  const closeFind = (): void => {
    setFindOpen(false)
    setFindResult(null)
    apiRef.current?.closeFind()
  }

  // --- Divider between PDF and notes -------------------------------------------
  const startSplit = (e: React.PointerEvent): void => {
    e.preventDefault()
    const startX = e.clientX
    const startW = notesWidth
    const move = (ev: PointerEvent): void => {
      const max = Math.max(320, window.innerWidth - 480)
      useSettings.getState().set({ pdfNotesWidth: Math.max(280, Math.min(max, startW - (ev.clientX - startX))) })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('is-resizing-x')
    }
    document.body.classList.add('is-resizing-x')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const zoomLabel = scale.preset && ZOOMS.find(([v]) => v === scale.preset) ? scale.preset : String(Math.round(scale.value * 100) / 100)

  return (
    <div className={`pdf-page ${dark ? 'is-dark' : ''}`}>
      <div className="pdf-toolbar">
        <div className="pdf-tb-group">
          <button
            className={`icon-btn ${sideOpen ? 'on' : ''}`}
            title="Thumbnails, outline and highlights"
            onClick={() => useSettings.getState().set({ pdfSidebarOpen: !sideOpen })}
          >
            <PanelLeft size={16} />
          </button>
          <div className="pdf-tb-title" title={pageTitle(page)}>
            {pageTitle(page)}
          </div>
        </div>

        <div className="pdf-tb-group">
          <button className="icon-btn" title="Previous page (←)" onClick={() => apiRef.current?.prev()}>
            <ChevronLeft size={16} />
          </button>
          <input
            className="pdf-page-input"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const n = Math.max(1, Math.min(doc.numPages, Number(pageInput) || 1))
                apiRef.current?.goToPage(n)
                pageNumRef.current = n
                e.currentTarget.blur()
              } else if (e.key === 'Escape') {
                e.currentTarget.blur()
              }
            }}
            onBlur={() => setPageInput(String(pageNumRef.current))}
          />
          <span className="pdf-page-total">/ {doc.numPages}</span>
          <button className="icon-btn" title="Next page (→)" onClick={() => apiRef.current?.next()}>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="pdf-tb-group">
          <button className="icon-btn" title={kbd('Zoom out (Ctrl −)')} onClick={() => apiRef.current?.zoomOut()}>
            <Minus size={16} />
          </button>
          <select
            className="pdf-zoom"
            value={ZOOMS.some(([v]) => v === zoomLabel) ? zoomLabel : 'custom'}
            onChange={(e) => {
              if (e.target.value !== 'custom') apiRef.current?.setScale(e.target.value)
            }}
          >
            {!ZOOMS.some(([v]) => v === zoomLabel) && <option value="custom">{Math.round(scale.value * 100)}%</option>}
            {ZOOMS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button className="icon-btn" title={kbd('Zoom in (Ctrl +)')} onClick={() => apiRef.current?.zoomIn()}>
            <Plus size={16} />
          </button>
          <button className="icon-btn" title="Rotate" onClick={() => apiRef.current?.rotate(90)}>
            <RotateCw size={16} />
          </button>
          <button
            className={`icon-btn ${spread ? 'on' : ''}`}
            title="Two pages side by side"
            onClick={() => {
              apiRef.current?.setSpread(!spread)
              setSpread(!spread)
            }}
          >
            <Columns2 size={16} />
          </button>
        </div>

        <div className="pdf-tb-group">
          <button
            className={`icon-btn ${findOpen ? 'on' : ''}`}
            title={kbd('Search in PDF (Ctrl+F)')}
            onClick={() => {
              if (findOpen) closeFind()
              else {
                setFindOpen(true)
                requestAnimationFrame(() => findRef.current?.focus())
              }
            }}
          >
            <Search size={16} />
          </button>
          <button
            className={`icon-btn ${cropMode ? 'on' : ''}`}
            title="Snip an area and add it to the notes as an image"
            onClick={() => setCropMode(!cropMode)}
          >
            <Scissors size={16} />
          </button>
        </div>

        <ReadingControls />

        <div className="pdf-tb-group pdf-tb-end">
          {course && (
            <button
              className={`btn-toggle ${notesOpen && rightTab === 'course' ? 'on' : ''}`}
              title="What the guided course says about this file and this page"
              onClick={() => {
                if (notesOpen && rightTab === 'course') useSettings.getState().set({ pdfNotesOpen: false })
                else showRight('course')
              }}
            >
              <Compass size={16} /> Course
            </button>
          )}
          <button
            className={`btn-toggle ${notesOpen && rightTab === 'solution' && hasSolution ? 'on' : ''}`}
            title={hasSolution ? 'Show the solution next to the text' : 'Link the PDF with the solution of this exam'}
            onClick={() => {
              if (!hasSolution) {
                void pickFiles('application/pdf,.pdf', false).then(async (f) => {
                  if (!f[0]) return
                  await attachSolution(page.id, f[0])
                  showRight('solution')
                })
              } else if (notesOpen && rightTab === 'solution') {
                useSettings.getState().set({ pdfNotesOpen: false })
              } else {
                showRight('solution')
              }
            }}
          >
            <KeyRound size={16} /> Solution
          </button>
          <button
            className={`btn-toggle ${notesOpen && (rightTab === 'notes' || (rightTab === 'solution' && !hasSolution)) ? 'on' : ''}`}
            title="Show or hide the notes"
            onClick={() => {
              if (notesOpen && (rightTab === 'notes' || (rightTab === 'solution' && !hasSolution))) useSettings.getState().set({ pdfNotesOpen: false })
              else showRight('notes')
            }}
          >
            <NotebookPen size={16} /> Notes
          </button>
        </div>
      </div>

      <div className="pdf-body">
        {sideOpen && (
          <PdfSidePanel
            doc={doc}
            tab={tab}
            onTab={setTab}
            current={pageNum}
            filter={filter}
            highlights={state.highlights}
            onPage={(p) => apiRef.current?.goToPage(p)}
            onDest={(d) => apiRef.current?.goToDest(d)}
            onHighlight={(h) => apiRef.current?.scrollToRect(h.page, h.rects[0] ?? { x: 0, y: 0, w: 0, h: 0 })}
            onDeleteHighlight={deleteHighlight}
          />
        )}
        <div className="pdf-main">
          {findOpen && (
            <div className="pdf-findbar">
              <Search size={15} />
              <input
                ref={findRef}
                value={findQuery}
                placeholder="Search the document…"
                onChange={(e) => setFindQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runFind({ again: true, previous: e.shiftKey })
                  if (e.key === 'Escape') closeFind()
                }}
              />
              <span className="pdf-find-count">
                {findResult && findQuery
                  ? findResult.state === 'notFound'
                    ? 'No results'
                    : findResult.total
                      ? `${findResult.current} of ${findResult.total}`
                      : 'Searching…'
                  : ''}
              </span>
              <button className="icon-btn small" title="Previous (Shift+Enter)" onClick={() => runFind({ again: true, previous: true })}>
                <ChevronUp size={15} />
              </button>
              <button className="icon-btn small" title="Next (Enter)" onClick={() => runFind({ again: true })}>
                <ChevronDown size={15} />
              </button>
              <button className="icon-btn small" title="Close (Esc)" onClick={closeFind}>
                <X size={15} />
              </button>
            </div>
          )}

          {course && <RunningExercise info={course} />}
          {course && !course.links.data.state.pendingExam?.current && !(notesOpen && rightTab === 'course') && <CourseHint units={unitsOnPage(course, pageNum).map((u) => u.title)} exam={course.exams.length > 0} onOpen={() => showRight('course')} />}
          {cropMode && (
            <div className="pdf-crop-hint">
              Drag on the PDF to choose the area to snip · Esc to cancel
            </div>
          )}
          <PdfView
            doc={doc}
            initialPage={initial.lastPage}
            initialScale={initial.scaleValue}
            filter={filter}
            dark={dark}
            highlights={state.highlights}
            cropMode={cropMode}
            onReady={(api) => (apiRef.current = api)}
            onPageChange={(p) => {
              setPageNum(p)
              setPageInput(String(p))
            }}
            onScaleChange={(value, preset) => {
              setScale({ value, preset })
              const v = preset ?? String(value)
              if (stateRef.current.scaleValue !== v) save({ scaleValue: v })
            }}
            onTextSelect={(info) => setPopup(info ? { kind: 'selection', info } : null)}
            onHighlightClick={(h, anchor) => setPopup({ kind: 'highlight', h, anchor })}
            onCrop={(p, r) => void onCrop(p, r)}
            onFindResult={setFindResult}
          />
        </div>
        {notesOpen && (
          <>
            <div className="pdf-split" onPointerDown={startSplit} />
            <div className="pdf-notes-wrap" style={{ width: notesWidth, maxWidth: '50%' }}>
              {(hasSolution || course) && (
                <div className="right-tabs">
                  <button className={rightTab === 'notes' ? 'on' : ''} onClick={() => setRightTab('notes')}>
                    <NotebookPen size={14} /> Notes
                  </button>
                  {hasSolution && (
                    <button className={rightTab === 'solution' ? 'on' : ''} onClick={() => setRightTab('solution')}>
                      <KeyRound size={14} /> Solution
                    </button>
                  )}
                  {course && (
                    <button className={rightTab === 'course' ? 'on' : ''} onClick={() => setRightTab('course')}>
                      <Compass size={14} /> Course
                    </button>
                  )}
                </div>
              )}
              {course && rightTab === 'course' ? (
                <CoursePanel
                  info={course}
                  current={pageNum}
                  onPage={(p) => apiRef.current?.goToPage(p)}
                  onClose={() => useSettings.getState().set({ pdfNotesOpen: false })}
                />
              ) : hasSolution && rightTab === 'solution' ? (
                <SolutionPanel
                  key={page.solutionAssetId!}
                  assetId={page.solutionAssetId!}
                  name={page.solutionName ?? 'Solution'}
                  onClose={() => useSettings.getState().set({ pdfNotesOpen: false })}
                />
              ) : (
                <PdfNotesPanel
                  page={page}
                  notes={state.notes}
                  sideNoteId={state.sideNoteId}
                  onNotesChange={(d) => save({ notes: d })}
                  onSideNote={(id) => save({ sideNoteId: id })}
                  onEditor={(e) => (notesEditor.current = e)}
                  onClose={() => useSettings.getState().set({ pdfNotesOpen: false })}
                />
              )}
            </div>
          </>
        )}
      </div>

      {popup?.kind === 'selection' && (
        <Popover anchor={popup.info.anchor} onClose={() => setPopup(null)} placement="below" className="pdf-popup">
          <div className="pdf-popup-row" onMouseDown={(e) => e.preventDefault()}>
            {COLORS.map((c) => (
              <button
                key={c}
                className={`hl-dot hl-${c}`}
                title={`Highlight in ${COLOR_NAMES[c].toLowerCase()}`}
                onClick={() => {
                  addHighlight(popup.info, c)
                  setPopup(null)
                }}
              />
            ))}
            <span className="sep" />
            <button
              className="pdf-popup-btn"
              title="Quote the text in the notes, with the reference to the page"
              onClick={() => {
                const first = [...popup.info.byPage.keys()][0]
                void quoteToNotes(popup.info.text, first)
                window.getSelection()?.removeAllRanges()
                setPopup(null)
              }}
            >
              <Quote size={14} /> To notes
            </button>
            <button
              className="pdf-popup-btn"
              title="Highlight and add a comment"
              onClick={() => {
                const [h] = addHighlight(popup.info, 'yellow')
                const anchor = popup.info.anchor
                setPopup(h ? { kind: 'highlight', h, anchor } : null)
              }}
            >
              <MessageSquarePlus size={14} />
            </button>
            <button
              className="pdf-popup-btn"
              title="Copy"
              onClick={() => {
                void navigator.clipboard.writeText(popup.info.text)
                setPopup(null)
                toast('Text copied')
              }}
            >
              <Copy size={14} />
            </button>
          </div>
        </Popover>
      )}

      {popup?.kind === 'highlight' && (
        <HighlightPopup
          key={popup.h.id}
          h={state.highlights.find((x) => x.id === popup.h.id) ?? popup.h}
          anchor={popup.anchor}
          onClose={() => setPopup(null)}
          onColor={(c) => updateHighlight(popup.h.id, { color: c })}
          onComment={(t) => updateHighlight(popup.h.id, { comment: t })}
          onDelete={() => {
            deleteHighlight(popup.h.id)
            setPopup(null)
          }}
          onQuote={() => {
            void quoteToNotes(popup.h.text, popup.h.page)
            setPopup(null)
          }}
        />
      )}
    </div>
  )
}

function HighlightPopup({
  h,
  anchor,
  onClose,
  onColor,
  onComment,
  onDelete,
  onQuote
}: {
  h: Highlight
  anchor: DOMRect
  onClose(): void
  onColor(c: HighlightColor): void
  onComment(t: string): void
  onDelete(): void
  onQuote(): void
}) {
  const [comment, setComment] = useState(h.comment ?? '')
  return (
    <Popover anchor={anchor} onClose={onClose} placement="below" className="pdf-popup">
      <div className="pdf-popup-row">
        {COLORS.map((c) => (
          <button
            key={c}
            className={`hl-dot hl-${c} ${h.color === c ? 'is-on' : ''}`}
            title={COLOR_NAMES[c]}
            onClick={() => onColor(c)}
          />
        ))}
        <span className="sep" />
        <button className="pdf-popup-btn" onClick={onQuote} title="Quote in the notes">
          <Quote size={14} /> To notes
        </button>
        <button className="pdf-popup-btn danger" onClick={onDelete} title="Delete highlight">
          <Trash2 size={14} />
        </button>
      </div>
      <textarea
        className="pdf-popup-comment"
        placeholder="Add a comment…"
        value={comment}
        rows={2}
        onChange={(e) => {
          setComment(e.target.value)
          onComment(e.target.value)
        }}
      />
    </Popover>
  )
}

/** Small reminder over the PDF: the units that explain this page, or that the file is a past exam of the course. */
function CourseHint({ units, exam, onOpen }: { units: string[]; exam: boolean; onOpen(): void }) {
  if (!units.length && !exam) return null
  const text = exam ? 'Past exam: see the topics of each exercise' : units.join(' · ')
  return (
    <button className="pdf-course-hint" onClick={onOpen} title="Open the guided course panel">
      <Compass size={13} /> <span>{text}</span>
    </button>
  )
}
