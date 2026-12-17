import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BookOpen, GraduationCap } from 'lucide-react'
import type { CourseData, CoursePack, CourseRef, GlossaryEntry } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { subjectOf } from '@/lib/study'
import { coursePagesOf, resolveMaterials } from '@/lib/course/pack'
import { unitState } from '@/lib/course/planner'
import { useContentChanges, usePageContent } from '@/pages/usePageContent'
import { Popover } from '@/components/Popover'
import { Md } from './Md'

/**
 * Links between the parts of a guided course: the glossary terms in the
 * lessons, the pages of the book and the units that explain them, the
 * exercises of an exam and the units they need.
 */

export interface CourseLinks {
  coursePageId: string
  data: CourseData
  /** The subject's PDF page for each material of the pack. */
  materials: Record<string, PageMeta>
  materialLabels: Record<string, string>
  /** Unit being studied: its own terms do not point back to it. */
  currentUnit?: string
}

const LinksContext = createContext<CourseLinks | null>(null)

export function CourseLinksProvider({ value, children }: { value: CourseLinks; children: ReactNode }) {
  return <LinksContext.Provider value={value}>{children}</LinksContext.Provider>
}

export function useCourseLinks(): CourseLinks | null {
  return useContext(LinksContext)
}

/** Opens the lesson of a unit in the guided course page (as a review if it was already studied). */
export function openUnit(coursePageId: string, unitId: string): void {
  useWorkspace.getState().openPage(coursePageId, { courseUnit: unitId })
}

/** Opens a material at the page of the reference, in a new tab. */
export function openRef(materials: Record<string, PageMeta>, r: CourseRef): void {
  const page = materials[r.material]
  if (page) useWorkspace.getState().openInNewTab(page.id, r.page ? { pdfPage: r.page } : {})
}

export function refText(r: CourseRef, labels: Record<string, string>): string {
  return `${r.label ?? labels[r.material] ?? r.material}${r.page ? ` · p. ${r.page}` : ''}`
}

/**
 * The guided course of the subject a page belongs to (the first one, if there
 * are several), with its materials resolved. Null when there is none.
 */
export function useSubjectCourse(pageId: string): CourseLinks | null {
  const pages = useWorkspace((s) => s.pages)
  const subject = subjectOf(pages, pageId)
  const coursePage = subject ? coursePagesOf(pages, subject.id).sort((a, b) => a.order - b.order)[0] : undefined
  const content = usePageContent(coursePage?.id ?? '')
  useContentChanges(coursePage?.id ?? '')
  const last = useRef<CourseData | undefined>(undefined)
  if (content?.course) last.current = content.course
  const data = coursePage ? last.current : undefined
  return useMemo(() => {
    if (!coursePage || !data || !subject) return null
    return {
      coursePageId: coursePage.id,
      data,
      materials: resolveMaterials(pages, subject.id, data.pack.materials),
      materialLabels: Object.fromEntries(data.pack.materials.map((m) => [m.key, m.label]))
    }
  }, [coursePage?.id, data, pages, subject?.id])
}

// --- Glossary ---------------------------------------------------------------------------

export interface TermIndex {
  regex: RegExp
  byName: Map<string, number>
}

