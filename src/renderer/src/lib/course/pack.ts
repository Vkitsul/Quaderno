import { COURSE_FORMAT, COURSE_VERSION, type CourseData, type CourseMaterial, type CoursePack } from '@shared/course'
import type { PageMeta } from '@shared/types'
import { loadContent, updateContent } from '@/store/content'
import { isInTrash, useWorkspace } from '@/store/workspace'
import { toast } from '@/store/ui'
import { attachSolution, importPdfs } from '@/lib/actions'
import { isPdf, pickFiles, pickFolder, stripExtension } from '@/lib/files'
import { roleFolder } from '@/lib/study'
import { initialState } from './planner'

/**
 * Course packs: reading the JSON file, creating (or updating) the guided
 * course page of a subject and linking the pack's materials to the subject's
 * PDFs.
 */

export class PackError extends Error {}

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new PackError(msg)
}

/** Validates the parsed JSON: only what the app relies on. */
export function validatePack(raw: unknown): CoursePack {
  check(raw && typeof raw === 'object', 'The file is not a course pack.')
  const p = raw as Partial<CoursePack>
  check(p.format === COURSE_FORMAT, 'The file is not a course pack.')
  check(typeof p.version === 'number' && p.version <= COURSE_VERSION, 'The pack needs a newer version of Quaderno.')
  check(typeof p.id === 'string' && p.id, 'The pack has no id.')
  check(typeof p.title === 'string', 'The pack has no title.')
  check(Array.isArray(p.units) && p.units.length > 0, 'The pack has no units.')
  const ids = new Set<string>()
  for (const u of p.units) {
    check(typeof u.id === 'string' && !ids.has(u.id), `Unit id missing or repeated: ${String(u.id)}`)
    ids.add(u.id)
    check(typeof u.title === 'string' && typeof u.lesson === 'string', `Unit ${u.id} is incomplete.`)
    u.weight = Math.min(3, Math.max(1, Number(u.weight) || 1))
    u.minutes = Math.max(10, Number(u.minutes) || 45)
    u.keyPoints ??= []
    u.refs ??= []
    u.quiz ??= []
    u.summary ??= ''
    const drillIds = new Set<string>()
    u.drills = (Array.isArray(u.drills) ? u.drills : []).filter((d) => {
      const ok =
        d && typeof d.id === 'string' && !drillIds.has(d.id) && typeof d.title === 'string' && typeof d.prompt === 'string' &&
        Array.isArray(d.steps) && d.steps.length > 0 && d.steps.every((s) => typeof s?.ask === 'string' && typeof s.answer === 'string')
      if (ok) drillIds.add(d.id)
      return ok
    })
  }
  p.materials ??= []
  p.exams ??= []
  for (const e of p.exams) {
    check(typeof e.id === 'string' && Array.isArray(e.exercises), `Exam ${String(e.id)} is incomplete.`)
    for (const ex of e.exercises) {
      ex.units = (ex.units ?? []).filter((id) => ids.has(id))
      // Packs often write the number as a number, but it is a name ("2", "2b") and is compared as one.
      ex.n = String(ex.n)
    }
  }
  p.glossary = (Array.isArray(p.glossary) ? p.glossary : []).filter(
    (g) => g && typeof g.term === 'string' && g.term.trim() && typeof g.definition === 'string'
  )
  for (const g of p.glossary) {
    g.aliases = (g.aliases ?? []).filter((a) => typeof a === 'string' && a.trim())
    g.refs ??= []
    if (g.unit && !ids.has(g.unit)) delete g.unit
  }
  if (typeof p.cheatSheet !== 'string' || !p.materials.some((m) => m.key === p.cheatSheet)) delete p.cheatSheet
  return p as CoursePack
}

export async function readPackFile(file: File): Promise<CoursePack> {
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new PackError('The file is not valid JSON.')
  }
  return validatePack(raw)
}

/** Guided course pages of the subject. */
export function coursePagesOf(pages: Record<string, PageMeta>, subjectId: string): PageMeta[] {
  return Object.values(pages).filter((p) => p.kind === 'course' && p.parentId === subjectId && !isInTrash(pages, p.id))
}

/**
 * Creates the guided course of the subject from the pack, or updates it if a
 * course with the same pack id is already there (the progress is kept).
 */
export async function installPack(subjectId: string, pack: CoursePack): Promise<PageMeta> {
  const ws = useWorkspace.getState()
  const subject = ws.pages[subjectId]
  for (const page of coursePagesOf(ws.pages, subjectId)) {
    const content = await loadContent(page.id)
    if (content.course?.pack.id !== pack.id) continue
    const data: CourseData = { pack, state: initialState(pack, content.course.state), importedAt: Date.now() }
    updateContent(page.id, { course: data }, true)
    toast('Course updated: your progress is kept', 'success')
    return page
  }
  if (subject && pack.examMinutes && (!subject.examMinutes || subject.examMinutes === 120)) {
    ws.updatePage(subjectId, { examMinutes: pack.examMinutes })
  }
  // The course goes first among the subject's pages.
  const first = Object.values(ws.pages)
    .filter((p) => p.parentId === subjectId && !p.trashedAt)
    .sort((a, b) => a.order - b.order)[0]
  const page = ws.createPage('course', subjectId, { title: 'Guided course', icon: '🧭' })
  if (first) ws.movePage(page.id, subjectId, first.id)
  useWorkspace.setState({ justCreated: null })
  const data: CourseData = { pack, state: initialState(pack), importedAt: Date.now() }
  updateContent(page.id, { course: data }, true)
  return page
}

