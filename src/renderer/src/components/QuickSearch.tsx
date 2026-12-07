import { useEffect, useMemo, useRef, useState } from 'react'
import { canOpenWindows } from '@/lib/windows'
import { kbd } from '@/lib/platform'
import { Search, CornerDownLeft, GraduationCap, BookA } from 'lucide-react'
import type { PageMeta } from '@shared/types'
import { ancestorsOf, isInTrash, pageTitle, useWorkspace } from '@/store/workspace'
import { useUi } from '@/store/ui'
import { Modal } from './Modal'
import { StatusDot } from './Status'
import { loadPdfTexts, pdfPageAt } from '@/lib/pdfIndex'
import { PageIcon, KIND_LABEL } from './PageIcon'
import { loadCourseDocs, searchCourses, type CourseDoc, type CourseHit } from '@/lib/course/search'

/**
 * Quick search (Ctrl+K): searches titles and the text of notes, canvases and
 * PDF notes, and the units and glossary terms of the guided courses. Without text it shows the recently opened pages.
 */

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

interface Result {
  page: PageMeta
  score: number
  snippet?: { before: string; match: string; after: string }
  /** Page of the PDF where the word is (result in the text of a PDF). */
  pdfPage?: number
}

function makeSnippet(body: string, at: number, len: number): Result['snippet'] {
  // Normalization does not change the length of common letters: the index also works on the original text.
  const start = Math.max(0, at - 40)
  return {
    before: (start > 0 ? '…' : '') + body.slice(start, at).replace(/\s+/g, ' '),
    match: body.slice(at, at + len),
    after: body.slice(at + len, at + len + 80).replace(/\s+/g, ' ')
  }
}

function search(
  pages: Record<string, PageMeta>,
  index: Record<string, string>,
  pdfTexts: Record<string, string>,
  query: string
): Result[] {
  const q = norm(query.trim())
  if (!q) return []
  const words = q.split(/\s+/).filter(Boolean)
  const out: Result[] = []
  for (const page of Object.values(pages)) {
    if (isInTrash(pages, page.id)) continue
    const title = norm(pageTitle(page))
    const body = index[page.id] ?? ''
    const nbody = norm(body)
    let score = 0
    if (title === q) score += 100
    else if (title.startsWith(q)) score += 60
    else if (title.includes(q)) score += 40
    else if (words.every((w) => title.includes(w))) score += 25
    let snippet: Result['snippet']
    let pdfPage: number | undefined
    const at = nbody.indexOf(words[0])
    if (words.every((w) => nbody.includes(w) || title.includes(w)) && at >= 0) {
      score += 10 + Math.min(10, words.length * 3)
      snippet = makeSnippet(body, at, words[0].length)
    } else if (page.kind === 'pdf' && pdfTexts[page.id]) {
      // In the PDF text the whole phrase is searched first, then the single words.
      const text = pdfTexts[page.id]
      const ntext = norm(text)
      let pos = ntext.indexOf(q)
      let len = q.length
      if (pos < 0 && words.every((w) => ntext.includes(w))) {
        pos = ntext.indexOf(words[0])
        len = words[0].length
      }
      if (pos >= 0) {
        score += pos === ntext.indexOf(q) ? 18 : 8
        snippet = makeSnippet(text.replace(/\f/g, ' '), pos, len)
        pdfPage = pdfPageAt(text, pos)
      }
    }
    if (score > 0) out.push({ page, score: score + page.updatedAt / 1e13, snippet, pdfPage })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 40)
}

export function QuickSearch() {
  const open = useUi((s) => s.searchOpen)
  const close = (): void => useUi.getState().set({ searchOpen: false })
  return (
    <Modal open={open} onClose={close} bare className="quick-search">
      {open && <SearchBody onClose={close} />}
    </Modal>
  )
}

