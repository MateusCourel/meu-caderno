import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey, TextSelection } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

/* =========================================================
   MENUS DE SUGESTÃO ("/" e o de emoji ":") VOLTAM DEPOIS DE TROCAR DE JANELA
   O BlockNote fecha o menu quando o editor perde o foco (Alt+Tab) e só abre de novo se o
   gatilho for digitado outra vez. Aqui: se o menu fechou SÓ por perder o foco, ao voltar (o
   editor ganha o foco) ou ao continuar digitando, o menu reabre já filtrado pelo que estava
   digitado, desde que o cursor continue no mesmo bloco, depois do gatilho, sem espaço no meio.
   - Esc (ou escolher um item, ou o menu fechar sem resultados) fecha de vez: não reabre.
   - O texto não muda: reabrir é só mexer na seleção (vai para logo depois do gatilho com o
     aviso de "abrir o menu" e volta para onde estava) — nada de inserir outro "/".
   ========================================================= */

/** chave do plugin do menu de sugestões do BlockNote (não é exportada; a meta usa o nome) */
const CHAVE_SUGESTAO = 'SuggestionMenuPlugin$'

/** o que o plugin do BlockNote guarda enquanto o menu está aberto (só o que usamos) */
interface EstadoSugestao {
  triggerCharacter: string
  deleteTriggerCharacter: boolean
  ignoreQueryLength?: boolean
  queryStartPos: () => number
}

/** menu que fechou por perder o foco e pode voltar */
interface Lembrado {
  gatilho: string
  /** posição do gatilho no documento (acompanha as mudanças) */
  pos: number
  apagaGatilho: boolean
  ignoraTamanho: boolean
}

function estadoSugestao(state: EditorState): EstadoSugestao | undefined {
  const p = state.plugins.find(
    (x) => (x.spec.key as { key?: string } | undefined)?.key === CHAVE_SUGESTAO
  )
  return p?.getState(state) as EstadoSugestao | undefined
}

/** o cursor ainda está no gatilho: mesmo bloco, depois dele, sem espaço no meio */
function podeReabrir(state: EditorState, l: Lembrado): boolean {
  const sel = state.selection
  const inicio = l.pos + l.gatilho.length
  if (!sel.empty || l.pos < 0 || inicio > sel.from || inicio > state.doc.content.size) return false
  if (state.doc.textBetween(l.pos, inicio) !== l.gatilho) return false
  if (!sel.$from.sameParent(state.doc.resolve(inicio))) return false
  if (sel.$from.parent.type.spec.code) return false
  return !/\s/.test(state.doc.textBetween(inicio, sel.from))
}

function reabrir(view: EditorView, l: Lembrado): void {
  if (view.isDestroyed || !view.hasFocus() || estadoSugestao(view.state)) return
  if (!podeReabrir(view.state, l)) return
  const fim = view.state.selection.from
  const inicio = l.pos + l.gatilho.length
  // 1) cursor logo depois do gatilho + "abrir o menu" (o BlockNote conta a busca a partir dali)
  view.dispatch(
    view.state.tr
      .setSelection(TextSelection.create(view.state.doc, inicio))
      .setMeta(CHAVE_SUGESTAO, {
        triggerCharacter: l.gatilho,
        deleteTriggerCharacter: l.apagaGatilho,
        ignoreQueryLength: l.ignoraTamanho
      })
  )
  // 2) cursor de volta: a busca passa a ser o que já estava digitado ("/ima" → "ima")
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, fim)))
}

function pluginReabrirMenu(): Plugin {
  let lembrado: Lembrado | null = null
  let tentar = false

  const olhar = (trs: readonly Transaction[], velho: EditorState, novo: EditorState): void => {
    if (lembrado)
      for (const tr of trs) if (tr.docChanged) lembrado.pos = tr.mapping.map(lembrado.pos)
    const antes = estadoSugestao(velho)
    const agora = estadoSugestao(novo)
    if (agora) {
      lembrado = null // aberto de novo (ou outro menu): nada a lembrar
      return
    }
    if (antes) {
      // fechou agora: só lembra se foi por perder o foco (Esc, escolher item ou "sem resultados"
      // mandam a meta null = fechar de vez)
      const deVez = trs.some((tr) => tr.getMeta(CHAVE_SUGESTAO) === null)
      const perdeuFoco = trs.some((tr) => tr.getMeta('blur'))
      lembrado =
        perdeuFoco && !deVez
          ? {
              gatilho: antes.triggerCharacter,
              pos: antes.queryStartPos() - antes.triggerCharacter.length,
              apagaGatilho: antes.deleteTriggerCharacter,
              ignoraTamanho: !!antes.ignoreQueryLength
            }
          : null
      return
    }
    // fechado e lembrado: tenta reabrir ao voltar o foco ou ao continuar digitando
    if (lembrado && trs.some((tr) => tr.getMeta('focus') || tr.docChanged)) tentar = true
  }

  return new Plugin({
    key: new PluginKey('reabrirMenuSugestao'),
    appendTransaction: (trs, velho, novo) => {
      olhar(trs, velho, novo)
      return null
    },
    view: () => ({
      update: (view: EditorView) => {
        if (!tentar || !lembrado) return
        tentar = false
        const l = lembrado
        // fora do update (não pode despachar transação dentro dele)
        window.setTimeout(() => {
          if (lembrado === l) reabrir(view, l)
        }, 0)
      }
    })
  })
}

/** extensão do editor: "/" e ":" reabrem depois de trocar de janela */
export const reabrirMenuSugestao = createExtension(() => ({
  key: 'reabrirMenuSugestao',
  prosemirrorPlugins: [pluginReabrirMenu()]
}))
