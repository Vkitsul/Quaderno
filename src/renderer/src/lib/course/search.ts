import type { CourseData } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { isInTrash } from '@/store/workspace'
import { loadContent } from '@/store/content'

/**
 * Quick search inside guided courses: glossary terms and units (title,
 * summary, key points and lesson). A hit opens the unit in its course page.
 */

export interface CourseHit {
  coursePageId: string
  courseTitle: string
  unitId: string
  /** Glossary term or unit title. */
  title: string
  kind: 'term' | 'unit'
  score: number
  snippet?: { before: string; match: string; after: string }
}

export interface CourseDoc {
  pageId: string
  data: CourseData
}

/** Loads the content of every guided course page that is not in the trash. */
export async function loadCourseDocs(pages: Record<string, PageMeta>): Promise<CourseDoc[]> {
  const ids = Object.values(pages)
    .filter((p) => p.kind === 'course' && !isInTrash(pages, p.id))
    .map((p) => p.id)
  const docs = await Promise.all(
    ids.map(async (id) => {
      try {
        const c = await loadContent(id)
        return c.course ? { pageId: id, data: c.course } : null
      } catch {
        return null
      }
    })
  )
  return docs.filter((d): d is CourseDoc => d !== null)
}

export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

/** Markdown without formulas and markup, for snippets. */
function plain(md: string): string {
  return md
    .replace(/\$\$[\s\S]*?\$\$/g, ' … ')
    .replace(/\$[^$\n]*\$/g, ' … ')
    .replace(/[#*_`>|]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/(?:[\s,.;:]*…)+[\s,.;:]*/g, ' … ')
    .trim()
}

function snippet(text: string, at: number, len: number): CourseHit['snippet'] {
  const start = Math.max(0, at - 40)
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, at),
    match: text.slice(at, at + len),
    after: text.slice(at + len, at + len + 80)
  }
}

export function searchCourses(docs: CourseDoc[], query: string): CourseHit[] {
  const q = norm(query.trim())
  if (q.length < 2) return []
  const words = q.split(/\s+/).filter(Boolean)
  const out: CourseHit[] = []
  for (const { pageId, data } of docs) {
    const { pack } = data
    const base = { coursePageId: pageId, courseTitle: pack.title }

    for (const g of pack.glossary ?? []) {
      if (!g.unit) continue
      const names = [g.term, ...(g.aliases ?? [])].map(norm)
      let score = 0
      if (names.some((n) => n === q)) score = 90
      else if (names.some((n) => n.startsWith(q))) score = 55
      else if (names.some((n) => words.every((w) => n.includes(w)))) score = 35
      if (!score) continue
      const def = plain(g.definition)
      out.push({ ...base, unitId: g.unit, title: g.term, kind: 'term', score, snippet: { before: '', match: '', after: def.slice(0, 120) } })
    }

    for (const u of pack.units) {
      const title = norm(u.title)
      let score = 0
      if (title === q) score = 80
      else if (title.includes(q)) score = 45
      else if (words.every((w) => title.includes(w))) score = 30
      const body = plain([u.summary, ...u.keyPoints, u.lesson].join(' \n '))
      const nbody = norm(body)
      let snip: CourseHit['snippet']
      let at = nbody.indexOf(q)
      let len = q.length
      if (at < 0 && words.every((w) => nbody.includes(w))) {
        at = nbody.indexOf(words[0])
        len = words[0].length
      }
      if (at >= 0) {
        score += at === nbody.indexOf(q) ? 16 : 8
        snip = snippet(body, at, len)
      }
      if (score) out.push({ ...base, unitId: u.id, title: u.title, kind: 'unit', score, snippet: snip })
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 12)
}
