import { Extension } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Maniglia dei blocchi, come in Notion: passando con il mouse su un blocco
 * compaiono a sinistra un "+" (aggiunge un blocco sotto) e "⋮⋮" (si trascina
 * per spostare il blocco dove si vuole, con un clic apre il menu del blocco).
 *
 * Nelle liste la maniglia si aggancia al singolo punto dell'elenco, altrove al
 * blocco di primo livello (paragrafo, immagine, formula, tabella…).
 */

export interface BlockHandleOptions {
  onMenu: ((pos: number, anchor: DOMRect) => void) | null
}

const LIST_ITEMS = new Set(['listItem', 'taskItem'])
const HANDLE_W = 44

const GRIP_SVG =
  '<svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="2.5" cy="3" r="1.5"/><circle cx="7.5" cy="3" r="1.5"/><circle cx="2.5" cy="8" r="1.5"/><circle cx="7.5" cy="8" r="1.5"/><circle cx="2.5" cy="13" r="1.5"/><circle cx="7.5" cy="13" r="1.5"/></svg>'
const PLUS_SVG =
  '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 2v10M2 7h10"/></svg>'

function findBlock(view: EditorView, y: number): number | null {
  const box = (view.dom as HTMLElement).getBoundingClientRect()
  if (y < box.top || y > box.bottom) return null
  const res = view.posAtCoords({ left: box.left + Math.min(80, box.width / 3), top: y })
  if (!res) return null
  const { doc } = view.state
  if (res.inside >= 0) {
    const $i = doc.resolve(res.inside)
    if ($i.depth === 0) return res.inside
  }
  const $p = doc.resolve(res.inside >= 0 ? res.inside : res.pos)
  if ($p.depth === 0) return res.inside >= 0 ? res.inside : null
  for (let d = $p.depth; d >= 1; d--) {
    if (LIST_ITEMS.has($p.node(d).type.name)) return $p.before(d)
  }
  return $p.before(1)
}

