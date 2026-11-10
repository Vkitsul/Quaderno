import { Extension } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import { filterSlashItems, type SlashItem } from '../slashItems'
import { SlashMenu, type SlashMenuHandle } from '../SlashMenu'

/**
 * Menu "/" come in Notion: si digita la barra in un punto qualsiasi e si
 * sceglie il blocco da inserire, filtrando per nome.
 */
export const SlashCommand = Extension.create({
  name: 'slashCommand',

  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: new PluginKey('slashCommand'),
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        allowedPrefixes: [' ', '(', '\u00a0'],
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          return !$from.parent.type.spec.code
        },
        items: ({ query }) => filterSlashItems(query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let renderer: ReactRenderer<SlashMenuHandle> | null = null
          let unmount: (() => void) | null = null
          return {
            onStart(props: SuggestionProps<SlashItem, SlashItem>) {
              renderer = new ReactRenderer(SlashMenu, {
                props: { items: props.items, command: props.command },
                editor: props.editor
              })
              const el = renderer.element as HTMLElement
              el.classList.add('slash-popup')
              unmount = props.mount(el)
            },
            onUpdate(props: SuggestionProps<SlashItem, SlashItem>) {
              renderer?.updateProps({ items: props.items, command: props.command })
            },
            onKeyDown(props: SuggestionKeyDownProps) {
              if (props.event.key === 'Escape') {
                unmount?.()
                unmount = null
                renderer?.destroy()
                renderer = null
                return true
              }
              return renderer?.ref?.onKeyDown(props.event) ?? false
            },
            onExit() {
              unmount?.()
              unmount = null
              renderer?.destroy()
              renderer = null
            }
          }
        }
      })
    ]
  }
})
