import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, Check, GraduationCap, Layers3, RotateCcw, X, XCircle } from 'lucide-react'
import type { CourseData, CourseQuestion, CourseRef, GlossaryEntry } from '@shared/course'
import { MISTAKE_FIXED, cardsKnown, dueCards, mistakeKey, openMistakes } from '@/lib/course/planner'
import { Md } from './Md'
import { Quiz, type Answers } from './Quiz'
import { openRef, openUnit, refText, useCourseLinks } from './links'

/**
 * Short practice outside the plan: the questions answered wrong, until they
 * are answered right twice in a row, and flashcards of the glossary.
 */

function minutesSince(t: number): number {
  return Math.max(1, Math.round((Date.now() - t) / 60_000))
}

// --- Entry points ------------------------------------------------------------------------

export function PracticeCards({
  data,
  onMistakes,
  onCards,
  compact
}: {
  data: CourseData
  onMistakes(): void
  onCards(): void
  /** In Today: shown only when there is something to do. */
  compact?: boolean
}) {
  const { pack, state } = data
  const mistakes = openMistakes(pack, state).length
  const due = dueCards(pack, state).length
  const hasGlossary = (pack.glossary ?? []).length > 0
  if (compact && !mistakes && !due) return null
  return (
    <div className="practice-cards">
      {(!compact || mistakes > 0) && (
        <div className="practice-card">
          <XCircle size={18} className="practice-icon is-mistakes" />
          <div className="practice-main">
            <span className="practice-title">My mistakes</span>
            <span className="muted small">
              {mistakes
                ? `${mistakes} ${mistakes === 1 ? 'question' : 'questions'} to fix: each one goes away after ${MISTAKE_FIXED} right answers in a row, on different days`
                : 'No open mistakes. Questions you get wrong in any quiz end up here.'}
            </span>
          </div>
          <button className="btn small primary" disabled={!mistakes} onClick={onMistakes}>
            <RotateCcw size={13} /> Fix them
          </button>
        </div>
      )}
      {hasGlossary && (!compact || due > 0) && (
        <div className="practice-card">
          <Layers3 size={18} className="practice-icon is-cards" />
          <div className="practice-main">
            <span className="practice-title">Flashcards</span>
            <span className="muted small">
              {due ? `${due} ${due === 1 ? 'card' : 'cards'} for today` : 'Nothing due today.'} · {Math.round(cardsKnown(pack, state) * 100)}% of
              the glossary known well. New terms arrive once you have studied their unit.
            </span>
          </div>
          <button className="btn small primary" disabled={!due} onClick={onCards}>
            <Layers3 size={13} /> Go
          </button>
        </div>
      )}
    </div>
  )
}

// --- Mistakes ----------------------------------------------------------------------------

export function MistakesSession({
  data,
  onAnswer,
  onClose
}: {
  data: CourseData
  onAnswer(unit: string, question: string, value: number): void
  /** Back to the course, with the minutes spent and the share of right answers (when something was done). */
  onClose(result?: { minutes: number; score?: number }): void
}) {
  const started = useRef(Date.now())
  const { pack } = data
  // The list is taken once: a question fixed now stays on the page until the end.
  const [items] = useState(() => openMistakes(pack, data.state))
  const [answers, setAnswers] = useState<Answers>({})
  const byKey = useMemo(() => new Map(items.map((it) => [mistakeKey(it.unit.id, it.q.id), it])), [items])
  const questions: CourseQuestion[] = items.map((it) => ({ ...it.q, id: mistakeKey(it.unit.id, it.q.id) }))

  useEffect(() => {
    document.querySelector('.page-scroll')?.scrollTo({ top: 0 })
  }, [])

  const answered = Object.keys(answers).length
  const right = Object.values(answers).filter((v) => v >= 1).length
  const open = openMistakes(pack, data.state)

  return (
    <div className="course-session">
      <div className="session-bar">
        <button className="btn small" onClick={() => onClose(answered ? { minutes: minutesSince(started.current), score: right / answered } : undefined)}>
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-mode is-mistakes">Mistakes</span>
        <span className="session-title">Questions you got wrong</span>
        <span className="session-elapsed">
          {answered}/{items.length}
        </span>
      </div>
      <p className="muted small">
        Every question leaves the list after {MISTAKE_FIXED} right answers in a row on different days, here or in the
        quizzes of its unit. A wrong answer starts it again.
      </p>
      <Quiz
        questions={questions}
        answers={answers}
        labelOf={(q) => byKey.get(q.id)?.unit.title ?? ''}
        refsOf={(q) => byKey.get(q.id)?.unit.refs ?? []}
        onAnswer={(id, v) => {
          setAnswers((a) => ({ ...a, [id]: v }))
          const it = byKey.get(id)
          if (it) onAnswer(it.unit.id, it.q.id, v)
        }}
      />
      <div className="session-end">
        <span className="muted small">
          {answered ? `${right} right of ${answered}` : ''}
          {answered ? ` · ${open.length} still open` : ''}
        </span>
        <button className="btn primary" onClick={() => onClose(answered ? { minutes: minutesSince(started.current), score: right / answered } : undefined)}>
          Done
        </button>
      </div>
    </div>
  )
}

