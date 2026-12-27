import { useEffect } from 'react'
import type { RefObject } from 'react'

/* =========================================================
   RODA DO MOUSE NOS PAINÉIS (1.3, rodada 2): rola o painel, nunca a página de trás
   Usado por todos os painéis por cima do app (prenderFoco.ts: Painel, Configurações,
   Assistente, busca Ctrl+K, "Mover para…"; CaixaConfirmar.tsx) e pelos painéis flutuantes
   (SeletorCapa.tsx).

   O que acontecia: o Chromium manda a roda para a área rolável mais próxima que AINDA PODE
   rolar naquela direção. Se nada dentro do painel pode (lista cortada com overflow: hidden,
   lista curta, ou já no fim/no começo), a rolagem "vaza" e quem rola é a página atrás (a
   `.principal`), mesmo com o painel e o fundo escurecido por cima.

   Como resolve: um ouvinte da roda NÃO passivo, só no elemento do painel (o fundo escurecido,
   que cobre a janela, ou a caixa flutuante): ele não segura a roda quando alguma área rolável
   entre o mouse e o painel pode rolar naquela direção (a rolagem continua sendo a do
   Chromium, suave e no mesmo passo); quando nenhuma pode, segura (preventDefault) e nada rola.
   - Ctrl+roda (zoom, AvisoZoom.tsx) passa direto: o zoom continua igual com o painel aberto
   - ouvinte só no painel, e não na janela inteira: a roda no editor continua passiva (rápida)
   - no CSS, as áreas roláveis dos painéis têm `overscroll-behavior: contain` (mais uma trava)
   ========================================================= */

/** a área rola na direção da roda? (só overflow auto/scroll, com conteúdo maior e sem estar no fim) */
function rolaNaDirecao(el: Element, dx: number, dy: number): boolean {
  const s = getComputedStyle(el)
  if (dy !== 0) {
    if (!/(auto|scroll|overlay)/.test(s.overflowY) || el.scrollHeight <= el.clientHeight + 1)
      return false
    return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0.5
  }
  if (!/(auto|scroll|overlay)/.test(s.overflowX) || el.scrollWidth <= el.clientWidth + 1)
    return false
  return dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0.5
}

/** alguma área rolável do alvo até o `limite` (incluído) pode rolar com essa roda? */
export function algoRola(alvo: EventTarget | null, limite: Element, e: WheelEvent): boolean {
  // Shift+roda: rolagem para os lados (o Chromium troca o eixo quando não vem deltaX)
  const lados = Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.shiftKey && e.deltaX === 0)
  const dx = lados ? e.deltaX || e.deltaY : 0
  const dy = lados ? 0 : e.deltaY
  if (dx === 0 && dy === 0) return true
  for (let el = alvo instanceof Element ? alvo : null; el; el = el.parentElement) {
    if (rolaNaDirecao(el, dx, dy)) return true
    if (el === limite) break
  }
  return false
}

/** segura a roda no elemento (fundo do painel ou caixa flutuante); devolve quem desfaz */
export function segurarRoda(el: HTMLElement): () => void {
  const roda = (e: WheelEvent): void => {
    if (e.ctrlKey || e.defaultPrevented) return // Ctrl+roda é o zoom (AvisoZoom.tsx)
    // campo de número ou controle deslizante em foco: a roda é dele
    const alvo = e.target
    if (
      alvo instanceof HTMLInputElement &&
      alvo === document.activeElement &&
      /^(number|range)$/.test(alvo.type)
    )
      return
    if (!algoRola(alvo, el, e)) e.preventDefault()
  }
  el.addEventListener('wheel', roda, { passive: false })
  return () => el.removeEventListener('wheel', roda)
}

/** o fundo do painel: o primeiro ancestral com position: fixed (o fundo escurecido, que cobre a
 *  janela); um painel sem fundo fixo usa a própria caixa */
export function fundoDoPainel(caixa: HTMLElement): HTMLElement {
  for (let el: HTMLElement | null = caixa; el && el !== document.body; el = el.parentElement)
    if (getComputedStyle(el).position === 'fixed') return el
  return caixa
}

/** hook: segura a roda no fundo do painel (ou na própria caixa) enquanto ele está montado */
export function useSegurarRoda(
  caixa: RefObject<HTMLElement | null>,
  { pronto = true, soNaCaixa = false }: { pronto?: boolean; soNaCaixa?: boolean } = {}
): void {
  useEffect(() => {
    const el = caixa.current
    if (!pronto || !el) return
    return segurarRoda(soNaCaixa ? el : fundoDoPainel(el))
  }, [caixa, pronto, soNaCaixa])
}