/** Asks for a pack file and installs it in the subject. */
export async function importPackInto(subjectId: string): Promise<PageMeta | null> {
  const [file] = await pickFiles('application/json,.json', false)
  if (!file) return null
  try {
    const pack = await readPackFile(file)
    const page = await installPack(subjectId, pack)
    useWorkspace.getState().openPage(page.id)
    return page
  } catch (err) {
    toast(err instanceof PackError ? err.message : 'Cannot read the course pack.', 'error')
    console.error(err)
    return null
  }
}

// --- Materials ---------------------------------------------------------------------------

/** Compares names ignoring case, accents, punctuation and the extension. */
export function nameKey(name: string): string {
  return stripExtension(name.split(/[\\/]/).pop() ?? name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

function pdfsInSubject(pages: Record<string, PageMeta>, subjectId: string): PageMeta[] {
  const inside = (p: PageMeta): boolean => {
    let cur = p.parentId ? pages[p.parentId] : undefined
    while (cur) {
      if (cur.id === subjectId) return true
      cur = cur.parentId ? pages[cur.parentId] : undefined
    }
    return false
  }
  return Object.values(pages).filter((p) => p.kind === 'pdf' && !isInTrash(pages, p.id) && inside(p))
}

/** The subject's PDF page for each material of the pack (missing ones are left out). */
export function resolveMaterials(
  pages: Record<string, PageMeta>,
  subjectId: string,
  materials: CourseMaterial[]
): Record<string, PageMeta> {
  const byName = new Map<string, PageMeta>()
  for (const p of pdfsInSubject(pages, subjectId)) {
    const key = nameKey(p.title)
    if (!byName.has(key)) byName.set(key, p)
  }
  const out: Record<string, PageMeta> = {}
  for (const m of materials) {
    const page = byName.get(nameKey(m.file))
    if (page) out[m.key] = page
  }
  return out
}

/**
 * Links each exam to the solution named by the pack, when that PDF is already
 * in the subject. A solution removed by hand (null) is left alone.
 */
export function linkSolutions(subjectId: string, materials: CourseMaterial[]): void {
  const ws = useWorkspace.getState()
  const withSolution = materials.filter((m) => m.solution)
  const exams = resolveMaterials(ws.pages, subjectId, withSolution)
  const solutions = resolveMaterials(ws.pages, subjectId, withSolution.map((m) => ({ ...m, file: m.solution! })))
  for (const m of withSolution) {
    const exam = exams[m.key]
    const sol = solutions[m.key]
    if (!exam || !sol?.assetId || exam.solutionAssetId !== undefined) continue
    ws.updatePage(exam.id, { solutionAssetId: sol.assetId, solutionName: `${sol.title}.pdf` })
  }
}

/** Path of a picked file inside the chosen folder, without the folder's own name. */
function relativePath(f: File): string {
  const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
  return rel.split('/').slice(1).join('/') || f.name
}

/**
 * Asks for the course folder on the computer and imports the materials that
 * the subject does not have yet: theory in THEORY, exams in EXAMS with their
 * solution linked.
 */
export async function importMaterials(subjectId: string, materials: CourseMaterial[]): Promise<number> {
  const files = (await pickFolder()).filter(isPdf)
  if (!files.length) return 0
  const byPath = new Map<string, File>()
  const byName = new Map<string, File>()
  for (const f of files) {
    byPath.set(relativePath(f).toLowerCase(), f)
    byName.set(nameKey(f.name), f)
  }
  const find = (file: string): File | undefined => byPath.get(file.toLowerCase()) ?? byName.get(nameKey(file))

  const ws = useWorkspace.getState()
  const have = resolveMaterials(ws.pages, subjectId, materials)
  let imported = 0
  const missing: string[] = []
  for (const role of ['theory', 'exams'] as const) {
    const folder = roleFolder(useWorkspace.getState().pages, subjectId, role)
    const wanted = materials.filter((m) => m.role === role && !have[m.key])
    const picked: { m: CourseMaterial; f: File }[] = []
    for (const m of wanted) {
      const f = find(m.file)
      if (f) picked.push({ m, f })
      else missing.push(m.file)
    }
    if (!picked.length) continue
    const created = await importPdfs(
      picked.map((p) => p.f),
      folder?.id ?? subjectId,
      { open: false }
    )
    imported += created.length
    for (const { m } of picked) {
      if (!m.solution) continue
      const sol = find(m.solution)
      const page = resolveMaterials(useWorkspace.getState().pages, subjectId, [m])[m.key]
      if (sol && page && !page.solutionAssetId) await attachSolution(page.id, sol)
    }
  }
  if (imported) toast(`${imported} ${imported === 1 ? 'file' : 'files'} imported into the subject`, 'success')
  else if (!missing.length) toast('All the materials were already in the subject')
  if (missing.length) toast(`Not found in the folder: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}`, 'error')
  return imported
}
