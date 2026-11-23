import { useEffect, useState } from 'react'
import { useUi } from '@/store/ui'
import { useWorkspace } from '@/store/workspace'
import { SUBJECT_COLORS } from '@/lib/study'
import { Modal } from './Modal'
import { EmojiPicker } from './EmojiPicker'

const SUGGESTED = ['📐', '🧮', '🧪', '🧬', '⚛️', '💻', '📊', '⚖️', '🏛️', '🌍', '🩺', '📚']

/** New subject: name, emoji, color, exam date and length. */
export function NewSubjectDialog() {
  const open = useUi((s) => s.newSubjectOpen)
  const close = (): void => useUi.getState().set({ newSubjectOpen: false })
  return (
    <Modal open={open} onClose={close} title="New subject" className="subject-dialog">
      {open && <Body onClose={close} />}
    </Modal>
  )
}

function Body({ onClose }: { onClose(): void }) {
  const count = useWorkspace((s) => Object.values(s.pages).filter((p) => p.kind === 'subject').length)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('📐')
  const [color, setColor] = useState(SUBJECT_COLORS[count % SUBJECT_COLORS.length])
  const [examDate, setExamDate] = useState('')
  const [minutes, setMinutes] = useState(120)
  const [picker, setPicker] = useState<DOMRect | null>(null)

  useEffect(() => setIcon(SUGGESTED[count % SUGGESTED.length]), [])

  const create = (): void => {
    const title = name.trim()
    if (!title) return
    const ws = useWorkspace.getState()
    const subject = ws.createSubject({ title, icon, color, examDate: examDate || null, examMinutes: minutes })
    ws.openPage(subject.id)
    onClose()
  }

  return (
    <div className="modal-body subject-form">
      <div className="subject-form-name">
        <button
          type="button"
          className="subject-form-icon"
          style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
          onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}
          title="Choose the icon"
        >
          {icon}
        </button>
        <input
          autoFocus
          value={name}
          placeholder="Name of the subject (e.g. Calculus 1)"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && create()}
        />
      </div>
      <label className="subject-form-row">
        <span>Color</span>
        <span className="subject-form-colors">
          {SUBJECT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`color-dot ${c === color ? 'on' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
            />
          ))}
        </span>
      </label>
      <label className="subject-form-row">
        <span>Exam date</span>
        <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        <span className="muted small">optional, for the countdown</span>
      </label>
      <label className="subject-form-row">
        <span>Exam length</span>
        <input
          type="number"
          min={10}
          max={600}
          step={10}
          value={minutes}
          onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 120))}
        />
        <span className="muted small">minutes, for timed mock exams</span>
      </label>
      <p className="muted small subject-form-note">
        The subject comes with two folders: <strong>📘 Theory</strong> (lecture notes, slides, lessons) and{' '}
        <strong>📝 Exams</strong> (past exam papers, each with its own status).
      </p>
      <div className="subject-form-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!name.trim()} onClick={create}>
          Create subject
        </button>
      </div>
      {picker && <EmojiPicker anchor={picker} onClose={() => setPicker(null)} onPick={(e) => e && setIcon(e)} />}
    </div>
  )
}
