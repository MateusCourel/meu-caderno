import { useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { usePrenderFoco } from './prenderFoco'

/* =========================================================
   PAINEL POR CIMA DO APP (Atalhos do teclado, prévia do "Copiar informações para suporte",
   Licenças de terceiros)
   - mesmo jeito de fechar dos outros painéis: Esc, ✕ e clique fora
   - foco preso dentro (Tab e Shift+Tab dão a volta) e devolvido ao fechar para onde estava
   - fica acima das Configurações (pode ser aberto por elas) e abaixo da caixa de confirmação
   - o Esc é ouvido no documento, na captura: fecha só este painel, não as Configurações atrás
   ========================================================= */

export default function Painel({
  titulo,
  className = '',
  onFechar,
  rodape,
  children
}: {
  titulo: string
  className?: string
  onFechar: () => void
  /** botões do pé do painel (ex.: Copiar / Cancelar) */
  rodape?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  const id = useId()
  const caixa = useRef<HTMLDivElement>(null)
  // foco preso, Esc e atalhos segurados: prenderFoco.ts (o mesmo das Configurações, Assistente...)
  usePrenderFoco(caixa, onFechar, { segurarAtalhos: true })

  return (
    <div
      className="fundo-painel"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          onFechar()
        }
      }}
    >
      <div
        ref={caixa}
        className={'painel ' + className}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id + '-titulo'}
      >
        <div className="painel-topo">
          <h2 id={id + '-titulo'}>{titulo}</h2>
          <button
            type="button"
            className="fechar"
            aria-label="Fechar"
            title="Fechar (Esc)"
            onClick={onFechar}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="painel-corpo">{children}</div>
        {rodape && <div className="painel-rodape">{rodape}</div>}
      </div>
    </div>
  )
}
