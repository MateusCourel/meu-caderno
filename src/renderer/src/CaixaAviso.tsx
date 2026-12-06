import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

/* =========================================================
   AVISO (componente único de todos os avisos do app)
   - botão × "Fechar aviso" (alcançável pelo Tab)
   - Esc com o foco no aviso fecha SÓ o aviso (não chega ao menu, ao painel nem ao editor);
     o foco volta para onde estava antes de entrar no aviso
   - some sozinho depois de `tempo` ms (null = fica até fechar: erros que pedem atenção);
     o tempo para enquanto o mouse está em cima ou o foco do TECLADO está dentro (Tab);
     o foco que fica num botão clicado com o mouse não segura o aviso para sempre
   - o tempo pode ser de quem mostra o aviso (aviso do canto, moverBlocos.ts): aí o componente
     só avisa quando pausar e retomar (onPausar/onRetomar)
   O visual é o de quem usa (className): aviso do canto, mensagem do painel, erro, faixa vermelha.
   Um aviso NOVO deve vir com outra `key` (o tempo recomeça).
   ========================================================= */

interface Props {
  /** classe do visual (ex.: "aviso-mover", "mensagem", "erro", "faixa-erro-salvar") */
  className: string
  /** "status" (padrão) ou "alert" (erro importante: lido na hora pelo leitor de tela) */
  papel?: 'status' | 'alert'
  /** some sozinho depois disso (ms); null/omitido = fica até a pessoa fechar */
  tempo?: number | null
  onFechar: () => void
  /** tempo controlado por quem mostra: chamados quando o mouse/foco entra e sai */
  onPausar?: () => void
  onRetomar?: () => void
  /** "p" para avisos que eram um parágrafo (mesmas margens) */
  como?: 'div' | 'p'
  /** classe a mais no botão × (o aviso do canto usa a dele) */
  classeFechar?: string
  /** ref do elemento do aviso (ex.: para a saída animada) */
  refCaixa?: RefObject<HTMLDivElement | HTMLParagraphElement | null>
  children: ReactNode
}

export const TEMPO_AVISO_PAINEL = 8000

export function CaixaAviso({
  className,
  papel = 'status',
  tempo = null,
  onFechar,
  onPausar,
  onRetomar,
  como = 'div',
  classeFechar,
  refCaixa,
  children
}: Props): React.JSX.Element {
  const interno = useRef<HTMLDivElement | HTMLParagraphElement | null>(null)
  const ref = refCaixa ?? interno
  // sempre as funções mais novas (o tempo e os ouvintes não precisam recomeçar a cada render)
  const fns = useRef({ onFechar, onPausar, onRetomar, fechar: (): void => undefined })
  const estado = useRef({ mouse: false, foco: false, pausado: false })
  const voltarFoco = useRef<HTMLElement | null>(null)
  const relogio = useRef({ timer: 0, restante: tempo ?? 0, inicio: 0 })

  /** fecha; se o foco estava dentro do aviso, devolve para onde estava antes */
  const fechar = (): void => {
    const el = ref.current
    const tinhaFoco = !!el && el.contains(document.activeElement)
    const volta = voltarFoco.current
    fns.current.onFechar()
    if (tinhaFoco && volta?.isConnected) volta.focus({ preventScroll: true })
  }

  // (o tempo chama a mais nova: fecha e devolve o foco, como o ×)
  useLayoutEffect(() => {
    fns.current = { onFechar, onPausar, onRetomar, fechar }
  })

  // tempo próprio (quando não é controlado por fora)
  useEffect(() => {
    if (tempo == null) return
    const r = relogio.current
    r.restante = tempo
    if (!estado.current.pausado) {
      r.inicio = performance.now()
      r.timer = window.setTimeout(() => fns.current.fechar(), tempo)
    }
    return () => window.clearTimeout(r.timer)
  }, [tempo])

  const atualizarPausa = (): void => {
    const e = estado.current
    const pausar = e.mouse || e.foco
    if (pausar === e.pausado) return
    e.pausado = pausar
    const r = relogio.current
    if (pausar) {
      if (tempo != null) {
        window.clearTimeout(r.timer)
        r.restante = Math.max(0, r.restante - (performance.now() - r.inicio))
      }
      fns.current.onPausar?.()
    } else {
      if (tempo != null) {
        r.inicio = performance.now()
        r.timer = window.setTimeout(() => fns.current.fechar(), r.restante)
      }
      fns.current.onRetomar?.()
    }
  }

  // Esc no próprio elemento (antes de chegar a qualquer ouvinte da janela ou do documento)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const tecla = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      fechar()
    }
    el.addEventListener('keydown', tecla)
    return () => el.removeEventListener('keydown', tecla)
  })

  const Tag = como
  return (
    <Tag
      ref={ref as RefObject<HTMLDivElement & HTMLParagraphElement>}
      className={className + ' aviso-com-x'}
      role={papel}
      onMouseEnter={() => {
        estado.current.mouse = true
        atualizarPausa()
      }}
      onMouseLeave={() => {
        estado.current.mouse = false
        atualizarPausa()
      }}
      onFocus={(e) => {
        const de = e.relatedTarget
        if (!(de instanceof Node && e.currentTarget.contains(de)))
          voltarFoco.current = de instanceof HTMLElement ? de : null
        // só o foco do teclado segura o aviso (o clique com o mouse já pausa pelo mouse em cima)
        estado.current.foco = e.target.matches(':focus-visible')
        atualizarPausa()
      }}
      onBlur={(e) => {
        const para = e.relatedTarget
        if (para instanceof Node && e.currentTarget.contains(para)) return // continua dentro
        estado.current.foco = false
        atualizarPausa()
      }}
    >
      {children}
      <button
        type="button"
        className={'aviso-fechar' + (classeFechar ? ' ' + classeFechar : '')}
        aria-label="Fechar aviso"
        title="Fechar"
        onClick={fechar}
      >
        ×
      </button>
    </Tag>
  )
}
