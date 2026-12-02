import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

/* =========================================================
   SAÍDA ANIMADA (avisos do canto, barra dos blocos selecionados)
   A entrada é só CSS (animation ao aparecer). Para a saída, quando o elemento sai da tela
   (some sozinho, ×, trocado por outro aviso), uma CÓPIA dele fica no mesmo lugar, esmaece e
   desliza alguns px, e depois é removida. A cópia troca a classe principal por "…-fantasma":
   não recebe cliques, não é lida por leitores de tela e não é achada como o aviso de verdade.
   Com "reduzir movimento" (prefers-reduced-motion) não há cópia: some na hora.
   ========================================================= */

const DURACAO_SAIDA = 200

export const semAnimacao = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** ao desmontar, deixa uma cópia do elemento saindo com animação.
 *  `classe`: a classe principal do elemento (a cópia ganha `${classe}-fantasma` no lugar). */
export function useSaidaAnimada(ref: RefObject<HTMLElement | null>, classe: string): void {
  useLayoutEffect(() => {
    const el = ref.current
    const pai = el?.parentNode
    if (!el || !pai) return
    return () => {
      if (semAnimacao()) return
      // espera o React terminar: se o elemento continua na tela (ex.: o StrictMode desmonta e
      // monta de novo), não saiu de verdade. Roda antes de a tela ser redesenhada.
      queueMicrotask(() => {
        if (!el.isConnected && pai.isConnected) sair(el, pai, classe)
      })
    }
  }, [ref, classe])
}

/** a cópia que sai: mesma aparência e lugar, sem cliques, removida no fim da animação */
function sair(el: HTMLElement, pai: ParentNode, classe: string): void {
  const copia = el.cloneNode(true) as HTMLElement
  copia.classList.replace(classe, classe + '-fantasma')
  copia.classList.add('saindo')
  copia.removeAttribute('role')
  copia.setAttribute('aria-hidden', 'true')
  copia.inert = true
  pai.appendChild(copia)
  let feito = false
  const tirar = (): void => {
    if (feito) return
    feito = true
    copia.remove()
  }
  copia.addEventListener('animationend', tirar)
  window.setTimeout(tirar, DURACAO_SAIDA + 150) // garantia, se a animação não rodar
}
