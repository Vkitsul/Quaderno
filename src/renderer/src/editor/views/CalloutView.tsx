import { useState } from 'react'
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'

const CALLOUT_COLORS = ['gray', 'blue', 'green', 'yellow', 'red', 'purple'] as const

const EMOJIS = ['💡', '📌', '⚠️', '❗', '✅', '❓', '📝', '📖', '🧠', '🔥', 'ℹ️', '⭐', '🎯', '🧪', '📐', '💬']

const COLOR_NAMES: Record<string, string> = {
  gray: 'Grigio',
  blue: 'Blu',
  green: 'Verde',
  yellow: 'Giallo',
  red: 'Rosso',
  purple: 'Viola'
}

export function CalloutView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const [open, setOpen] = useState(false)
  const { emoji, color } = node.attrs as { emoji: string; color: string }

  return (
    <NodeViewWrapper className={`callout callout-${color}`}>
      <div className="callout-emoji" contentEditable={false}>
        <button
          onClick={() => editor.isEditable && setOpen(!open)}
          title="Cambia icona e colore"
          type="button"
        >
          {emoji}
        </button>
        {open && (
          <div className="callout-picker" onMouseLeave={() => setOpen(false)}>
            <div className="callout-picker-emojis">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    updateAttributes({ emoji: e })
                    setOpen(false)
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
            <div className="callout-picker-colors">
              {CALLOUT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`swatch callout-${c} ${c === color ? 'on' : ''}`}
                  title={COLOR_NAMES[c]}
                  onClick={() => updateAttributes({ color: c })}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  )
}
