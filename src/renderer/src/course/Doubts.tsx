import { useState } from 'react'
import { Check, ClipboardCopy, GraduationCap, HelpCircle } from 'lucide-react'
import type { CourseData, Doubt } from '@shared/course'
import { toast } from '@/store/ui'
import { unitTitle } from '@/lib/course/planner'
import { Md } from './Md'
import { openUnit, useCourseLinks } from './links'

/**
 * What was not clear. A doubt is marked on the spot, brings its unit back
 * sooner in the plan and stays in the list until it is solved. The question
 * can be copied, ready for a teacher, a friend or an AI chat.
 */

export function openDoubts(doubts: Doubt[] | undefined, unit?: string): Doubt[] {
  return (doubts ?? []).filter((d) => !d.solvedAt && (!unit || d.unit === unit))
}

/** A question that whoever answers can understand without the course at hand. */
export function doubtQuestion(data: CourseData, d: Pick<Doubt, 'unit' | 'section' | 'text'>, context?: string): string {
  const { pack } = data
  const unit = unitTitle(pack, d.unit)
  const italian = pack.language === 'it'
  const body = (context ?? '').replace(/<[^>]+>/g, '').trim().slice(0, 6000)
  return (
    italian
      ? [
          `Sto preparando l'esame di ${pack.title} (università, ingegneria). Argomento: ${unit}. Parte: ${d.section}.`,
          d.text ? `Non ho capito questo: ${d.text}` : 'Non ho capito questa parte.',
          'Spiegamela da zero, con parole semplici e un esempio della vita di tutti i giorni. Poi rifai i passaggi uno per uno con numeri facili, dicendo perché si fa ogni passaggio. Alla fine fammi una domanda per vedere se ho capito.',
          body ? `Ecco il testo che sto studiando:\n\n${body}` : ''
        ]
      : [
          `I am preparing the exam of ${pack.title} (university). Topic: ${unit}. Part: ${d.section}.`,
          d.text ? `I did not understand this: ${d.text}` : 'I did not understand this part.',
          'Explain it from scratch, in plain words and with an everyday example. Then go through the steps one by one with easy numbers, saying why each step is done. At the end ask me a question to check that I got it.',
          body ? `This is the text I am studying:\n\n${body}` : ''
        ]
  )
    .filter(Boolean)
    .join('\n\n')
}

export async function copyQuestion(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast('Question copied: paste it in any chat', 'success')
  } catch {
    toast('Cannot copy the question.', 'error')
  }
}

/** "I don't get this", next to what is not clear. */
export function DoubtButton({ open, onSave }: { open: boolean; onSave(text: string): void }) {
  const [asking, setAsking] = useState(false)
  const [text, setText] = useState('')
  if (open) {
    return (
      <span className="doubt-marked">
        <HelpCircle size={14} /> In your doubts
      </span>
    )
  }
  if (!asking) {
    return (
      <button className="doubt-btn" onClick={() => setAsking(true)}>
        <HelpCircle size={14} /> I don't get this
      </button>
    )
  }
  const save = (): void => {
    onSave(text.trim())
    setAsking(false)
    setText('')
  }
  return (
    <span className="doubt-form">
      <input
        autoFocus
        value={text}
        placeholder="What is not clear? (you can leave it empty)"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') setAsking(false)
        }}
      />
      <button className="btn small primary" onClick={save}>
        Save the doubt
      </button>
      <button className="btn small" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  )
}

export function DoubtList({
  data,
  doubts,
  onSolved,
  contextOf
}: {
  data: CourseData
  doubts: Doubt[]
  onSolved(id: string): void
  /** Text of the lesson around the doubt, for the question. */
  contextOf(d: Doubt): string
}) {
  const links = useCourseLinks()
  return (
    <div className="doubt-list">
      {doubts.map((d) => (
        <div key={d.id} className="doubt-row">
          <div className="doubt-main">
            <Md inline text={d.section} className="doubt-section" />
            {d.text && <span className="doubt-text">{d.text}</span>}
            <span className="muted small">{unitTitle(data.pack, d.unit)}</span>
          </div>
          <div className="doubt-actions">
            {links && links.currentUnit !== d.unit && (
              <button className="btn small" onClick={() => openUnit(links.coursePageId, d.unit)}>
                <GraduationCap size={13} /> Open the unit
              </button>
            )}
            <button
              className="btn small"
              title="A complete question, with the text you are studying: paste it in a free AI chat or send it to someone"
              onClick={() => void copyQuestion(doubtQuestion(data, d, contextOf(d)))}
            >
              <ClipboardCopy size={13} /> Copy the question
            </button>
            <button className="btn small" onClick={() => onSolved(d.id)}>
              <Check size={13} /> Clear now
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
