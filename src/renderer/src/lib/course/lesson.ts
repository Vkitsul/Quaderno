/** Parts of a lesson: what is read one step at a time, and the compact sheet for the exam. */
export interface LessonParts {
  sections: { title: string; text: string }[]
  /** Content of `<details class="exam-sheet">`, shown on its own. */
  sheet: string | null
}

const SHEET = /<details class="exam-sheet">\s*(?:<summary>[\s\S]*?<\/summary>)?([\s\S]*?)<\/details>/

/** Splits a lesson at its headings. Text before the first heading is a section without title. */
export function splitLesson(md: string): LessonParts {
  const sheet = SHEET.exec(md)
  const body = sheet ? md.replace(sheet[0], '') : md
  const sections: LessonParts['sections'] = []
  let fenced = false
  for (const line of body.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced
    const heading = fenced ? null : /^#{1,3} +(.+?)\s*$/.exec(line)
    if (heading) sections.push({ title: heading[1], text: line })
    else if (sections.length) sections.at(-1)!.text += `\n${line}`
    else if (line.trim()) sections.push({ title: '', text: line })
  }
  return { sections, sheet: sheet ? sheet[1].trim() : null }
}
