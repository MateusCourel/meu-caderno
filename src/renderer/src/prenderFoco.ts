import { useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useSegurarRoda } from './rodaNoPainel'

/* =========================================================
   FOCO PRESO NOS PAINÉIS (o jeito do Painel.tsx, num lugar só)
   Usado pelo Painel (Atalhos, suporte, licenças), Configurações, Assistente, busca Ctrl+K e
   "Mover para…". A caixa de confirmação (CaixaConfirmar.tsx) tem o dela, mais restrito (só os
   botões), e fica sempre por cima: com ela aberta, este aqui não responde.
   - ao abrir: o foco entra no painel ([data-foco-inicial] ou o primeiro focável); ao fechar,
     volta para onde estava (se ainda existir)
   - Tab e Shift+Tab dão a volta dentro do painel; o foco que escapa (clique fora de um campo)
     volta para ele
   - Esc fecha. Ouvido na janela, na captura; com dois painéis abertos (Atalhos por cima das
     Configurações), só o de cima responde (pilha)
   - a roda do mouse rola o painel e nunca a página de trás (rodaNoPainel.ts)
   ========================================================= */

export const FOCAVEIS =
  'button:not([disabled]), a[href], textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** painéis abertos, o último é o de cima */
const pilha: object[] = []

export interface OpcoesFoco {
  /** o painel já está na tela (as Configurações aparecem só depois de ler o cofre) */
  pronto?: boolean
  /** atalhos com Ctrl (menos Ctrl+C e Ctrl+A), F1 e F3 não agem no caderno atrás (Painel) */
  segurarAtalhos?: boolean
}

export function usePrenderFoco(
  caixa: RefObject<HTMLElement | null>,
  onFechar: () => void,
  { pronto = true, segurarAtalhos = false }: OpcoesFoco = {}
): void {
  const fechar = useRef(onFechar)
  // roda do mouse: rola o painel, nunca a página de trás (1.3, rodada 2)
  useSegurarRoda(caixa, { pronto })
  useEffect(() => {
    fechar.current = onFechar
  }, [onFechar])

  // foco inicial ([data-foco-inicial] ou o primeiro focável). Não use autoFocus dentro do
  // painel: ele pega o foco antes de o painel guardar de onde o foco veio (para devolver)
  const focarInicio = (): void => {
    const el = caixa.current
    if (!el || el.contains(document.activeElement)) return
    const primeiro =
      el.querySelector<HTMLElement>('[data-foco-inicial]') ??
      el.querySelector<HTMLElement>(FOCAVEIS)
    primeiro?.focus({ preventScroll: true })
  }
  const focarInicioRef = useRef(focarInicio)
  // painel que aparece depois de montado (as Configurações esperam ler o cofre)
  useEffect(() => {
    if (pronto) focarInicioRef.current()
  }, [pronto])

  // useLayoutEffect: o teclado já é do painel quando ele aparece na tela (um Esc logo depois de
  // abrir não pode chegar ao que está atrás)
  useLayoutEffect(() => {
    // de onde veio o foco: guardado na montagem (antes de o painel pegar o foco)
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null
    focarInicioRef.current() // painel já na tela: o foco entra agora
    const eu = {}
    pilha.push(eu)
    const doTopo = (): boolean =>
      pilha[pilha.length - 1] === eu && !document.querySelector('.fundo-confirmar')
    const tecla = (e: KeyboardEvent): void => {
      const dentro = caixa.current
      // caixa de confirmação ou outro painel por cima: eles é que respondem
      if (!dentro || e.isComposing || !doTopo()) return
      if (e.key === 'Escape') {
        // aviso com × em foco (CaixaAviso): o Esc fecha só o aviso
        if (e.target instanceof Element && e.target.closest('.aviso-com-x')) return
        e.preventDefault()
        e.stopImmediatePropagation()
        fechar.current()
      } else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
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
      } else if (!segurarAtalhos) {
        return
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
      if (!dentro || !doTopo()) return
      if (e.target instanceof Node && !dentro.contains(e.target))
        dentro.querySelector<HTMLElement>(FOCAVEIS)?.focus({ preventScroll: true })
    }
    // teclas na janela, na captura: chegam antes de tudo (inclusive de um Esc disparado direto
    // na janela, como os ouvintes antigos das Configurações e do Assistente aceitavam)
    window.addEventListener('keydown', tecla, true)
    document.addEventListener('focusin', foco, true)
    return () => {
      pilha.splice(pilha.indexOf(eu), 1)
      window.removeEventListener('keydown', tecla, true)
      document.removeEventListener('focusin', foco, true)
      // ao fechar, o foco volta para onde estava (se ainda existir). Depois de tirar os
      // ouvintes: senão o "foco que escapou" puxaria o foco de volta para o painel que some
      if (antes?.isConnected) antes.focus({ preventScroll: true })
    }
  }, [caixa, segurarAtalhos])
}

/** marca com data-foco-mouse o campo que ganhou o foco por um clique (até 400 ms depois do
 *  botão do mouse): o título da página só mostra o contorno de foco quando o foco veio pelo
 *  teclado (nos campos de texto o :focus-visible do Chromium vale até para o clique) */
export function instalarFocoPeloMouse(): void {
  let clique = 0
  document.addEventListener('pointerdown', () => (clique = performance.now()), true)
  document.addEventListener(
    'focusin',
    (e) => {
      const el = e.target
      if (!(el instanceof HTMLElement)) return
      if (performance.now() - clique < 400) el.dataset.focoMouse = ''
      else delete el.dataset.focoMouse
    },
    true
  )
}
