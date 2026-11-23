import { create } from 'zustand'

/** Open branches in the page tree, remembered between starts. */

const KEY = 'quaderno:expanded'

function load(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function save(s: Set<string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s]))
  } catch {
    // Just a convenience: if storage does not work, the tree starts collapsed.
  }
}

interface ExpandedState {
  open: Set<string>
  toggle(id: string): void
  expand(ids: string[]): void
}

export const useExpanded = create<ExpandedState>((set, get) => ({
  open: load(),
  toggle(id) {
    const next = new Set(get().open)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    save(next)
    set({ open: next })
  },
  expand(ids) {
    const cur = get().open
    if (ids.every((id) => cur.has(id))) return
    const next = new Set(cur)
    ids.forEach((id) => next.add(id))
    save(next)
    set({ open: next })
  }
}))