function SearchBody({ onClose }: { onClose(): void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const pages = useWorkspace((s) => s.pages)
  const searchIndex = useWorkspace((s) => s.searchIndex)
  const recentIds = useWorkspace((s) => s.recent)
  const listRef = useRef<HTMLDivElement>(null)

  const [pdfTexts, setPdfTexts] = useState<Record<string, string>>({})
  useEffect(() => {
    void loadPdfTexts().then((t) => setPdfTexts({ ...t }))
  }, [])

  const [courseDocs, setCourseDocs] = useState<CourseDoc[]>([])
  useEffect(() => {
    void loadCourseDocs(useWorkspace.getState().pages).then(setCourseDocs)
  }, [])
  const courseHits = useMemo<CourseHit[]>(() => searchCourses(courseDocs, query).slice(0, 5), [courseDocs, query])

  const results = useMemo<Result[]>(() => {
    if (query.trim()) return search(pages, searchIndex, pdfTexts, query)
    const seen = new Set<string>()
    const recent: Result[] = []
    for (const id of recentIds) {
      if (recent.length >= 8) break
      if (seen.has(id) || !pages[id] || isInTrash(pages, id)) continue
      seen.add(id)
      recent.push({ page: pages[id], score: 0 })
    }
    if (recent.length < 8) {
      Object.values(pages)
        .filter((p) => !seen.has(p.id) && !isInTrash(pages, p.id))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 8 - recent.length)
        .forEach((p) => recent.push({ page: p, score: 0 }))
    }
    return recent
  }, [query, pages, searchIndex, pdfTexts, recentIds])

  const total = courseHits.length + results.length

  useEffect(() => setIndex(0), [query])
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  /** Enter opens here; with Ctrl/⌘ in a new tab, with Shift in a new window. */
  const openResult = (r: Result | undefined, how: { tab?: boolean; window?: boolean } = {}): void => {
    if (!r) return
    const ws = useWorkspace.getState()
    const opts = r.pdfPage ? { pdfPage: r.pdfPage, query: query.trim() } : undefined
    if (how.window && canOpenWindows) ws.openInNewWindow(r.page.id)
    else if (how.tab) ws.openInNewTab(r.page.id, opts)
    else ws.openPage(r.page.id, opts)
    onClose()
  }

  /** Opens the unit in its guided course page. */
  const openHit = (h: CourseHit): void => {
    useWorkspace.getState().openPage(h.coursePageId, { courseUnit: h.unitId })
    onClose()
  }

  return (
    <>
      <div className="qs-input">
        <Search size={18} />
        <input
          autoFocus
          value={query}
          placeholder="Search pages, notes, PDFs and courses…"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setIndex((i) => Math.min(total - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (index < courseHits.length) openHit(courseHits[index])
              else openResult(results[index - courseHits.length], { tab: e.ctrlKey || e.metaKey, window: e.shiftKey })
            }
          }}
        />
      </div>
      <div className="qs-list" ref={listRef}>
        {!query.trim() && results.length > 0 && <div className="qs-group">Recent</div>}
        {query.trim() && total === 0 && <div className="qs-empty">No results for “{query}”</div>}
        {courseHits.length > 0 && <div className="qs-group">In your courses</div>}
        {courseHits.map((h, i) => (
          <button
            key={`${h.coursePageId}:${h.kind}:${h.title}`}
            data-i={i}
            className={`qs-item ${i === index ? 'is-active' : ''}`}
            onMouseMove={() => setIndex(i)}
            onClick={() => openHit(h)}
          >
            {h.kind === 'term' ? <BookA size={18} /> : <GraduationCap size={18} />}
            <span className="qs-text">
              <span className="qs-title">
                {h.title}
                <span className="qs-path"> — {h.courseTitle}</span>
              </span>
              {h.snippet && (
                <span className="qs-snippet">
                  {h.snippet.before}
                  {h.snippet.match && <mark>{h.snippet.match}</mark>}
                  {h.snippet.after}
                </span>
              )}
            </span>
            <span className="qs-kind">{h.kind === 'term' ? 'Glossary' : 'Unit'}</span>
            {i === index && <CornerDownLeft size={14} className="qs-enter" />}
          </button>
        ))}
        {courseHits.length > 0 && results.length > 0 && <div className="qs-group">Pages</div>}
        {results.map((r, ri) => {
          const i = ri + courseHits.length
          const path = ancestorsOf(pages, r.page.id)
          return (
            <button
              key={r.page.id}
              data-i={i}
              className={`qs-item ${i === index ? 'is-active' : ''}`}
              onMouseMove={() => setIndex(i)}
              onClick={(e) => openResult(r, { tab: e.ctrlKey || e.metaKey, window: e.shiftKey })}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault()
              }}
              onAuxClick={(e) => {
                if (e.button === 1) openResult(r, { tab: true })
              }}
            >
              <PageIcon page={r.page} size={18} />
              <span className="qs-text">
                <span className="qs-title">
                  {pageTitle(r.page)}
                  {path.length > 0 && <span className="qs-path"> — {path.map((p) => pageTitle(p)).join(' / ')}</span>}
                </span>
                {r.snippet && (
                  <span className="qs-snippet">
                    {r.snippet.before}
                    <mark>{r.snippet.match}</mark>
                    {r.snippet.after}
                  </span>
                )}
              </span>
              <StatusDot status={r.page.status} />
              <span className="qs-kind">{r.pdfPage ? `PDF · p. ${r.pdfPage}` : KIND_LABEL[r.page.kind]}</span>
              {i === index && <CornerDownLeft size={14} className="qs-enter" />}
            </button>
          )
        })}
      </div>
      <div className="qs-foot">
        <span>
          <kbd>↵</kbd> open
        </span>
        <span>
          <kbd>{kbd('Ctrl')}</kbd>
          <kbd>↵</kbd> new tab
        </span>
        {canOpenWindows && (
          <span>
            <kbd>{kbd('Shift')}</kbd>
            <kbd>↵</kbd> new window
          </span>
        )}
      </div>
    </>
  )
}
