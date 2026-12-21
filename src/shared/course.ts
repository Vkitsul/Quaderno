/**
 * Guided course: a study path built from a subject's materials (textbook,
 * cheat sheet, past exams), imported as a "course pack" JSON file.
 *
 * The pack is the fixed part (units, lessons, quizzes, the map of past
 * exams); the state is what the student did and how it went. The study plan
 * is never stored: it is computed again from the pack, the state and the exam
 * date every time something changes, so it adapts on its own.
 */

/** Version of the pack format understood by this app. */
export const COURSE_FORMAT = 'quaderno-course'
export const COURSE_VERSION = 1

// --- Pack ------------------------------------------------------------------------

/** A file of the subject's materials, found among its PDFs by name. */
export interface CourseMaterial {
  /** Short key used by the references (`book`, `cheat`, `exam-2024-01-17`). */
  key: string
  /** File name, with an optional path relative to the course folder. */
  file: string
  label: string
  /** Where the PDF goes when the materials are imported. */
  role: 'theory' | 'exams'
  /** Exams only: file with the official solution, linked to the exam. */
  solution?: string
}

/** A place in a material: "Exam book, p. 42". */
export interface CourseRef {
  material: string
  page?: number
  label?: string
}

export type QuestionType = 'choice' | 'truefalse' | 'open'

export interface CourseQuestion {
  id: string
  type: QuestionType
  /** Markdown with `$…$` formulas. */
  prompt: string
  /** `choice` only: the options (Markdown). */
  options?: string[]
  /** `choice`: index of the right option; `truefalse`: the right value. Open questions are self-graded. */
  answer?: number | boolean
  /** Explanation or model answer (Markdown), shown after answering. */
  solution: string
  /** Heading of the lesson after which it is asked, as a checkpoint. Without it, the question waits for the final quiz. */
  after?: string
}

/** One move of a guided exercise. */
export interface DrillStep {
  /** What to do now, as a question to the student. */
  ask: string
  /** A nudge, before giving the answer away. */
  hint?: string
  answer: string
  /** The reason behind it, in plain words. */
  why?: string
}

/** An exercise solved together, one step at a time. */
export interface Drill {
  id: string
  title: string
  minutes?: number
  prompt: string
  steps: DrillStep[]
  /** The method to reuse on similar exercises. */
  recipe?: string
}

export interface CourseUnit {
  id: string
  title: string
  /** Group shown in the list (for example "Part I · Theory"). */
  part?: string
  /** How much the unit counts at the exam, from 1 (rare) to 3 (every exam). */
  weight: number
  /** Expected minutes for the first study of the unit. */
  minutes: number
  /** One-line summary for the lists. */
  summary: string
  /** The lesson (Markdown with formulas). */
  lesson: string
  keyPoints: string[]
  /** Typical mistakes that cost points. */
  traps?: string[]
  refs: CourseRef[]
  quiz: CourseQuestion[]
  drills?: Drill[]
}

export interface PastExamExercise {
  /** Label: "1", "2a", … */
  n: string
  title: string
  points: number
  units: string[]
}

/** A real past exam, used as a timed mock exam. */
export interface PastExam {
  id: string
  title: string
  /** YYYY-MM-DD */
  date?: string
  /** Key of the material with the exam text. */
  material: string
  minutes?: number
  exercises: PastExamExercise[]
  /** Where a worked solution is, when there is no official one (or in addition to it). */
  solutionRef?: CourseRef
}

/**
 * A concept of the course. Wherever it is named in a lesson, a key point or a
 * solution, hovering it shows the definition, the unit that teaches it and
 * the pages of the materials where it is explained.
 */
export interface GlossaryEntry {
  term: string
  /** Other ways the text names it (plurals, abbreviations). */
  aliases?: string[]
  /** One or two sentences (Markdown with formulas). */
  definition: string
  /** Unit that teaches it. */
  unit?: string
  refs?: CourseRef[]
}

export interface CoursePack {
  format: typeof COURSE_FORMAT
  version: number
  /** Stable identifier: importing a newer pack with the same id keeps the progress. */
  id: string
  title: string
  /** Edition of the pack, shown in the settings. */
  edition?: string
  /** Language of the contents (they follow the course, the app stays in English). */
  language?: string
  description?: string
  examMinutes?: number
  /** How the exam is made, in a few lines (Markdown). */
  examFormat?: string
  materials: CourseMaterial[]
  units: CourseUnit[]
  exams: PastExam[]
  glossary?: GlossaryEntry[]
  /** Key of the material shown as the cheat sheet (F2), when the subject has not chosen another PDF. */
  cheatSheet?: string
}

