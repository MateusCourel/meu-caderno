import { useState } from 'react'

/* =========================================================
   Grade de emojis + campo para colar qualquer emoji.
   Usada no ícone da página (Editor.tsx) e no emoji do bloco Destaque (BlocoDestaque.tsx).
   ========================================================= */

const EMOJIS = [
  '📄',
  '📝',
  '📚',
  '📖',
  '✏️',
  '💡',
  '⭐',
  '🔥',
  '✅',
  '📌',
  '📎',
  '🗂️',
  '📁',
  '🧠',
  '💻',
  '🖥️',
  '⚙️',
  '🔧',
  '🔌',
  '📡',
  '🤖',
  '🎯',
  '🎓',
  '🏫',
  '💼',
  '📊',
  '📈',
  '🗓️',
  '⏰',
  '🏠',
  '🚗',
  '🎵',
  '🎮',
  '🍔',
  '☕',
  '🌱',
  '🌎',
  '❤️',
  '😀',
  '🚀',
  '🔒',
  '🧪',
  '🛠️',
  '📷',
  '✈️',
  '💰',
  '🏃',
  '🎨'
]

/** a grade e o campo "Ou cole qualquer emoji"; chama onEscolher com o emoji escolhido */
export function GradeEmojis({
  onEscolher,
  autoFocus = false
}: {
  onEscolher: (emoji: string) => void
  autoFocus?: boolean
}): React.JSX.Element {
  const [proprio, setProprio] = useState('')
  return (
    <>
      <div className="grade-emojis" role="group" aria-label="Emojis">
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            title={e}
            aria-label={'Emoji ' + e}
            onClick={() => onEscolher(e)}
          >
            {e}
          </button>
        ))}
      </div>
      <input
        placeholder="Ou cole qualquer emoji (Win + .)"
        aria-label="Ou cole qualquer emoji (Win + .) e aperte Enter"
        value={proprio}
        autoFocus={autoFocus}
        onChange={(e) => setProprio(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && proprio.trim()) {
            onEscolher(proprio.trim())
            setProprio('')
          }
        }}
      />
    </>
  )
}
