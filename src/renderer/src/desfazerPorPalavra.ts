import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { Slice } from 'prosemirror-model'
import { closeHistory } from '@tiptap/pm/history'

/* =========================================================
   DESFAZER POR PALAVRA (Ctrl+Z, ↶), como no Word / Google Docs
   O histórico do editor (prosemirror-history, dentro do BlockNote) junta num passo só tudo o
   que é digitado sem pausa de 500 ms. Aqui cada passo vira uma PALAVRA:
   - digitando: o passo fecha no fim da palavra (espaço, Tab, pontuação . , ; : ! ? ) ] } " ').
     A palavra leva junto o espaço/pontuação que vem depois dela ("Olá mundo" = "Olá " + "mundo").
     Pausar no meio da palavra NÃO quebra o passo (não é mais por tempo).
   - apagando (Backspace ou Del): também por palavra, nos mesmos pontos do texto.
   - fecha também: ao mudar de direção (digitar depois de apagar e vice-versa), ao mover o
     cursor, ao colar/recortar/soltar, ao apagar um trecho marcado, ao digitar por cima de um
     trecho marcado e a cada 20 caracteres numa "palavra" muito longa.
   - Enter, Tab (recuo), formatação, mudar o tipo do bloco e as ações dos ⠿ continuam sendo um
     passo cada (não são texto digitado: fecham o passo da palavra antes delas).
   - Acentos com tecla morta (´ ~ ^ no ABNT2) e IME: a composição inteira ("´" → "é") fica no
     mesmo passo da letra; nunca fecha no meio de uma composição.
   Como: cada transação de texto é olhada ANTES de aplicar (filterTransaction). Para fechar o
   passo, ela recebe o closeHistory; para continuar a palavra, ganha o mesmo horário do começo
   da palavra (setTime), e o histórico não a separa por tempo.
   Transações anexadas (appendTransaction de outras extensões) ficam sempre no passo da
   transação que as gerou, como antes.
   ========================================================= */

/** caracteres que terminam uma palavra */
const FRONTEIRA = /[\s.,;:!?)\]}"'“”‘’…]/
const ehFronteira = (c: string | undefined): boolean => !!c && FRONTEIRA.test(c)

/** no máximo isso de caracteres num passo (palavra muito longa sem espaço) */
const MAXIMO = 20

type Tipo = 'digitar' | 'apagarTras' | 'apagarFrente'

/** a palavra (passo do histórico) que está sendo digitada ou apagada */
interface Grupo {
  tipo: Tipo
  /** último caractere digitado ou apagado (na ordem em que aconteceu) */
  ultimo: string
  /** caracteres no passo */
  conta: number
  /** onde o cursor ficou depois da última transação do passo */
  cursor: number
  /** horário da primeira transação do passo (as seguintes ganham o mesmo) */
  tempo: number
  /** composição (tecla morta / IME) em andamento, se houver */
  composicao: unknown
}

/** o que uma transação fez no texto */
type Mudanca =
  | { tipo: Tipo; primeiro: string; ultimo: string; tamanho: number }
  | { tipo: 'apagarTrecho' }
  | { tipo: 'outro' }

/** passo de substituição simples (ReplaceStep). Sem instanceof: pode haver mais de uma cópia
 *  do prosemirror-transform no projeto. */
interface PassoSubstituir {
  from: number
  to: number
  slice: Slice
}
function comoSubstituir(passo: unknown): PassoSubstituir | null {
  const p = passo as Partial<PassoSubstituir> & { gapFrom?: number }
  if (typeof p.from !== 'number' || typeof p.to !== 'number' || !p.slice) return null
  if (p.gapFrom !== undefined) return null // ReplaceAroundStep (mexe na estrutura)
  return p as PassoSubstituir
}

/** classifica a transação: texto digitado, apagado para trás/para frente, trecho apagado, outro */
function mudancaDe(tr: Transaction, state: EditorState): Mudanca {
  const outro = { tipo: 'outro' } as const
  if (tr.steps.length !== 1) return outro
  const passo = comoSubstituir(tr.steps[0])
  if (!passo) return outro
  const { from, to, slice } = passo
  const $de = state.doc.resolve(from)
  if (!$de.parent.isTextblock || !$de.sameParent(state.doc.resolve(to))) return outro
  if (slice.openStart || slice.openEnd) return outro
  let soTexto = true
  slice.content.forEach((n) => {
    if (!n.isText) soTexto = false
  })
  if (!soTexto) return outro
  const inserido = slice.content.textBetween(0, slice.content.size)
  const sel = state.selection
  if (inserido) {
    return {
      tipo: 'digitar',
      primeiro: inserido[0],
      ultimo: inserido.at(-1)!,
      tamanho: inserido.length
    }
  }
  if (to <= from) return outro
  if (!sel.empty) return { tipo: 'apagarTrecho' }
  const apagado = state.doc.textBetween(from, to, '', '￼')
  if (!apagado) return outro
  // Backspace: apaga o que está antes do cursor (os caracteres "saem" de trás para frente)
  if (to === sel.from)
    return {
      tipo: 'apagarTras',
      primeiro: apagado.at(-1)!,
      ultimo: apagado[0],
      tamanho: apagado.length
    }
  // Del: apaga o que está depois do cursor
  if (from === sel.from)
    return {
      tipo: 'apagarFrente',
      primeiro: apagado[0],
      ultimo: apagado.at(-1)!,
      tamanho: apagado.length
    }
  return outro
}

