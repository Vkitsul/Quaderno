import { useState } from 'react'
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { Check, Copy } from 'lucide-react'

export const CODE_LANGUAGES: [string, string][] = [
  ['', 'Testo semplice'],
  ['python', 'Python'],
  ['c', 'C'],
  ['cpp', 'C++'],
  ['java', 'Java'],
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['matlab', 'MATLAB'],
  ['r', 'R'],
  ['sql', 'SQL'],
  ['bash', 'Bash'],
  ['latex', 'LaTeX'],
  ['json', 'JSON'],
  ['xml', 'HTML / XML'],
  ['css', 'CSS'],
  ['go', 'Go'],
  ['rust', 'Rust'],
  ['csharp', 'C#'],
  ['kotlin', 'Kotlin'],
  ['php', 'PHP'],
  ['haskell', 'Haskell'],
  ['scala', 'Scala'],
  ['julia', 'Julia'],
  ['prolog', 'Prolog'],
  ['x86asm', 'Assembly x86'],
  ['markdown', 'Markdown'],
  ['yaml', 'YAML']
]

export function CodeBlockView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const [copied, setCopied] = useState(false)
  const language = (node.attrs.language as string | null) ?? ''

  return (
    <NodeViewWrapper className="code-block">
      <div className="code-block-bar" contentEditable={false}>
        <select
          value={language}
          disabled={!editor.isEditable}
          onChange={(e) => updateAttributes({ language: e.target.value || null })}
        >
          {CODE_LANGUAGES.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          title="Copia il codice"
          onClick={() => {
            void navigator.clipboard.writeText(node.textContent)
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? 'Copiato' : 'Copia'}
        </button>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" className={language ? `language-${language}` : undefined} />
      </pre>
    </NodeViewWrapper>
  )
}
