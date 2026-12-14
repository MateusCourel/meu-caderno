import { useEffect, useRef, useState } from 'react'

/* =========================================================
   ZOOM DA JANELA (1.1.1): Ctrl + roda do mouse e o aviso "110%"
   - A roda com Ctrl é tratada aqui, antes de tudo (captura, não passiva): impede a rolagem da
     lista ou da página embaixo do mouse e o zoom do próprio Chromium, e manda o passo para o
     processo principal (main/zoom.ts), que muda o zoom e guarda na configuração
   - Teclas (Ctrl + = / + / - / 0) são tratadas só no processo principal (before-input-event)
   - O aviso é um role="status" que não recebe foco nem cliques (pointer-events: none): não
     tira o cursor do editor nem do título. Some sozinho ~1,5 s depois da última mudança
   ========================================================= */

/** quanto da roda (somado) vale um passo: um "dente" do mouse é ~100; o touchpad manda vários
 *  pedaços pequenos, que somados viram um passo de cada vez */
const DELTA_POR_PASSO = 50
const TEMPO_AVISO = 1500

export default function AvisoZoom(): React.JSX.Element | null {
  const [valor, setValor] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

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

  return (
    <div className="aviso-zoom-lugar" role="status" aria-live="polite">
      {valor !== null && (
        <div className="aviso-zoom">
          <span className="aviso-zoom-leitor">Zoom: </span>
          {valor}%
        </div>
      )}
    </div>
  )
}
