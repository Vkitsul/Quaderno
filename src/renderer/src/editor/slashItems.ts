import type { Editor, Range } from '@tiptap/core'
import {
  Code,
  Divide,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Image,
  List,
  ListChecks,
  ListCollapse,
  ListOrdered,
  type LucideIcon,
  MessageSquareQuote,
  Pilcrow,
  Sigma,
  SquareFunction,
  Table,
  Lightbulb
} from 'lucide-react'

export interface SlashItem {
  id: string
  title: string
  hint: string
  icon: LucideIcon
  keywords: string
  group: string
  run(editor: Editor, range: Range): void
}

export const SLASH_ITEMS: SlashItem[] = [
  {
    id: 'text',
    title: 'Testo',
    hint: 'Un paragrafo semplice',
    icon: Pilcrow,
    keywords: 'testo paragrafo text paragraph',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run()
  },
  {
    id: 'h1',
    title: 'Titolo 1',
    hint: 'Titolo di sezione grande',
    icon: Heading1,
    keywords: 'titolo heading h1 sezione',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run()
  },
  {
    id: 'h2',
    title: 'Titolo 2',
    hint: 'Titolo di sezione medio',
    icon: Heading2,
    keywords: 'titolo heading h2 sottotitolo',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run()
  },
  {
    id: 'h3',
    title: 'Titolo 3',
    hint: 'Titolo di sezione piccolo',
    icon: Heading3,
    keywords: 'titolo heading h3',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run()
  },
  {
    id: 'bullet',
    title: 'Elenco puntato',
    hint: 'Un semplice elenco',
    icon: List,
    keywords: 'elenco lista puntato bullet list',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run()
  },
  {
    id: 'ordered',
    title: 'Elenco numerato',
    hint: 'Elenco con numeri',
    icon: ListOrdered,
    keywords: 'elenco numerato ordered list numeri',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run()
  },
  {
    id: 'todo',
    title: 'Lista di cose da fare',
    hint: 'Caselle da spuntare',
    icon: ListChecks,
    keywords: 'todo task checkbox da fare caselle',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run()
  },
  {
    id: 'toggle',
    title: 'Blocco a scomparsa',
    hint: 'Contenuto che si apre e si chiude',
    icon: ListCollapse,
    keywords: 'toggle scomparsa details soluzione nascondi',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setDetails().run()
  },
  {
    id: 'quote',
    title: 'Citazione',
    hint: 'Un passaggio citato',
    icon: MessageSquareQuote,
    keywords: 'citazione quote blockquote',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run()
  },
  {
    id: 'callout',
    title: 'Riquadro',
    hint: 'Evidenzia una definizione o un avviso',
    icon: Lightbulb,
    keywords: 'riquadro callout nota avviso definizione teorema box',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setCallout().run()
  },
  {
    id: 'mathblock',
    title: 'Formula',
    hint: 'Equazione LaTeX su una riga a sé',
    icon: SquareFunction,
    keywords: 'formula equazione math latex tex blocco display',
    group: 'Matematica',
    run: (e, r) => e.chain().focus().deleteRange(r).insertBlockMath().run()
  },
  {
    id: 'mathinline',
    title: 'Formula nel testo',
    hint: 'Formula LaTeX dentro la riga',
    icon: Sigma,
    keywords: 'formula inline math latex tex linea',
    group: 'Matematica',
    run: (e, r) => e.chain().focus().deleteRange(r).insertInlineMath().run()
  },
  {
    id: 'code',
    title: 'Codice',
    hint: 'Blocco di codice con colori',
    icon: Code,
    keywords: 'codice code programma snippet',
    group: 'Inserisci',
    run: (e, r) => e.chain().focus().deleteRange(r).setCodeBlock().run()
  },
  {
    id: 'table',
    title: 'Tabella',
    hint: 'Tabella con righe e colonne',
    icon: Table,
    keywords: 'tabella table griglia',
    group: 'Inserisci',
    run: (e, r) =>
      e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
  },
  {
    id: 'image',
    title: 'Immagine',
    hint: 'Carica una foto o uno schema',
    icon: Image,
    keywords: 'immagine foto image picture figura',
    group: 'Inserisci',
    run: (e, r) => e.chain().focus().deleteRange(r).pickAndInsertMedia('image').run()
  },
  {
    id: 'pdf',
    title: 'PDF',
    hint: 'Incorpora un PDF nella nota',
    icon: FileText,
    keywords: 'pdf documento slide dispense',
    group: 'Inserisci',
    run: (e, r) => e.chain().focus().deleteRange(r).pickAndInsertMedia('pdf').run()
  },
  {
    id: 'divider',
    title: 'Divisore',
    hint: 'Linea di separazione',
    icon: Divide,
    keywords: 'divisore linea separatore hr divider',
    group: 'Inserisci',
    run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run()
  }
]

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function filterSlashItems(query: string): SlashItem[] {
  const q = norm(query.trim())
  if (!q) return SLASH_ITEMS
  return SLASH_ITEMS.filter((it) => norm(`${it.title} ${it.keywords}`).includes(q))
}