/** Regular expression that finds every glossary term (and alias) as a whole word. */
export function termIndex(pack: CoursePack): TermIndex | null {
  const glossary = pack.glossary ?? []
  const byName = new Map<string, number>()
  glossary.forEach((g, i) => {
    for (const name of [g.term, ...(g.aliases ?? [])]) {
      const key = name.trim().toLowerCase()
      if (key && !byName.has(key)) byName.set(key, i)
    }
  })
  if (!byName.size) return null
  const names = [...byName.keys()].sort((a, b) => b.length - a.length)
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
  return { regex: new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})(?![\\p{L}\\p{N}])`, 'giu'), byName }
}

const SKIP = 'code, pre, a, svg, h1, h2, h3, h4, h5, h6, .md-math, .md-math-block, .gloss, .katex'

/**
 * Wraps the first mention of each glossary term in the HTML of a lesson with
 * a span that the hover card recognizes. Formulas, code and headings are left
 * alone.
 */
export function linkTerms(root: HTMLElement, index: TermIndex): void {
  const seen = new Set<number>()
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text
    if (!t.parentElement?.closest(SKIP) && t.data.trim()) nodes.push(t)
  }
  for (const node of nodes) {
    const text = node.data
    index.regex.lastIndex = 0
    const parts: (string | { i: number; text: string })[] = []
    let last = 0
    for (let m = index.regex.exec(text); m; m = index.regex.exec(text)) {
      const i = index.byName.get(m[0].replace(/\s+/g, ' ').toLowerCase())
      if (i === undefined || seen.has(i)) continue
      seen.add(i)
      if (m.index > last) parts.push(text.slice(last, m.index))
      parts.push({ i, text: m[0] })
      last = m.index + m[0].length
    }
    if (!parts.length) continue
    if (last < text.length) parts.push(text.slice(last))
    const frag = root.ownerDocument.createDocumentFragment()
    for (const p of parts) {
      if (typeof p === 'string') frag.append(p)
      else {
        const span = root.ownerDocument.createElement('span')
        span.className = 'gloss'
        span.dataset.g = String(p.i)
        span.textContent = p.text
        frag.append(span)
      }
    }
    node.replaceWith(frag)
  }
}

/**
 * Hover card of the glossary terms inside `container`: definition, the unit
 * that teaches the concept and the pages of the materials.
 */
export function useGlossaryHover(container: React.RefObject<HTMLElement | null>, links: CourseLinks | null): ReactNode {
  const [hover, setHover] = useState<{ entry: GlossaryEntry; rect: DOMRect } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const overCard = useRef(false)

  useEffect(() => {
    const el = container.current
    if (!el || !links) return
    const glossary = links.data.pack.glossary ?? []
    const onOver = (e: MouseEvent): void => {
      const span = (e.target as HTMLElement).closest?.('.gloss') as HTMLElement | null
      if (!span) return
      const entry = glossary[Number(span.dataset.g)]
      if (!entry) return
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setHover({ entry, rect: span.getBoundingClientRect() }), 250)
    }
    const onOut = (e: MouseEvent): void => {
      if (!(e.target as HTMLElement).closest?.('.gloss')) return
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        if (!overCard.current) setHover(null)
      }, 300)
    }
    el.addEventListener('mouseover', onOver)
    el.addEventListener('mouseout', onOut)
    return () => {
      el.removeEventListener('mouseover', onOver)
      el.removeEventListener('mouseout', onOut)
      clearTimeout(timer.current)
    }
  }, [container, links])

  if (!hover || !links) return null
  return (
    <Popover anchor={hover.rect} onClose={() => setHover(null)} className="gloss-card">
      <div
        onMouseEnter={() => {
          overCard.current = true
          clearTimeout(timer.current)
        }}
        onMouseLeave={() => {
          overCard.current = false
          timer.current = setTimeout(() => setHover(null), 250)
        }}
      >
        <GlossaryCard entry={hover.entry} links={links} onDone={() => setHover(null)} />
      </div>
    </Popover>
  )
}

function GlossaryCard({ entry, links, onDone }: { entry: GlossaryEntry; links: CourseLinks; onDone(): void }) {
  const { pack, state } = links.data
  const unit = entry.unit ? pack.units.find((u) => u.id === entry.unit) : undefined
  const learned = unit ? unitState(state, unit.id).learned : false
  return (
    <div className="gloss-body">
      <div className="gloss-term">{entry.term}</div>
      <Md text={entry.definition} className="gloss-def" />
      {(unit || (entry.refs ?? []).length > 0) && (
        <div className="gloss-links">
          {unit && unit.id !== links.currentUnit && (
            <button
              className="btn small"
              onClick={() => {
                onDone()
                openUnit(links.coursePageId, unit.id)
              }}
              title={learned ? 'Review the unit that explains it' : 'Study the unit that explains it'}
            >
              <GraduationCap size={13} /> {unit.title}
            </button>
          )}
          {(entry.refs ?? []).map((r, i) => (
            <button
              key={i}
              className="btn small ref-btn"
              disabled={!links.materials[r.material]}
              title={links.materials[r.material] ? 'Open in a new tab' : 'This file is not in the subject yet'}
              onClick={() => {
                onDone()
                openRef(links.materials, r)
              }}
            >
              <BookOpen size={13} /> {refText(r, links.materialLabels)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