export const BlockHandle = Extension.create<BlockHandleOptions>({
  name: 'blockHandle',

  addOptions() {
    return { onMenu: null }
  },

  addKeyboardShortcuts() {
    /** Blocco su cui agiscono le scorciatoie: il punto di elenco o il blocco di primo livello. */
    const current = (): { pos: number; depth: number } | null => {
      const { selection } = this.editor.state
      if (selection instanceof NodeSelection && selection.$from.depth === 0) return { pos: selection.from, depth: 1 }
      const $f = selection.$from
      if ($f.depth === 0) return null
      for (let d = $f.depth; d >= 1; d--) {
        if (LIST_ITEMS.has($f.node(d).type.name)) return { pos: $f.before(d), depth: d }
      }
      return { pos: $f.before(1), depth: 1 }
    }

    const move = (dir: -1 | 1): boolean => {
      const cur = current()
      if (!cur) return false
      const { state, view } = this.editor
      const node = state.doc.nodeAt(cur.pos)
      if (!node) return false
      const $pos = state.doc.resolve(cur.pos)
      const index = $pos.index()
      const parent = $pos.parent
      const sibling = dir < 0 ? (index > 0 ? parent.child(index - 1) : null) : index + 1 < parent.childCount ? parent.child(index + 1) : null
      if (!sibling) return true
      const offset = state.selection.from - cur.pos
      const tr = state.tr.delete(cur.pos, cur.pos + node.nodeSize)
      const insertAt = dir < 0 ? cur.pos - sibling.nodeSize : cur.pos + sibling.nodeSize
      tr.insert(insertAt, node)
      const sel = state.selection instanceof NodeSelection
        ? NodeSelection.create(tr.doc, insertAt)
        : TextSelection.create(tr.doc, Math.min(insertAt + offset, tr.doc.content.size))
      view.dispatch(tr.setSelection(sel).scrollIntoView())
      return true
    }

    return {
      'Mod-d': () => {
        const cur = current()
        if (!cur) return false
        const node = this.editor.state.doc.nodeAt(cur.pos)
        if (!node) return false
        const tr = this.editor.state.tr.insert(cur.pos + node.nodeSize, node)
        this.editor.view.dispatch(tr.scrollIntoView())
        return true
      },
      'Mod-Shift-ArrowUp': () => move(-1),
      'Mod-Shift-ArrowDown': () => move(1)
    }
  },

  addProseMirrorPlugins() {
    const options = this.options
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('blockHandle'),
        view(view) {
          const wrapper = (view.dom as HTMLElement).parentElement
          if (!wrapper) return {}
          const handle = document.createElement('div')
          handle.className = 'block-handle'
          handle.contentEditable = 'false'
          const plus = document.createElement('button')
          plus.type = 'button'
          plus.className = 'block-handle-plus'
          plus.title = 'Aggiungi un blocco sotto'
          plus.innerHTML = PLUS_SVG
          const grip = document.createElement('div')
          grip.className = 'block-handle-grip'
          grip.draggable = true
          grip.title = 'Trascina per spostare · clic per le opzioni'
          grip.innerHTML = GRIP_SVG
          handle.append(plus, grip)
          wrapper.appendChild(handle)

          let current: number | null = null
          let dragging = false
          let raf = 0

          const hide = (): void => {
            if (dragging) return
            handle.classList.remove('is-visible')
            current = null
          }

          const place = (pos: number): void => {
            const dom = view.nodeDOM(pos) as HTMLElement | null
            if (!dom || !(dom instanceof HTMLElement)) return hide()
            const node = view.state.doc.nodeAt(pos)
            const rect = dom.getBoundingClientRect()
            const wrap = wrapper.getBoundingClientRect()
            const cs = getComputedStyle(dom)
            let lineH = parseFloat(cs.lineHeight)
            if (!Number.isFinite(lineH)) lineH = parseFloat(cs.fontSize) * 1.5 || 24
            const firstLine = node?.isAtom || node?.type.name === 'table' ? 28 : lineH
            const top = rect.top - wrap.top + parseFloat(cs.paddingTop || '0') + (firstLine - 24) / 2
            const indent = node && LIST_ITEMS.has(node.type.name) ? 24 : 0
            handle.style.transform = `translate(${rect.left - wrap.left - HANDLE_W - indent}px, ${Math.max(0, top)}px)`
            handle.classList.add('is-visible')
            current = pos
          }

          const onMove = (e: MouseEvent): void => {
            if (dragging || !editor.isEditable) return
            const y = e.clientY
            cancelAnimationFrame(raf)
            raf = requestAnimationFrame(() => {
              if (handle.contains(e.target as Node)) return
              const pos = findBlock(view, y)
              if (pos === null) return hide()
              if (pos !== current || !handle.classList.contains('is-visible')) place(pos)
            })
          }
          const onLeave = (e: MouseEvent): void => {
            if (handle.contains(e.relatedTarget as Node)) return
            hide()
          }
          const onKey = (): void => hide()

          wrapper.addEventListener('mousemove', onMove)
          wrapper.addEventListener('mouseleave', onLeave)
          view.dom.addEventListener('keydown', onKey)

          grip.addEventListener('dragstart', (e) => {
            if (current === null || !e.dataTransfer) return
            const { state } = view
            const node = state.doc.nodeAt(current)
            if (!node) return
            const sel = NodeSelection.create(state.doc, current)
            view.dispatch(state.tr.setSelection(sel))
            const slice = sel.content()
            const { dom, text } = view.serializeForClipboard(slice)
            e.dataTransfer.clearData()
            e.dataTransfer.setData('text/html', dom.innerHTML)
            e.dataTransfer.setData('text/plain', text)
            e.dataTransfer.effectAllowed = 'copyMove'
            const nodeDom = view.nodeDOM(current)
            if (nodeDom instanceof HTMLElement) e.dataTransfer.setDragImage(nodeDom, 0, 0)
            view.dragging = { slice, move: true, node: sel } as typeof view.dragging
            dragging = true
            wrapper.classList.add('is-dragging-block')
          })
          grip.addEventListener('dragend', () => {
            dragging = false
            wrapper.classList.remove('is-dragging-block')
            hide()
          })
          grip.addEventListener('click', () => {
            if (current === null) return
            const pos = current
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)))
            view.focus()
            options.onMenu?.(pos, grip.getBoundingClientRect())
          })
          plus.addEventListener('mousedown', (e) => e.preventDefault())
          plus.addEventListener('click', () => {
            if (current === null) return
            const { state } = view
            const node = state.doc.nodeAt(current)
            if (!node) return
            const { schema } = state
            let tr = state.tr
            if (node.type.name === 'paragraph' && node.content.size === 0) {
              tr = tr.setSelection(TextSelection.create(tr.doc, current + 1))
            } else {
              const after = current + node.nodeSize
              const fresh = LIST_ITEMS.has(node.type.name)
                ? node.type.create(null, schema.nodes.paragraph.create())
                : schema.nodes.paragraph.create()
              tr = tr.insert(after, fresh)
              tr = tr.setSelection(TextSelection.create(tr.doc, after + (LIST_ITEMS.has(node.type.name) ? 2 : 1)))
            }
            view.dispatch(tr.scrollIntoView())
            view.focus()
            editor.commands.insertContent('/')
            hide()
          })

          return {
            update(v, prev) {
              if (!dragging && !v.state.doc.eq(prev.doc)) hide()
            },
            destroy() {
              cancelAnimationFrame(raf)
              wrapper.removeEventListener('mousemove', onMove)
              wrapper.removeEventListener('mouseleave', onLeave)
              view.dom.removeEventListener('keydown', onKey)
              handle.remove()
            }
          }
        }
      })
    ]
  }
})
