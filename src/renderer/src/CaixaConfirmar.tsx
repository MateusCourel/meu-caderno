import { useEffect, useId, useRef } from 'react'
import { useSegurarRoda } from './rodaNoPainel'

/* =========================================================
   CAIXA DE CONFIRMAÇÃO DO APP (no lugar do confirm()/alert() do navegador)
   Este arquivo tem só o componente; as funções que abrem a caixa ficam em Confirmar.tsx:
     const ok = await confirmar({ titulo, texto, confirmar: 'Escolher pasta' })
     await avisar({ titulo, texto }) // só um botão (no lugar do alert)
   - fundo escurecido; clicar fora ou Esc cancela
   - foco inicial: no botão de cancelar quando perigo=true, no principal nos outros casos
   - Tab fica preso na caixa; Enter aciona o botão em foco (o principal, se o foco não estiver
     num botão); ao fechar, o foco volta para onde estava
   Os diálogos nativos do processo principal (tela travada, salvar antes de fechar...) continuam
   nativos: eles precisam funcionar mesmo com a tela morta.
   ========================================================= */

export interface OpcoesConfirmar {
  titulo: string
  /** parágrafo(s) de explicação; "\n\n" separa parágrafos */
  texto?: string
  /** itens de uma lista mostrada depois do texto */
  itens?: string[]
  /** parágrafo depois da lista */
  rodape?: string
  /** nome do botão principal (padrão "Continuar") */
  confirmar?: string
  /** nome do botão secundário (padrão "Cancelar"); null = sem botão secundário (aviso) */
  cancelar?: string | null
  /** ação que apaga ou substitui algo: botão principal vermelho e foco inicial no Cancelar */
  perigo?: boolean
}

const paragrafos = (t?: string): string[] =>
  (t ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

export default function CaixaConfirmar({
  opcoes,
  responder
}: {
  opcoes: OpcoesConfirmar
  responder: (ok: boolean) => void
}): React.JSX.Element {
  const id = useId()
  const caixa = useRef<HTMLDivElement>(null)
  // roda do mouse: rola a caixa (texto comprido), nunca o que está atrás (rodaNoPainel.ts)
  useSegurarRoda(caixa)
  const botaoSim = useRef<HTMLButtonElement>(null)
  const botaoNao = useRef<HTMLButtonElement>(null)
  const temCancelar = opcoes.cancelar !== null

  useEffect(() => {
    ;(opcoes.perigo && temCancelar ? botaoNao : botaoSim).current?.focus()
  }, [opcoes.perigo, temCancelar])

  // ouvido no documento, na captura: chega antes dos atalhos do editor e das Configurações
  // (o Esc aqui não pode fechar o painel que está atrás)
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.isComposing) return
      const dentro = caixa.current
      if (!dentro) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        responder(false)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        e.stopImmediatePropagation()
        const alvo = document.activeElement
        if (alvo === botaoNao.current) responder(false)
        else responder(true)
      } else if (e.key === 'Tab') {
        e.stopImmediatePropagation()
        const botoes = [...dentro.querySelectorAll<HTMLButtonElement>('button')]
        if (!botoes.length) return
        const i = botoes.indexOf(document.activeElement as HTMLButtonElement)
        e.preventDefault()
        const prox = e.shiftKey
          ? botoes[(i <= 0 ? botoes.length : i) - 1]
          : botoes[(i + 1) % botoes.length]
        prox.focus()
      } else {
        // setas, letras e atalhos (Ctrl+Z, Ctrl+S...) não agem no caderno que está atrás
        // (o Espaço continua acionando o botão em foco)
        e.stopImmediatePropagation()
        if (e.ctrlKey || e.metaKey) e.preventDefault()
      }
    }
    // foco que escapou (clique numa área sem botão): volta para a caixa
    const foco = (e: FocusEvent): void => {
      const dentro = caixa.current
      if (dentro && e.target instanceof Node && !dentro.contains(e.target))
        (opcoes.perigo && temCancelar ? botaoNao : botaoSim).current?.focus()
    }
    document.addEventListener('keydown', tecla, true)
    document.addEventListener('focusin', foco, true)
    return () => {
      document.removeEventListener('keydown', tecla, true)
      document.removeEventListener('focusin', foco, true)
    }
  }, [responder, opcoes.perigo, temCancelar])

  return (
    <div
      className="fundo-confirmar"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          responder(false)
        }
      }}
    >
      <div
        ref={caixa}
        className={'confirmar' + (opcoes.perigo ? ' confirmar-perigo' : '')}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={id + '-titulo'}
        aria-describedby={id + '-texto'}
        // clique no texto (fora dos botões) não tira o foco do botão
        onMouseDown={(e) => {
          if (!(e.target instanceof Element && e.target.closest('button'))) e.preventDefault()
        }}
      >
        <h2 id={id + '-titulo'} className="confirmar-titulo">
          {opcoes.titulo}
        </h2>
        <div id={id + '-texto'} className="confirmar-texto">
          {paragrafos(opcoes.texto).map((p, i) => (
            <p key={'t' + i}>{p}</p>
          ))}
          {opcoes.itens && opcoes.itens.length > 0 && (
            <ul>
              {opcoes.itens.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          {paragrafos(opcoes.rodape).map((p, i) => (
            <p key={'r' + i}>{p}</p>
          ))}
        </div>
        <div className="confirmar-botoes">
          {temCancelar && (
            <button
              ref={botaoNao}
              type="button"
              className="botao confirmar-nao"
              onClick={() => responder(false)}
            >
              {opcoes.cancelar ?? 'Cancelar'}
            </button>
          )}
          <button
            ref={botaoSim}
            type="button"
            className={'botao confirmar-sim ' + (opcoes.perigo ? 'perigoso' : 'primario')}
            onClick={() => responder(true)}
          >
            {opcoes.confirmar ?? 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  )
}