// --- State -----------------------------------------------------------------------

/** `practice`: a session of mistakes or flashcards (target `mistakes` or `cards`). */
export type ActivityKind = 'lesson' | 'review' | 'quiz' | 'exam' | 'practice'

/** How hard it felt: 1 easy, 2 fine, 3 hard, 4 very hard. */
export type Difficulty = 1 | 2 | 3 | 4

/** Result of an exercise of a mock exam, as judged by the student. */
export type ExerciseResult = 'solved' | 'partial' | 'failed' | 'skipped'

export interface ActivityLog {
  id: string
  kind: ActivityKind
  /** Unit (lesson, review, quiz) or past exam id. */
  target: string
  at: number
  minutes?: number
  difficulty: Difficulty
  /** 0..1 when measurable (quiz, mock exam). */
  score?: number
  /** Mock exams: result of each exercise, by label. */
  exercises?: Record<string, ExerciseResult>
  /** Mock exams: minutes spent on each exercise, when they were timed one by one. */
  exerciseMinutes?: Record<string, number>
  /** A single exercise of a past exam done as practice on a unit (kind `quiz`). */
  exercise?: { exam: string; n: string; result: ExerciseResult }
  /** A guided exercise of the unit (kind `quiz`): its id. */
  drill?: string
  note?: string
}

export interface UnitState {
  /** First study done. */
  learned: boolean
  /** Estimated mastery, 0..1. */
  mastery: number
  /** When it was last studied or reviewed. */
  lastAt: number | null
  /** Days until the next review. */
  interval: number
  /** Times it felt hard or went badly in a row. */
  struggles: number
}

export interface CourseSettings {
  /** Minutes of study per day. */
  dailyMinutes: number
  /** Days of the week without study (0 = Sunday). */
  restDays: number[]
  /** Share of the common study time compared with the other exams: 1 is normal. */
  priority?: number
  /** Study time shared by all the exams of the session. Every course keeps a copy: the latest one counts. */
  session?: SessionSettings
}

export interface SessionSettings {
  /** Minutes of study per day, over all the exams. */
  minutes: number
  restDays: number[]
  /** Single days without study (YYYY-MM-DD). */
  daysOff?: string[]
  /** When it was last changed. */
  at: number
}

export interface CourseState {
  units: Record<string, UnitState>
  log: ActivityLog[]
  settings: CourseSettings
  /** Mock exam started from the course and not yet recorded. */
  pendingExam?: PendingExam | null
  /** Questions answered wrong, until they are answered right twice in a row. Key: `unit/question`. */
  mistakes?: Record<string, Mistake>
  /** Glossary flashcards, by term. */
  cards?: Record<string, CardState>
  /** The student's own highlights and notes, by unit. */
  notes?: Record<string, UnitNotes>
  /** Guided exercises done, by `unit/drill`: the last result. */
  drills?: Record<string, { result: ExerciseResult; at: number }>
  /** What was not clear, until it is. */
  doubts?: Doubt[]
  /** Estimated grade at the end of each study day (YYYY-MM-DD). */
  grades?: Record<string, number>
}

/** Something not understood in a lesson. */
export interface Doubt {
  id: string
  unit: string
  /** Heading of the section, or title of the guided exercise. */
  section: string
  text?: string
  at: number
  /** When it became clear. */
  solvedAt?: number
}

export interface PendingExam {
  examId: string
  startedAt: number
  /** Milliseconds spent on each exercise (closed stretches only). */
  spent?: Record<string, number>
  /** Exercise being worked on now, and since when. */
  current?: { n: string; since: number } | null
}

export interface Mistake {
  unit: string
  question: string
  /** Last time it was answered wrong. */
  at: number
  /** Right answers in a row since then, at most one a day: at 2 it is fixed. */
  streak: number
  /** Last right answer (a second one on the same day does not count). */
  rightAt?: number
  /** Times it was answered wrong. */
  misses: number
}

/** Leitner box of a flashcard: 0 new or missed, up to 4 known well. */
export interface CardState {
  box: number
  /** Day (start of day, ms) from which it is due again. */
  due: number
}

export interface UnitNotes {
  /** Sentences of the lesson the student highlighted (matched again by text). */
  highlights?: string[]
  /** Free notes (Markdown). */
  text?: string
  /** Sections of the lesson read so far, to pick it up again. */
  read?: number
}

export interface CourseData {
  pack: CoursePack
  state: CourseState
  importedAt: number
}
