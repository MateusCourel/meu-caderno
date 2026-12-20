import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/* =========================================================
   ZOOM DA JANELA (1.1.1): Ctrl + roda do mouse e o aviso "110%"
   - A roda com Ctrl é tratada aqui, antes de tudo (captura, não passiva): impede a rolagem da
     lista ou da página embaixo do mouse e o zoom do próprio Chromium, e manda o passo para o
     processo principal (main/zoom.ts), que muda o zoom e guarda na configuração
   - Desempenho (1.2, rodada 2): o ouvinte NÃO passivo só fica ligado enquanto o Ctrl está
     apertado. Ligado o tempo todo (1.1.1), ele fazia toda rolagem esperar o JavaScript da tela
     antes de rolar (medido: 8 ms em média e até ~50 ms com a tela ocupada; sem ele, 1,5 ms).
     Sem Ctrl fica só um ouvinte passivo, que não segura a rolagem: se uma roda com Ctrl chegar
     antes de o app saber do Ctrl (Ctrl apertado fora da janela), ele dá o passo do zoom do
     mesmo jeito e liga o outro para as próximas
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
    /** soma a roda e, a cada passo, manda o zoom para o processo principal */
    const passo = (e: WheelEvent): void => {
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
    const comCtrl = (e: WheelEvent | KeyboardEvent | MouseEvent): boolean =>
      e.ctrlKey && !e.altKey && !e.metaKey
    // com o Ctrl apertado: não passivo, segura a rolagem e o zoom do Chromium
    const roda = (e: WheelEvent): void => {
      if (!comCtrl(e)) {
        desligar() // soltou o Ctrl sem o app ver (fora da janela): volta a não segurar a rolagem
        return
      }
      e.preventDefault()
      e.stopPropagation()
      passo(e)
    }
    let ligado = false
    const ligar = (): void => {
      if (ligado) return
      ligado = true
      window.addEventListener('wheel', roda, { capture: true, passive: false })
    }
    const desligar = (): void => {
      if (!ligado) return
      ligado = false
      window.removeEventListener('wheel', roda, { capture: true })
    }
    // o Ctrl: teclas (com a repetição do Windows) e o mouse, que também dizem se ele está apertado
    const seguirCtrl = (e: KeyboardEvent | MouseEvent): void => {
      if (comCtrl(e)) ligar()
      else desligar()
    }
    // A 1ª roda com Ctrl antes de o app saber do Ctrl (apertado fora da janela, mouse parado)
    // chega só ao ouvinte passivo, que não consegue segurar a rolagem: as áreas roláveis embaixo
    // do mouse voltam para onde estavam se rolarem logo depois (meio segundo). Quando esse
    // ouvinte roda, o Chromium já pode ter rolado (o evento "scroll" vem depois): a posição de
    // antes é a última que um "scroll" anotou (passivo, um por quadro; não segura nada)
    const ultimaPosicao = new WeakMap<Element, [number, number]>()
    const anotarPosicao = (ev: Event): void => {
      if (ev.target instanceof Element)
        ultimaPosicao.set(ev.target, [ev.target.scrollTop, ev.target.scrollLeft])
    }
    let pararDeSegurar: (() => void) | null = null
    const segurarRolagem = (alvo: EventTarget | null): void => {
      pararDeSegurar?.()
      const guardados = new Map<Element, [number, number]>()
      for (let el = alvo instanceof Element ? alvo : null; el; el = el.parentElement)
        if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
          guardados.set(el, ultimaPosicao.get(el) ?? [el.scrollTop, el.scrollLeft])
      if (!guardados.size) return
      const aoRolar = (ev: Event): void => {
        const pos = ev.target instanceof Element ? guardados.get(ev.target) : undefined
        if (!pos || !(ev.target instanceof Element)) return
        ev.target.scrollTop = pos[0]
        ev.target.scrollLeft = pos[1]
      }
      window.addEventListener('scroll', aoRolar, { capture: true, passive: true })
      const t = setTimeout(() => pararDeSegurar?.(), 500)
      pararDeSegurar = (): void => {
        clearTimeout(t)
        window.removeEventListener('scroll', aoRolar, { capture: true })
        pararDeSegurar = null
      }
    }
    // sem Ctrl: passivo (não segura a rolagem)
    const rodaPassiva = (e: WheelEvent): void => {
      if (!comCtrl(e)) {
        pararDeSegurar?.() // rolou sem Ctrl: essa rolagem vale
        return
      }
      if (ligado) return
      segurarRolagem(e.target)
      ligar()
      passo(e)
    }
    window.addEventListener('wheel', rodaPassiva, { capture: true, passive: true })
    window.addEventListener('scroll', anotarPosicao, { capture: true, passive: true })
    window.addEventListener('keydown', seguirCtrl, { capture: true, passive: true })
    window.addEventListener('keyup', seguirCtrl, { capture: true, passive: true })
    window.addEventListener('mousemove', seguirCtrl, { capture: true, passive: true })
    window.addEventListener('mousedown', seguirCtrl, { capture: true, passive: true })
    window.addEventListener('blur', desligar)
    const parar = window.api.aoMudarZoom((p) => {
      setValor(p)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setValor(null), TEMPO_AVISO)
    })
    return () => {
      desligar()
      pararDeSegurar?.()
      window.removeEventListener('wheel', rodaPassiva, { capture: true })
      window.removeEventListener('scroll', anotarPosicao, { capture: true })
      window.removeEventListener('keydown', seguirCtrl, { capture: true })
      window.removeEventListener('keyup', seguirCtrl, { capture: true })
      window.removeEventListener('mousemove', seguirCtrl, { capture: true })
      window.removeEventListener('mousedown', seguirCtrl, { capture: true })
      window.removeEventListener('blur', desligar)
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
