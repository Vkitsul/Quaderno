import { useMemo, useState } from 'react'
import { Popover, type Anchor } from './Popover'
import { isMac } from '@/lib/platform'

/** Emoji scelte per gli appunti: materie, stati, simboli utili. */
const GROUPS: [string, string][] = [
  ['Studio', '📚 📖 📝 ✏️ 🖊️ 📒 📓 📔 📕 📗 📘 📙 🗂️ 📁 📂 📎 📌 📍 🗒️ 🗓️ 📅 ⏰ ⏳ 🎓 🏫 🏛️ 🧑‍🏫 🧑‍🎓'],
  ['Materie', '🧮 📐 📏 ➗ ∑ 🔢 🧪 🔬 🧬 ⚗️ 🧫 🦠 🩺 💊 🫀 🧠 🦴 🌍 🌋 🗺️ 🔭 🪐 ⚛️ 💡 🔋 ⚡ 🧲 ⚙️ 🛠️ 💻 🖥️ ⌨️ 🖱️ 💾 🤖 📡 📊 📈 📉 💰 💶 🏦 ⚖️ 🏺 🎨 🎭 🎼 🎵 🗣️ 🌐 🇮🇹 🇬🇧 🇫🇷 🇩🇪 🇪🇸 🇯🇵'],
  ['Stato', '✅ ☑️ ❌ ⚠️ ❗ ❓ 💬 🔥 ⭐ 🌟 🎯 🏆 🚀 🧩 🔑 🔒 🔖 🏷️ 💯 🆕 🔁 ⏸️ 🛑 🟢 🟡 🔴 🔵 🟣 🟠 ⚪ ⚫'],
  ['Altro', '🙂 😎 🤓 🧐 😴 🤯 🥳 👋 👍 💪 🙏 ☕ 🍕 🍎 🌱 🌸 🌙 ☀️ 🌈 ❄️ 🐱 🐶 🦉 🦊 🐢 🏠 🚗 ✈️ 🎮 🎲 ⚽ 🏀 🎧 📷 🎁 💌']
]

/** Primo carattere "visibile": le emoji composte (bandiere, famiglie) restano intere. */
function firstGrapheme(s: string): string | null {
  const seg = new Intl.Segmenter('it', { granularity: 'grapheme' })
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
          placeholder={isMac ? "Incolla un'emoji (Ctrl ⌘ Spazio)" : "Incolla un'emoji (Win + .)"}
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
          Rimuovi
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
