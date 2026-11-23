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
    title: 'Text',
    hint: 'A plain paragraph',
    icon: Pilcrow,
    keywords: 'text paragraph plain',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run()
  },
  {
    id: 'h1',
    title: 'Heading 1',
    hint: 'Large section heading',
    icon: Heading1,
    keywords: 'heading title h1 section',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run()
  },
  {
    id: 'h2',
    title: 'Heading 2',
    hint: 'Medium section heading',
    icon: Heading2,
    keywords: 'heading title h2 subtitle',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run()
  },
  {
    id: 'h3',
    title: 'Heading 3',
    hint: 'Small section heading',
    icon: Heading3,
    keywords: 'heading title h3',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run()
  },
  {
    id: 'bullet',
    title: 'Bulleted list',
    hint: 'A simple list',
    icon: List,
    keywords: 'list bullet bulleted unordered',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run()
  },
  {
    id: 'ordered',
    title: 'Numbered list',
    hint: 'A list with numbers',
    icon: ListOrdered,
    keywords: 'list numbered ordered numbers',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run()
  },
  {
    id: 'todo',
    title: 'To-do list',
    hint: 'Boxes to tick',
    icon: ListChecks,
    keywords: 'todo task checkbox to-do check',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run()
  },
  {
    id: 'toggle',
    title: 'Toggle block',
    hint: 'Content that opens and closes',
    icon: ListCollapse,
    keywords: 'toggle collapse details solution hide',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setDetails().run()
  },
  {
    id: 'quote',
    title: 'Quote',
    hint: 'A quoted passage',
    icon: MessageSquareQuote,
    keywords: 'quote blockquote citation',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run()
  },
  {
    id: 'callout',
    title: 'Callout',
    hint: 'Highlights a definition or a warning',
    icon: Lightbulb,
    keywords: 'callout note warning definition theorem box',
    group: 'Base',
    run: (e, r) => e.chain().focus().deleteRange(r).setCallout().run()
  },
  {
    id: 'mathblock',
    title: 'Formula',
    hint: 'LaTeX equation on a line of its own',
    icon: SquareFunction,
    keywords: 'formula equation math latex tex block display',
    group: 'Math',
    run: (e, r) => e.chain().focus().deleteRange(r).insertBlockMath().run()
  },
  {
    id: 'mathinline',
    title: 'Inline formula',
    hint: 'LaTeX formula inside the line',
    icon: Sigma,
    keywords: 'formula inline math latex tex line',
    group: 'Math',
    run: (e, r) => e.chain().focus().deleteRange(r).insertInlineMath().run()
  },
  {
    id: 'code',
    title: 'Code',
    hint: 'Code block with syntax colors',
    icon: Code,
    keywords: 'code program snippet',
    group: 'Insert',
    run: (e, r) => e.chain().focus().deleteRange(r).setCodeBlock().run()
  },
  {
    id: 'table',
    title: 'Table',
    hint: 'Table with rows and columns',
    icon: Table,
    keywords: 'table grid',
    group: 'Insert',
    run: (e, r) =>
      e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
  },
  {
    id: 'image',
    title: 'Image',
    hint: 'Upload a photo or a diagram',
    icon: Image,
    keywords: 'image photo picture figure',
    group: 'Insert',
    run: (e, r) => e.chain().focus().deleteRange(r).pickAndInsertMedia('image').run()
  },
  {
    id: 'pdf',
    title: 'PDF',
    hint: 'Embed a PDF in the note',
    icon: FileText,
    keywords: 'pdf document slides lecture notes',
    group: 'Insert',
    run: (e, r) => e.chain().focus().deleteRange(r).pickAndInsertMedia('pdf').run()
  },
  {
    id: 'divider',
    title: 'Divider',
    hint: 'Separator line',
    icon: Divide,
    keywords: 'divider line separator hr rule',
    group: 'Insert',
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
