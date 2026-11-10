import type { DocJSON, PageMeta } from '@shared/types'
import { loadContent } from '@/store/content'
import { useWorkspace, pageTitle } from '@/store/workspace'
import { toast } from '@/store/ui'
import { storage } from './storage'

/**
 * Esportazione delle note: Markdown (con formule `$…$` e `$$…$$`, compatibile
 * con Obsidian, Typora, VS Code) e stampa / PDF tramite la finestra di stampa
 * del sistema.
 */

type Mark = NonNullable<DocJSON['marks']>[number]

function escapeMd(text: string): string {
  return text.replace(/([\\`*_[\]#<>|])/g, '\\$1')
}

function wrapMarks(text: string, marks: Mark[] | undefined): string {
  if (!marks?.length) return text
  let out = text
  let link: string | null = null
  for (const m of marks) {
    switch (m.type) {
      case 'bold':
        out = `**${out}**`
        break
      case 'italic':
        out = `*${out}*`
        break
      case 'strike':
        out = `~~${out}~~`
        break
      case 'underline':
        out = `<u>${out}</u>`
        break
      case 'highlight':
        out = `<mark>${out}</mark>`
        break
      case 'subscript':
        out = `<sub>${out}</sub>`
        break
      case 'superscript':
        out = `<sup>${out}</sup>`
        break
      case 'link':
        link = String(m.attrs?.href ?? '')
        break
    }
  }
  return link ? `[${out}](${link})` : out
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

class Serializer {
  private images = new Map<string, string>()

  async prepare(doc: DocJSON): Promise<void> {
    // Le immagini si incorporano nel file, così il Markdown resta autonomo.
    const ids = new Set<string>()
    const walk = (n: DocJSON): void => {
      if (n.type === 'image' && n.attrs?.assetId) ids.add(String(n.attrs.assetId))
      n.content?.forEach(walk)
    }
    walk(doc)
    for (const id of ids) {
      try {
        const res = await fetch(await storage.assetUrl(id))
        this.images.set(id, await blobToDataUrl(await res.blob()))
      } catch {
        // Immagine mancante: resta solo il testo alternativo.
      }
    }
  }

  inline(nodes: DocJSON[] | undefined): string {
    if (!nodes) return ''
    return nodes
      .map((n) => {
        switch (n.type) {
          case 'text': {
            const isCode = n.marks?.some((m) => m.type === 'code')
            const t = isCode ? `\`${n.text ?? ''}\`` : escapeMd(n.text ?? '')
            return wrapMarks(t, n.marks?.filter((m) => m.type !== 'code'))
          }
          case 'hardBreak':
            return '  \n'
          case 'inlineMath':
            return `$${n.attrs?.latex ?? ''}$`
          case 'pdfRef': {
            const page = useWorkspace.getState().pages[String(n.attrs?.pageId)]
            return `[${pageTitle(page)}, p. ${n.attrs?.page}]`
          }
          default:
            return this.inline(n.content)
        }
      })
      .join('')
  }

  block(n: DocJSON, indent = ''): string {
    const children = (nodes: DocJSON[] | undefined, ind = indent): string =>
      (nodes ?? []).map((c) => this.block(c, ind)).join('\n\n')
    switch (n.type) {
      case 'paragraph':
        return indent + this.inline(n.content)
      case 'heading':
        return `${indent}${'#'.repeat(Number(n.attrs?.level ?? 1))} ${this.inline(n.content)}`
      case 'blockquote':
        return children(n.content)
          .split('\n')
          .map((l) => `${indent}> ${l.slice(indent.length)}`)
          .join('\n')
      case 'callout': {
        const body = children(n.content).split('\n')
        body[0] = `${n.attrs?.emoji ?? '💡'} ${body[0]}`
        return body.map((l) => `${indent}> ${l}`).join('\n')
      }
      case 'bulletList':
      case 'orderedList':
      case 'taskList': {
        let i = Number(n.attrs?.start ?? 1)
        return (n.content ?? [])
          .map((item) => {
            const marker =
              n.type === 'orderedList'
                ? `${i++}. `
                : n.type === 'taskList'
                  ? `- [${item.attrs?.checked ? 'x' : ' '}] `
                  : '- '
            const [first, ...rest] = item.content ?? []
            const head = first ? this.block(first, '').trimStart() : ''
            const sub = rest.map((c) => this.block(c, indent + '  ')).join('\n')
            return `${indent}${marker}${head}${sub ? `\n${sub}` : ''}`
          })
          .join('\n')
      }
      case 'codeBlock':
        return `${indent}\`\`\`${n.attrs?.language ?? ''}\n${(n.content ?? []).map((t) => t.text ?? '').join('')}\n${indent}\`\`\``
      case 'horizontalRule':
        return `${indent}---`
      case 'blockMath':
        return `${indent}$$\n${n.attrs?.latex ?? ''}\n${indent}$$`
      case 'image': {
        const id = n.attrs?.assetId ? String(n.attrs.assetId) : null
        const src = (id && this.images.get(id)) || String(n.attrs?.src ?? '')
        const cap = String(n.attrs?.caption ?? '')
        return `${indent}![${cap || String(n.attrs?.alt ?? '')}](${src})${cap ? `\n${indent}*${cap}*` : ''}`
      }
      case 'pdfEmbed':
        return `${indent}📄 *${n.attrs?.name ?? 'PDF'}*`
      case 'details': {
        const [summary, content] = n.content ?? []
        return `${indent}<details>\n${indent}<summary>${this.inline(summary?.content)}</summary>\n\n${children(content?.content)}\n\n${indent}</details>`
      }
      case 'table': {
        const rows = (n.content ?? []).map((row) =>
          (row.content ?? []).map((cell) =>
            (cell.content ?? []).map((p) => this.inline(p.content)).join('<br>').replace(/\|/g, '\\|')
          )
        )
        if (!rows.length) return ''
        const cols = Math.max(...rows.map((r) => r.length))
        const line = (r: string[]): string => `${indent}| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`
        return [line(rows[0]), `${indent}|${' --- |'.repeat(cols)}`, ...rows.slice(1).map(line)].join('\n')
      }
      default:
        return children(n.content)
    }
  }
}

export async function docToMarkdown(doc: DocJSON, title?: string): Promise<string> {
  const s = new Serializer()
  await s.prepare(doc)
  const body = (doc.content ?? []).map((n) => s.block(n)).join('\n\n')
  return `${title ? `# ${title}\n\n` : ''}${body.replace(/\n{3,}/g, '\n\n')}\n`
}

function download(name: string, data: Blob): void {
  const url = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'nota'
}

export async function exportMarkdown(page: PageMeta): Promise<void> {
  const content = await loadContent(page.id)
  if (!content.doc) {
    toast('La pagina è vuota.', 'info')
    return
  }
  const title = pageTitle(page)
  const md = await docToMarkdown(content.doc, title)
  download(`${safeFileName(title)}.md`, new Blob([md], { type: 'text/markdown;charset=utf-8' }))
}

/** Apre la finestra di stampa per la pagina (da lì si può anche salvare in PDF). */
export function printPage(page: PageMeta): void {
  const ws = useWorkspace.getState()
  if (ws.activeId !== page.id) ws.openPage(page.id)
  // Si lascia il tempo di disegnare la pagina e le formule prima di stampare.
  setTimeout(() => window.print(), ws.activeId === page.id ? 50 : 700)
}
