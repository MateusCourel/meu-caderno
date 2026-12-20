/* =========================================================
   MEDIR DESEMPENHO (1.2, rodada 2)
   Pedido pela pessoa (Ctrl+K ou Configurações › Sobre e suporte), mede por ~20 s enquanto ela
   usa o app normalmente:
   - tecla → tela: da tecla (instante do evento) até o quadro seguinte ter sido desenhado
     (requestAnimationFrame + setTimeout: depois do estilo, layout e pintura daquele quadro)
   - seta → cursor: o mesmo, para as setas, Home/End e PageUp/PageDown
   - troca de página: do clique/Enter que abriu a página até a página nova desenhada
   - rolagem: quadros perdidos enquanto a roda do mouse (ou o touchpad) rola
   Só números: nenhum texto de página, título ou tecla digitada é guardado (só se era letra ou
   seta). Nada é gravado no cofre nem enviado: o resumo é montado no processo principal
   (main/desempenho.ts) e só vai para a área de transferência quando a pessoa clica em Copiar.
   Fora de uma medição, os ganchos (marcarTroca/trocaPronta) não fazem nada.
   ========================================================= */

export interface ResultadoTela {
  segundos: number
  tecla: number[]
  seta: number[]
  troca: number[]
  /** blocos da página aberta no fim da medição */
  blocos: number
  /** quadros da rolagem: total, perdidos e o pior intervalo (ms) */
  rolagem: { quadros: number; perdidos: number; pior: number }
  /** intervalo normal entre quadros (ms), medido no começo */
  quadroNormal: number
}

const SETAS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown'
])
const MAX_AMOSTRAS = 5000

let atual: {
  inicio: number
  tecla: number[]
  seta: number[]
  troca: number[]
  rolagem: { quadros: number; perdidos: number; pior: number }
  quadroNormal: number
  inicioTroca: number | null
  parar: () => void
} | null = null

/** o tempo do evento até o quadro seguinte já desenhado */
const depoisDoQuadro = (fn: () => void): void => {
  requestAnimationFrame(() => setTimeout(fn, 0))
}

/** gancho do App: a pessoa pediu outra página (clique, Enter, Ctrl+K...). Só mede numa medição */
export function marcarTroca(): void {
  if (!atual) return
  const ev = window.event
  atual.inicioTroca = ev && ev.timeStamp > 0 ? ev.timeStamp : performance.now()
}

/** gancho do Editor: a página nova acabou de montar (o tempo vai até ela ser desenhada) */
export function trocaPronta(): void {
  const m = atual
  if (!m || m.inicioTroca === null) return
  const t0 = m.inicioTroca
  m.inicioTroca = null
  depoisDoQuadro(() => {
    if (atual === m && m.troca.length < MAX_AMOSTRAS) m.troca.push(performance.now() - t0)
  })
}

/** o intervalo normal entre quadros (60 Hz = 16,7 ms; 144 Hz = 6,9 ms...) */
function medirQuadroNormal(): Promise<number> {
  return new Promise((ok) => {
    const t: number[] = []
    const f = (x: number): void => {
      t.push(x)
      if (t.length < 31) requestAnimationFrame(f)
      else {
        const d = t
          .slice(1)
          .map((v, i) => v - t[i])
          .sort((a, b) => a - b)
        ok(d[Math.floor(d.length / 2)] || 16.7)
      }
    }
    requestAnimationFrame(f)
  })
}

export function medindo(): boolean {
  return atual !== null
}

/** começa a medir; `aoTerminar` recebe os números ao fim de `segundos` (ou de pararMedicao) */
export async function comecarMedicao(
  segundos: number,
  aoTerminar: (r: ResultadoTela) => void
): Promise<void> {
  pararMedicao()
  const quadroNormal = await medirQuadroNormal()
  const m: NonNullable<typeof atual> = {
    inicio: performance.now(),
    tecla: [],
    seta: [],
    troca: [],
    rolagem: { quadros: 0, perdidos: 0, pior: 0 },
    quadroNormal,
    inicioTroca: null,
    parar: () => {}
  }

  // teclas: só o TIPO (letra/apagar/Enter ou seta), nunca qual tecla foi
  const tecla = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const lista = SETAS.has(e.key)
      ? m.seta
      : e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter'
        ? m.tecla
        : null
    if (!lista) return
    const t0 = e.timeStamp
    depoisDoQuadro(() => {
      if (atual === m && lista.length < MAX_AMOSTRAS) lista.push(performance.now() - t0)
    })
  }

  // rolagem: conta os quadros enquanto a roda gira (e até 200 ms depois)
  let ultimaRoda = 0
  let quadroAnterior = 0
  let seguindo = false
  const quadro = (t: number): void => {
    if (atual !== m) return
    if (quadroAnterior) {
      const dt = t - quadroAnterior
      m.rolagem.quadros++
      m.rolagem.perdidos += Math.max(0, Math.round(dt / quadroNormal) - 1)
      m.rolagem.pior = Math.max(m.rolagem.pior, dt)
    }
    quadroAnterior = t
    if (performance.now() - ultimaRoda < 200) requestAnimationFrame(quadro)
    else {
      seguindo = false
      quadroAnterior = 0
    }
  }
  const roda = (): void => {
    ultimaRoda = performance.now()
    if (!seguindo) {
      seguindo = true
      requestAnimationFrame(quadro)
    }
  }

  window.addEventListener('keydown', tecla, { capture: true, passive: true })
  window.addEventListener('wheel', roda, { capture: true, passive: true })
  const timer = setTimeout(() => terminar(), segundos * 1000)
  const terminar = (): void => {
    if (atual !== m) return
    m.parar()
    aoTerminar({
      segundos: (performance.now() - m.inicio) / 1000,
      tecla: m.tecla,
      seta: m.seta,
      troca: m.troca,
      blocos: document.querySelectorAll('.bn-editor .bn-block-outer').length,
      rolagem: { ...m.rolagem, pior: Math.round(m.rolagem.pior * 10) / 10 },
      quadroNormal: Math.round(quadroNormal * 100) / 100
    })
  }
  m.parar = () => {
    clearTimeout(timer)
    window.removeEventListener('keydown', tecla, { capture: true })
    window.removeEventListener('wheel', roda, { capture: true })
    if (atual === m) atual = null
  }
  // terminar antes da hora (botão "Parar agora") também entrega o que já foi medido
  pararAntes = terminar
  atual = m
}

let pararAntes: (() => void) | null = null

/** "Parar agora": termina já, com o que foi medido até aqui */
export function terminarAgora(): void {
  pararAntes?.()
  pararAntes = null
}

/** cancela sem resultado (fechar o app, trocar de cofre...) */
export function pararMedicao(): void {
  atual?.parar()
  pararAntes = null
}