/** a transação começa uma palavra nova (fecha o passo anterior)? */
function comecaPalavra(g: Grupo, tipo: Tipo, primeiro: string): boolean {
  if (g.tipo !== tipo) return true // mudou de direção
  if (tipo === 'apagarTras') return !ehFronteira(g.ultimo) && ehFronteira(primeiro)
  return ehFronteira(g.ultimo) && !ehFronteira(primeiro) // digitar ou Del: na ordem do texto
}

function pluginDesfazerPorPalavra(chaveHistorico: () => PluginKey | undefined): Plugin {
  let grupo: Grupo | null = null
  /** a próxima mudança de texto começa um passo novo (moveu o cursor, colou...) */
  let fecharProxima = false

  return new Plugin({
    key: new PluginKey('desfazerPorPalavra'),
    filterTransaction: (tr, state) => {
      const anexada = tr.getMeta('appendedTransaction') as Transaction | undefined
      if (anexada) return true // fica no passo da transação que a gerou
      const chave = chaveHistorico()
      // fora do histórico ou o próprio Ctrl+Z / Ctrl+Y: recomeça do zero
      if (tr.getMeta('addToHistory') === false || (chave && tr.getMeta(chave))) {
        grupo = null
        return true
      }
      const composicao = tr.getMeta('composition') as unknown

      if (!tr.docChanged) {
        // o cursor mudou de lugar (setas, clique...): a próxima palavra é um passo novo.
        // Durante uma composição (tecla morta, IME) o cursor anda junto: não conta.
        if (tr.selectionSet && !tr.selection.eq(state.selection) && composicao == null)
          fecharProxima = true
        return true
      }

      // continua a mesma composição ("´" virando "é"): sempre no mesmo passo
      if (grupo && composicao != null && composicao === grupo.composicao) {
        const m = mudancaDe(tr, state)
        if (m.tipo === 'digitar') grupo.ultimo = m.ultimo
        grupo.cursor = tr.selection.from
        tr.setTime(grupo.tempo)
        return true
      }

      const m = mudancaDe(tr, state)
      const colar =
        !!tr.getMeta('paste') || ['paste', 'drop', 'cut'].includes(tr.getMeta('uiEvent') as string)
      if (colar || m.tipo === 'outro' || m.tipo === 'apagarTrecho') {
        // colar, apagar um trecho marcado, Enter, formatação, ações dos ⠿...: um passo só,
        // separado da palavra que estava sendo digitada
        if (grupo || colar || m.tipo === 'apagarTrecho') closeHistory(tr)
        if (colar || m.tipo === 'apagarTrecho') fecharProxima = true
        grupo = null
        return true
      }

      const sel = state.selection
      const fechar =
        fecharProxima ||
        !grupo ||
        !sel.empty || // digitou por cima de um trecho marcado
        sel.from !== grupo.cursor || // o cursor não está onde a palavra parou
        comecaPalavra(grupo, m.tipo, m.primeiro) ||
        grupo.conta + m.tamanho > MAXIMO
      fecharProxima = false
      if (fechar || !grupo) {
        closeHistory(tr)
        grupo = {
          tipo: m.tipo,
          ultimo: m.ultimo,
          conta: m.tamanho,
          cursor: tr.selection.from,
          tempo: tr.time,
          composicao
        }
      } else {
        tr.setTime(grupo.tempo) // mesma palavra: o histórico não separa por tempo
        grupo.ultimo = m.ultimo
        grupo.conta += m.tamanho
        grupo.cursor = tr.selection.from
        grupo.composicao = composicao
      }
      return true
    }
  })
}

/** extensão do editor: Ctrl+Z por palavra */
export const desfazerPorPalavra = createExtension(({ editor }) => ({
  key: 'desfazerPorPalavra',
  prosemirrorPlugins: [
    pluginDesfazerPorPalavra(
      () =>
        (editor.getExtension('history') as unknown as { prosemirrorPlugins?: Plugin[] } | undefined)
          ?.prosemirrorPlugins?.[0]?.spec.key
    )
  ]
}))
