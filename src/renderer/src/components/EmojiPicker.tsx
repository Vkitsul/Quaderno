import { useMemo, useState } from 'react'
import { Popover, type Anchor } from './Popover'
import { isMac } from '@/lib/platform'

/** Emoji chosen for notes: subjects, states, useful symbols. */
const GROUPS: [string, string][] = [
  ['Study', '📚 📖 📝 ✏️ 🖊️ 📒 📓 📔 📕 📗 📘 📙 🗂️ 📁 📂 📎 📌 📍 🗒️ 🗓️ 📅 ⏰ ⏳ 🎓 🏫 🏛️ 🧑‍🏫 🧑‍🎓'],
  ['Subjects', '🧮 📐 📏 ➗ ∑ 🔢 🧪 🔬 🧬 ⚗️ 🧫 🦠 🩺 💊 🫀 🧠 🦴 🌍 🌋 🗺️ 🔭 🪐 ⚛️ 💡 🔋 ⚡ 🧲 ⚙️ 🛠️ 💻 🖥️ ⌨️ 🖱️ 💾 🤖 📡 📊 📈 📉 💰 💶 🏦 ⚖️ 🏺 🎨 🎭 🎼 🎵 🗣️ 🌐 🇮🇹 🇬🇧 🇫🇷 🇩🇪 🇪🇸 🇯🇵'],
  ['Status', '✅ ☑️ ❌ ⚠️ ❗ ❓ 💬 🔥 ⭐ 🌟 🎯 🏆 🚀 🧩 🔑 🔒 🔖 🏷️ 💯 🆕 🔁 ⏸️ 🛑 🟢 🟡 🔴 🔵 🟣 🟠 ⚪ ⚫'],
  ['Other', '🙂 😎 🤓 🧐 😴 🤯 🥳 👋 👍 💪 🙏 ☕ 🍕 🍎 🌱 🌸 🌙 ☀️ 🌈 ❄️ 🐱 🐶 🦉 🦊 🐢 🏠 🚗 ✈️ 🎮 🎲 ⚽ 🏀 🎧 📷 🎁 💌']
]

/** First "visible" character: composite emoji (flags, families) stay whole. */
function firstGrapheme(s: string): string | null {
  const seg = new Intl.Segmenter('en', { granularity: 'grapheme' })
  for (const part of seg.segment(s)) return part.segment
  return null
}

interface Props {
  anchor: Anchor
  onPick(emoji: string | null): void
  onClose(): void
}

export function EmojiPicker({ anchor, onPick, onClose }: Props) {
  const [custom, setCustom] = useState('')
  const groups = useMemo(() => GROUPS.map(([name, list]) => [name, list.split(' ')] as const), [])
  return (
    <Popover anchor={anchor} onClose={onClose} className="emoji-picker">
      <div className="emoji-picker-top">
        <input
          value={custom}
          placeholder={isMac ? 'Paste an emoji (Ctrl ⌘ Space)' : 'Paste an emoji (Win + .)'}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && custom.trim()) {
              onPick(firstGrapheme(custom.trim()))
              onClose()
            }
          }}
        />
        <button
          onClick={() => {
            onPick(null)
            onClose()
          }}
        >
          Remove
        </button>
      </div>
      <div className="emoji-picker-body">
        {groups.map(([name, list]) => (
          <div key={name}>
            <div className="emoji-group">{name}</div>
            <div className="emoji-grid">
              {list.map((e) => (
                <button
                  key={e}
                  onClick={() => {
                    onPick(e)
                    onClose()
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Popover>
  )
}
