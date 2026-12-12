import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

/* =========================================================
   SELECIONAR TEXTO COM O MOUSE ATÉ A MARGEM (rodada 1b da 1.1)
   O bug: arrastar do meio de uma linha para a esquerda até a margem (onde ficam o ＋ e o ⠿)
   selecionava a página INTEIRA, a página rolava até o topo e a seleção ficava piscando.
   A causa (do prosemirror-view 1.44 com a estrutura do BlockNote, já existia na 1.0.3):
   - durante o arraste, quem escolhe a seleção é o próprio ProseMirror (MouseDown.move →
     view.posAtCoords → seleção da âncora até ali, com scrollIntoView);
   - na margem, o posAtCoords não acha texto no ponto (lá só há o recuo do editor ou o ⠿, que
     fica fora do editor) e procura entre os filhos diretos do editor. No BlockNote o editor
     tem UM filho só, o grupo com todos os blocos; um ponto à esquerda dele vira a posição 0,
     o começo do documento (à direita, o fim);
   - a seleção vai então até o começo da página e o scrollIntoView rola até o topo. No próximo
     movimento o mesmo ponto da tela está sobre outra linha, a seleção muda para ela, e assim
     por diante: daí o pisca-pisca.
   A correção: só enquanto o botão do mouse está apertado num texto do editor (seleção de texto
   com o mouse), um ponto fora do texto na horizontal (margem esquerda/direita) é trazido para
   a borda do bloco daquela altura. Assim a seleção vai até o começo (ou o fim) da linha, como
   num editor de texto comum. O resto do posAtCoords (soltar blocos arrastados pelo ⠿, o cursor
   de soltar do BlockNote...) continua igual: lá o botão não foi apertado no editor.
   Nada muda no documento: só a posição que o ProseMirror calcula para o ponto do mouse.
   ========================================================= */

type Ponto = { left: number; top: number }

/** linha (retângulo do texto do bloco) mais perto da altura y; null se não houver blocos */
function linhaNaAltura(view: EditorView, y: number): DOMRect | null {
  let melhor: DOMRect | null = null
  let distMelhor = Infinity
  for (const bloco of view.dom.querySelectorAll<HTMLElement>('.bn-block-content')) {
    const alvo = bloco.querySelector<HTMLElement>('.bn-inline-content') ?? bloco
    const r = alvo.getBoundingClientRect()
    if (!r.width && !r.height) continue
    const dist = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    // empate (blocos encostados, filho dentro da faixa do pai): fica o último, o mais de dentro
    if (dist <= distMelhor) {
      melhor = r
      distMelhor = dist
    }
  }
  return melhor
}

/** o ponto, trazido para dentro do texto do bloco daquela altura se estiver na margem */
export function pontoNaMargem(view: EditorView, ponto: Ponto): Ponto {
  const caixa = view.dom.getBoundingClientRect()
  // acima ou abaixo do editor: o ProseMirror já trata (não muda a seleção)
  if (ponto.top < caixa.top || ponto.top > caixa.bottom) return ponto
  // dentro da faixa dos blocos (texto ou recuo de um bloco filho): o ProseMirror acha a linha
  const grupo = view.dom.firstElementChild?.getBoundingClientRect()
  if (grupo && ponto.left >= grupo.left && ponto.left <= grupo.right) return ponto
  const linha = linhaNaAltura(view, ponto.top)
  if (!linha) return ponto
  if (ponto.left >= linha.left && ponto.left <= linha.right) return ponto // dentro do texto: igual
  return {
    left: ponto.left < linha.left ? linha.left + 1 : linha.right - 1,
    top: Math.min(Math.max(ponto.top, linha.top + 1), linha.bottom - 1)
  }
}

export const selecaoNaMargem = createExtension(() => ({
  key: 'selecaoNaMargem',
  prosemirrorPlugins: [
    new Plugin({
      key: new PluginKey('selecaoNaMargem'),
      view: (view) => {
        // botão esquerdo apertado no editor (o ProseMirror vai selecionar texto com o mouse).
        // Apertar no ⠿ ou no ＋ não conta: eles ficam fora do editor.
        let apertado = false
        const apertar = (e: MouseEvent): void => {
          apertado = e.button === 0
        }
        const soltar = (): void => {
          apertado = false
        }
        // o ProseMirror escuta o mousedown no próprio editor: o nosso (captura) vem antes dele;
        // o mouseup ele escuta no documento: o nosso (na janela, sem captura) vem depois dele
        view.dom.addEventListener('mousedown', apertar, true)
        window.addEventListener('mouseup', soltar)
        window.addEventListener('dragstart', soltar, true)
        window.addEventListener('blur', soltar)
        const original = view.posAtCoords
        view.posAtCoords = function (coords) {
          return original.call(this, apertado ? pontoNaMargem(view, coords) : coords)
        }
        return {
          destroy: () => {
            view.dom.removeEventListener('mousedown', apertar, true)
            window.removeEventListener('mouseup', soltar)
            window.removeEventListener('dragstart', soltar, true)
            window.removeEventListener('blur', soltar)
            view.posAtCoords = original
          }
        }
      }
    })
  ]
}))