// --- Flashcards --------------------------------------------------------------------------

export function FlashcardsSession({
  data,
  onGrade,
  onClose
}: {
  data: CourseData
  onGrade(term: string, known: boolean): void
  onClose(result?: { minutes: number; score?: number }): void
}) {
  const started = useRef(Date.now())
  const { pack } = data
  const links = useCourseLinks()
  const [queue, setQueue] = useState<GlossaryEntry[]>(() => dueCards(pack, data.state))
  const [total] = useState(() => queue.length)
  const [flipped, setFlipped] = useState(false)
  const [stats, setStats] = useState({ known: 0, missed: 0 })
  const card = queue[0]

  const grade = (known: boolean): void => {
    if (!card) return
    onGrade(card.term, known)
    setStats((s) => (known ? { ...s, known: s.known + 1 } : { ...s, missed: s.missed + 1 }))
    // A missed card comes back at the end of this session too.
    setQueue((q) => (known ? q.slice(1) : [...q.slice(1), card]))
    setFlipped(false)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        setFlipped((f) => !f)
      } else if (flipped && (e.key === '1' || e.key === 'ArrowLeft')) grade(false)
      else if (flipped && (e.key === '2' || e.key === 'ArrowRight')) grade(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const unit = card?.unit ? pack.units.find((u) => u.id === card.unit) : undefined
  const done = total - queue.length

  return (
    <div className="course-session">
      <div className="session-bar">
        <button className="btn small" onClick={() => onClose(stats.known + stats.missed ? { minutes: minutesSince(started.current), score: stats.known / (stats.known + stats.missed) } : undefined)}>
          <ArrowLeft size={14} /> Back
        </button>
        <span className="session-mode is-cards">Flashcards</span>
        <span className="session-title">{pack.title}</span>
        <span className="session-elapsed">
          {Math.min(done, total)}/{total}
        </span>
      </div>

      {card ? (
        <>
          <button className={`flashcard ${flipped ? 'is-flipped' : ''}`} onClick={() => setFlipped((f) => !f)}>
            <span className="fc-term">{card.term}</span>
            {unit && <span className="fc-unit">{unit.title}</span>}
            {flipped ? (
              <Md text={card.definition} className="fc-def" link />
            ) : (
              <span className="fc-hint">Say the definition out loud, then turn the card (Space)</span>
            )}
          </button>
          {flipped && (
            <>
              <div className="fc-grade">
                <button className="btn" onClick={() => grade(false)}>
                  <X size={14} /> I didn't know it <kbd>1</kbd>
                </button>
                <button className="btn primary" onClick={() => grade(true)}>
                  <Check size={14} /> I knew it <kbd>2</kbd>
                </button>
              </div>
              {links && (unit || (card.refs ?? []).length > 0) && (
                <div className="fc-links">
                  {unit && (
                    <button className="btn small" onClick={() => openUnit(links.coursePageId, unit.id)}>
                      <GraduationCap size={13} /> Open the unit
                    </button>
                  )}
                  {(card.refs ?? []).map((r: CourseRef, i: number) => (
                    <button
                      key={i}
                      className="btn small ref-btn"
                      disabled={!links.materials[r.material]}
                      onClick={() => openRef(links.materials, r)}
                    >
                      <BookOpen size={13} /> {refText(r, links.materialLabels)}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="fc-done">
          <Check size={22} />
          <p>
            Done for today: {stats.known} known, {stats.missed} to see again. The cards you knew come back in a few
            days, later and later.
          </p>
          <button className="btn primary" onClick={() => onClose(stats.known + stats.missed ? { minutes: minutesSince(started.current), score: stats.known / (stats.known + stats.missed) } : undefined)}>
            Back to the course
          </button>
        </div>
      )}
    </div>
  )
}
