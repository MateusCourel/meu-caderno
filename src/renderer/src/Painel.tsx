import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { usePrenderFoco } from './prenderFoco'

/* =========================================================
   PAINEL POR CIMA DO APP (Atalhos do teclado, prévia do "Copiar informações para suporte",
   Licenças de terceiros)
   - mesmo jeito de fechar dos outros painéis: Esc, ✕ e clique fora
   - foco preso dentro (Tab e Shift+Tab dão a volta) e devolvido ao fechar para onde estava
   - fica acima das Configurações (pode ser aberto por elas) e abaixo da caixa de confirmação
   - o Esc é ouvido no documento, na captura: fecha só este painel, não as Configurações atrás
   - conteúdo maior que a janela: o corpo rola (barra de rolagem; topo e rodapé sempre à vista),
     a roda do mouse rola o corpo e nunca a página de trás (rodaNoPainel.ts, pelo prenderFoco) e,
     só enquanto ele é comprido, o corpo entra no Tab: com o foco nele, Page Down/Up, setas,
     Home e End rolam a lista (1.3, rodada 2)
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
  const corpo = useRef<HTMLDivElement>(null)
  const comprido = useCorpoComprido(corpo)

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
        <div
          ref={corpo}
          className="painel-corpo"
          {...(comprido
            ? { tabIndex: 0, role: 'region', 'aria-label': titulo + ' (role para ver tudo)' }
            : {})}
        >
          {children}
        </div>
        {rodape && <div className="painel-rodape">{rodape}</div>}
      </div>
    </div>
  )
}

/** o corpo é maior que a área visível dele (tem o que rolar)? Acompanha o tamanho da janela, o
 *  zoom e o conteúdo que muda (ex.: o resultado do "Medir desempenho") */
function useCorpoComprido(corpo: React.RefObject<HTMLDivElement | null>): boolean {
  const [comprido, setComprido] = useState(false)
  useEffect(() => {
    const el = corpo.current
    if (!el) return
    const medir = (): void => setComprido(el.scrollHeight > el.clientHeight + 1)
    const tamanho = new ResizeObserver(medir)
    const observar = (): void => {
      tamanho.disconnect()
      tamanho.observe(el)
      for (const filho of el.children) tamanho.observe(filho)
      medir()
    }
    const mudancas = new MutationObserver(observar)
    mudancas.observe(el, { childList: true, subtree: true, characterData: true })
    observar()
    return () => {
      tamanho.disconnect()
      mudancas.disconnect()
    }
  }, [corpo])
  return comprido
}
