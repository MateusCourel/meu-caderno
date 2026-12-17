import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/* =========================================================
   ZOOM DA JANELA (1.1.1): Ctrl + roda do mouse e o aviso "110%"
   - A roda com Ctrl é tratada aqui, antes de tudo (captura, não passiva): impede a rolagem da
     lista ou da página embaixo do mouse e o zoom do próprio Chromium, e manda o passo para o
     processo principal (main/zoom.ts), que muda o zoom e guarda na configuração
   - Teclas (Ctrl + = / + / - / 0) são tratadas só no processo principal (before-input-event)
   - O aviso é um role="status" que não recebe foco nem cliques (pointer-events: none): não
     tira o cursor do editor nem do título. Some sozinho ~1,5 s depois da última mudança
   - Lugar: embaixo, ao centro da área da página, 24 px acima da borda (no alto ele cobria o nome
     da página e o ↶ ↷). O aviso "… — Desfazer" (canto de baixo) e a barra dos blocos selecionados
     também ficam embaixo: se um deles ocupa esse lugar, o aviso do zoom sobe para cima dele
   ========================================================= */

/** quanto da roda (somado) vale um passo: um "dente" do mouse é ~100; o touchpad manda vários
 *  pedaços pequenos, que somados viram um passo de cada vez */
const DELTA_POR_PASSO = 50
const TEMPO_AVISO = 1500
/** distância da borda de baixo e folga para o que já está embaixo */
const MARGEM = 24
const FOLGA = 10
const EMBAIXO = '.aviso-mover, .aviso-atualizacao, .barra-selecao'

/** onde o aviso cabe sem cobrir o que está embaixo. offsetTop: o lugar final dos outros, sem o
 *  deslize da animação de entrada */
function lugarDoAviso(largura: number): { left: number; bottom: number } {
  const area = document.querySelector('.principal')?.getBoundingClientRect()
  const left = area ? area.left + area.width / 2 : window.innerWidth / 2
  let bottom = MARGEM
  for (const el of document.querySelectorAll<HTMLElement>(EMBAIXO)) {
    const r = el.getBoundingClientRect()
    if (r.right + FOLGA > left - largura / 2 && r.left - FOLGA < left + largura / 2)
      bottom = Math.max(bottom, window.innerHeight - el.offsetTop + FOLGA)
  }
  return { left, bottom }
}

export default function AvisoZoom(): React.JSX.Element | null {
  const [valor, setValor] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let soma = 0
    let ultimo = 0
    const roda = (e: WheelEvent): void => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return
      e.preventDefault()
      e.stopPropagation()
      const agora = Date.now()
      if (agora - ultimo > 400) soma = 0 // parou de rolar: recomeça a contar
      ultimo = agora
      // deltaMode 1 = linhas, 2 = páginas (raro no Windows): conta como um dente inteiro
      const delta = e.deltaMode === 0 ? e.deltaY : Math.sign(e.deltaY) * 100
      if (delta === 0) return
      if (Math.sign(delta) !== Math.sign(soma)) soma = 0 // trocou de direção
      soma += delta
      if (Math.abs(soma) < DELTA_POR_PASSO) return
      soma = 0
      window.api.zoomRoda(delta < 0 ? 1 : -1) // roda para cima = aumentar
    }
    window.addEventListener('wheel', roda, { capture: true, passive: false })
    const parar = window.api.aoMudarZoom((p) => {
      setValor(p)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setValor(null), TEMPO_AVISO)
    })
    return () => {
      window.removeEventListener('wheel', roda, { capture: true })
      parar()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  // enquanto aparece, acompanha o tamanho da janela (muda logo depois do zoom) e os avisos e a
  // barra que entram ou saem de baixo
  const visivel = valor !== null
  useLayoutEffect(() => {
    if (!visivel) return
    let quadro = 0
    const seguir = (): void => {
      const c = caixa.current
      if (c) {
        const { left, bottom } = lugarDoAviso(c.offsetWidth)
        c.style.left = left + 'px'
        c.style.bottom = bottom + 'px'
      }
      quadro = requestAnimationFrame(seguir)
    }
    seguir()
    return () => cancelAnimationFrame(quadro)
  }, [visivel])

  return (
    <div ref={caixa} className="aviso-zoom-lugar" role="status" aria-live="polite">
      {valor !== null && (
        <div className="aviso-zoom">
          <span className="aviso-zoom-leitor">Zoom: </span>
          {valor}%
        </div>
      )}
    </div>
  )
}
