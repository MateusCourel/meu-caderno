import type { BrowserWindow, Input } from 'electron'
import { ouvir } from './seguranca'

/* =========================================================
   ZOOM DA JANELA (1.1.1)
   - Ctrl + roda do mouse (a interface manda o passo: main.tsx, "zoom:roda"), Ctrl + = / Ctrl + +
     (a tecla ao lado do Backspace, com ou sem Shift, e a do teclado numérico), Ctrl + - (normal e
     do numérico) e Ctrl + 0 (normal e do numérico) para voltar a 100%
   - Por que antes não funcionava: o menu padrão do Electron (escondido pelo autoHideMenuBar)
     só tinha "Zoom In" em Ctrl+Shift+= (o acelerador "Plus"), não tinha o teclado numérico, o
     Ctrl+- dele ia em passos de 0,5 nível (91%, 83%...) e a roda do mouse com Ctrl o Electron
     não trata sozinho (só emite "zoom-changed")
   - As teclas são tratadas no before-input-event (antes da página e do menu, então valem com o
     foco em qualquer lugar: editor, título, barra lateral, painéis) e não chegam à página
   - Passos iguais aos do Chrome, de 50% a 200%. O valor fica na configuração do app (config.json /
     meu-caderno-config.json; nunca no cofre nem no backup) e volta igual ao abrir de novo
   ========================================================= */

export const PASSOS_ZOOM = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

/** valor lido da configuração: só um dos passos vale; qualquer outra coisa = 100% */
export function zoomValido(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 1
  return PASSOS_ZOOM.find((p) => Math.abs(p - v) < 0.001) ?? 1
}

/** próximo passo: 1 = aumentar, -1 = diminuir, 0 = voltar a 100% */
export function proximoZoom(atual: number, direcao: number): number {
  if (direcao === 0) return 1
  // o passo mais perto do atual (o atual sempre é um passo, mas sem confiar nisso)
  let i = 0
  for (let j = 1; j < PASSOS_ZOOM.length; j++)
    if (Math.abs(PASSOS_ZOOM[j] - atual) < Math.abs(PASSOS_ZOOM[i] - atual)) i = j
  const novo = i + (direcao > 0 ? 1 : -1)
  return PASSOS_ZOOM[Math.max(0, Math.min(PASSOS_ZOOM.length - 1, novo))]
}

/** a tecla é um atalho de zoom? 1 = aumentar, -1 = diminuir, 0 = 100%, null = não é.
 *  Só Ctrl (sem Alt: Ctrl+Alt é o AltGr do ABNT2; sem a tecla Windows). Ctrl+0 só com o "0" de
 *  verdade e sem Shift (no numérico sem o NumLock a tecla é Insert, e Ctrl+Insert é copiar) */
export function teclaDeZoom(input: Input): number | null {
  if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return null
  const { code, key } = input
  if (code === 'Equal' || code === 'NumpadAdd' || key === '+' || key === '=') return 1
  if (code === 'Minus' || code === 'NumpadSubtract' || key === '-') return -1
  if (!input.shift && key === '0' && (code === 'Digit0' || code === 'Numpad0')) return 0
  return null
}

/** o "mudar" da janela atual (a mensagem da roda é registrada uma vez só) */
let mudarNaJanela: ((direcao: number) => void) | null = null
let rodaOuvida = false

/** liga o zoom na janela. `inicial`: valor da configuração; `guardar`: grava o novo valor */
export function instalarZoom(
  win: BrowserWindow,
  inicial: number,
  guardar: (z: number) => void
): void {
  let atual = zoomValido(inicial)
  const wc = win.webContents

  const mudar = (direcao: number): void => {
    const novo = proximoZoom(atual, direcao)
    if (novo !== atual) {
      atual = novo
      guardar(novo)
    }
    wc.setZoomFactor(atual)
    // aviso "110%" na interface (também no limite, para mostrar que não passa de 50%/200%)
    if (!wc.isDestroyed()) wc.send('zoom:mudou', Math.round(atual * 100))
  }

  wc.on('before-input-event', (e, input) => {
    const d = teclaDeZoom(input)
    if (d === null) return
    e.preventDefault() // nem a página nem o menu padrão do Electron recebem a tecla
    mudar(d)
  })

  // o Chromium guarda o zoom por origem e pode voltar a 100% ao carregar: reaplica sempre
  wc.on('did-finish-load', () => wc.setZoomFactor(atual))

  mudarNaJanela = mudar
  win.on('closed', () => {
    if (mudarNaJanela === mudar) mudarNaJanela = null
  })
  // Ctrl + roda do mouse (a interface já impediu a rolagem e o zoom do Chromium)
  if (!rodaOuvida) {
    rodaOuvida = true
    ouvir('zoom:roda', (_e, direcao) => {
      if (direcao === 1 || direcao === -1) mudarNaJanela?.(direcao)
    })
  }
}
