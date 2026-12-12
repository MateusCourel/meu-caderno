import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/* =========================================================
   PAINEL POR CIMA DO APP (Atalhos do teclado, prévia do "Copiar informações para suporte",
   Licenças de terceiros)
   - mesmo jeito de fechar dos outros painéis: Esc, ✕ e clique fora
   - foco preso dentro (Tab e Shift+Tab dão a volta) e devolvido ao fechar para onde estava
   - fica acima das Configurações (pode ser aberto por elas) e abaixo da caixa de confirmação
   - o Esc é ouvido no documento, na captura: fecha só este painel, não as Configurações atrás
   ========================================================= */

const FOCAVEIS =
  'button:not([disabled]), a[href], textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])'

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
  const fechar = useRef(onFechar)
  useEffect(() => {
    fechar.current = onFechar
  }, [onFechar])

  // foco: entra no painel e, ao fechar, volta para onde estava (se ainda existir)
  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const primeiro =
      caixa.current?.querySelector<HTMLElement>('[data-foco-inicial]') ??
      caixa.current?.querySelector<HTMLElement>(FOCAVEIS)
    primeiro?.focus({ preventScroll: true })
    return () => {
      if (antes?.isConnected) antes.focus({ preventScroll: true })
    }
  }, [])

  // useLayoutEffect: o teclado já é do painel quando ele aparece na tela (um Esc logo depois de
  // abrir não pode chegar às Configurações que estão atrás)
  useLayoutEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      const dentro = caixa.current
      // caixa de confirmação aberta por cima: ela é quem responde
      if (!dentro || e.isComposing || document.querySelector('.fundo-confirmar')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        fechar.current()
      } else if (e.key === 'Tab') {
        const lista = [...dentro.querySelectorAll<HTMLElement>(FOCAVEIS)].filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        )
        if (!lista.length) return
        e.preventDefault()
        e.stopImmediatePropagation()
        const i = lista.indexOf(document.activeElement as HTMLElement)
        const prox = e.shiftKey
          ? lista[(i <= 0 ? lista.length : i) - 1]
          : lista[(i + 1) % lista.length]
        prox.focus()
      } else if (!dentro.contains(e.target as Node)) {
        // atalhos não agem no que está atrás (o foco escapou: volta para o painel)
        e.stopImmediatePropagation()
      } else if ((e.ctrlKey || e.metaKey) && !['c', 'a'].includes(e.key.toLowerCase())) {
        // dentro do painel: Ctrl+C e Ctrl+A (copiar um trecho da lista) continuam; o resto
        // (Ctrl+K, Ctrl+N, Ctrl+F...) não age no caderno atrás
        e.preventDefault()
        e.stopImmediatePropagation()
      } else if (e.key === 'F1' || e.key === 'F3') e.stopImmediatePropagation()
    }
    // foco que escapou (clique fora de um campo): volta para o painel
    const foco = (e: FocusEvent): void => {
      const dentro = caixa.current
      if (!dentro || document.querySelector('.fundo-confirmar')) return
      if (e.target instanceof Node && !dentro.contains(e.target))
        dentro.querySelector<HTMLElement>(FOCAVEIS)?.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', tecla, true)
    document.addEventListener('focusin', foco, true)
    return () => {
      document.removeEventListener('keydown', tecla, true)
      document.removeEventListener('focusin', foco, true)
    }
  }, [])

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
            ✕
          </button>
        </div>
        <div className="painel-corpo">{children}</div>
        {rodape && <div className="painel-rodape">{rodape}</div>}
      </div>
    </div>
  )
}
