import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey, TextSelection } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { filtrarItensMenu, itensDoMenuBarra } from './menuBarra'

/* =========================================================
   MENUS DE SUGESTÃO ("/" e o de emoji ":"): QUANDO FECHAM E QUANDO VOLTAM
   O BlockNote fecha o menu ao perder o foco (Alt+Tab) e no Esc, e depois só abre de novo se
   o gatilho for digitado outra vez. Aqui o menu volta, filtrado pelo texto inteiro depois do
   gatilho ("/imag" + "em" → busca "imagem"), desde que o cursor continue no mesmo bloco, no
   fim do gatilho, sem espaço no meio:
   - fechou por perder o foco: volta ao voltar para a janela ou ao continuar digitando;
   - fechou com o PRIMEIRO Esc: volta só se continuar digitando (voltar para a janela não);
   - fecha de vez (não volta mais nesse gatilho): um SEGUNDO Esc (que só fecha: o cursor fica
     no texto para continuar escrevendo), um espaço, o cursor sair do gatilho, escolher um
     item, ou o menu fechar sozinho por não ter resultados.
   Se o texto não bate com nenhum item, o menu continua fechado (não pisca a cada letra).
   O texto nunca muda: reabrir é só mexer na seleção (vai para logo depois do gatilho com a
   meta "abrir o menu" e volta para onde estava) — nada de inserir outro "/".
   ========================================================= */

/** chave do plugin do menu de sugestões do BlockNote (não é exportada; a meta usa o nome) */
const CHAVE_SUGESTAO = 'SuggestionMenuPlugin$'
/** Esc apertado há menos que isso quando o menu fechou = fechou pelo Esc */
const JANELA_ESC = 500

/** o que o plugin do BlockNote guarda enquanto o menu está aberto (só o que usamos) */
interface EstadoSugestao {
  triggerCharacter: string
  deleteTriggerCharacter: boolean
  ignoreQueryLength?: boolean
  queryStartPos: () => number
}

/** menu fechado que ainda pode voltar */
interface Lembrado {
  gatilho: string
  /** posição do gatilho no documento (acompanha as mudanças) */
  pos: number
  apagaGatilho: boolean
  ignoraTamanho: boolean
  /** 'foco': fechou ao perder o foco (volta ao voltar); 'esc': primeiro Esc (só digitando) */
  modo: 'foco' | 'esc'
}

function estadoSugestao(state: EditorState): EstadoSugestao | undefined {
  const p = state.plugins.find(
    (x) => (x.spec.key as { key?: string } | undefined)?.key === CHAVE_SUGESTAO
  )
  return p?.getState(state) as EstadoSugestao | undefined
}

/** o gatilho ainda vale: está no texto, o cursor está no mesmo bloco depois dele e não há
 *  espaço no meio (senão o menu fecha de vez) */
function aindaNoGatilho(state: EditorState, l: Lembrado): boolean {
  const sel = state.selection
  const inicio = l.pos + l.gatilho.length
  if (!sel.empty || l.pos < 0 || inicio > sel.from || inicio > state.doc.content.size) return false
  if (state.doc.textBetween(l.pos, inicio) !== l.gatilho) return false
  if (!sel.$from.sameParent(state.doc.resolve(inicio))) return false
  if (sel.$from.parent.type.spec.code) return false
  return !/\s/.test(state.doc.textBetween(inicio, sel.from))
}

/** … e o cursor está no fim do texto do gatilho (logo depois vem espaço ou o fim do bloco) */
function noFimDoGatilho(state: EditorState, l: Lembrado): boolean {
  if (!aindaNoGatilho(state, l)) return false
  const { $from, from } = state.selection
  const depois = state.doc.textBetween(from, Math.min($from.end(), from + 1))
  return !depois || /\s/.test(depois)
}

const busca = (state: EditorState, l: Lembrado): string =>
  state.doc.textBetween(l.pos + l.gatilho.length, state.selection.from)

/* ---------- o texto bate com algum item? (para não abrir um menu vazio) ---------- */
type Emoji = { label: string; tags: string[] }
let emojis: Promise<Emoji[]> | null = null
function carregarEmojis(locale: string): Promise<Emoji[]> {
  emojis ??= import('@blocknote/core/emoji-data')
    .then((m) => m.loadFrimousseData(locale))
    .then((d) => (d as { emojis: Emoji[] }).emojis)
    .catch(() => {
      emojis = null
      return []
    })
  return emojis
}
/** o mesmo filtro do menu de emoji do BlockNote (nome ou etiqueta contém o texto) */
async function temEmoji(texto: string, locale: string): Promise<boolean> {
  const q = texto.toLowerCase().trim()
  if (!q) return true
  const lista = await carregarEmojis(locale)
  return lista.some(
    (e) => e.label.toLowerCase().includes(q) || e.tags.some((t) => t.toLowerCase().includes(q))
  )
}

function reabrir(view: EditorView, l: Lembrado): void {
  if (view.isDestroyed || !view.hasFocus() || estadoSugestao(view.state)) return
  if (!noFimDoGatilho(view.state, l)) return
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

function pluginReabrirMenu(
  temItens: (gatilho: string, texto: string) => boolean | Promise<boolean>
): Plugin {
  let lembrado: Lembrado | null = null
  let tentar = false
  let ultimoEsc = -Infinity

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
      // fechou agora. Meta null = fechado pelo BlockNote: Esc, item escolhido ou sem resultados
      const fechadoPeloMenu = trs.some((tr) => tr.getMeta(CHAVE_SUGESTAO) === null)
      const perdeuFoco = trs.some((tr) => tr.getMeta('blur'))
      const foiEsc = fechadoPeloMenu && performance.now() - ultimoEsc < JANELA_ESC
      const modo = perdeuFoco && !fechadoPeloMenu ? 'foco' : foiEsc ? 'esc' : null
      lembrado = modo && {
        gatilho: antes.triggerCharacter,
        pos: antes.queryStartPos() - antes.triggerCharacter.length,
        apagaGatilho: antes.deleteTriggerCharacter,
        ignoraTamanho: !!antes.ignoreQueryLength,
        modo
      }
      return
    }
    if (!lembrado) return
    // espaço, cursor fora do gatilho, gatilho apagado: fecha de vez
    if (!aindaNoGatilho(novo, lembrado)) {
      lembrado = null
      return
    }
    // continuar digitando reabre (nos dois modos); voltar o foco só depois de perder o foco
    if (trs.some((tr) => tr.docChanged)) tentar = true
    if (lembrado.modo === 'foco' && trs.some((tr) => tr.getMeta('focus'))) tentar = true
  }

  return new Plugin({
    key: new PluginKey('reabrirMenuSugestao'),
    appendTransaction: (trs, velho, novo) => {
      olhar(trs, velho, novo)
      return null
    },
    view: (view) => {
      // Esc: com o menu aberto é o primeiro (fecha, mas digitar traz de volta); com o menu
      // fechado e ainda lembrado, é o segundo: fecha de vez. Fase de captura no documento:
      // roda antes do teclado do menu (que fecha o menu nesse mesmo Esc)
      const aoTeclar = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape' || !view.hasFocus()) return
        if (estadoSugestao(view.state)) {
          ultimoEsc = performance.now()
          return
        }
        if (lembrado?.modo !== 'esc' || !aindaNoGatilho(view.state, lembrado)) return
        // segundo Esc no mesmo gatilho: fecha de vez e é "gasto" aqui. Sem isso o BlockNote
        // tiraria o foco do editor (Esc sem menu aberto) e não daria para continuar escrevendo
        // o texto ("/imagem" literal). Um terceiro Esc volta a ser o Esc normal
        lembrado = null
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      document.addEventListener('keydown', aoTeclar, true)
      return {
        update: (v: EditorView) => {
          if (!tentar || !lembrado) return
          tentar = false
          const l = lembrado
          // fora do update (não pode despachar transação dentro dele)
          window.setTimeout(() => {
            if (lembrado !== l || !noFimDoGatilho(v.state, l)) return
            void Promise.resolve(temItens(l.gatilho, busca(v.state, l))).then((tem) => {
              // sem nenhum item para esse texto: fica fechado (não pisca a cada letra)
              if (tem && lembrado === l) reabrir(v, l)
            })
          }, 0)
        },
        destroy: () => document.removeEventListener('keydown', aoTeclar, true)
      }
    }
  })
}

/** extensão do editor: "/" e ":" voltam depois de trocar de janela e depois do primeiro Esc */
export const reabrirMenuSugestao = createExtension(({ editor }) => ({
  key: 'reabrirMenuSugestao',
  prosemirrorPlugins: [
    pluginReabrirMenu((gatilho, texto) => {
      if (gatilho === '/')
        return (
          filtrarItensMenu(
            itensDoMenuBarra(editor as unknown as Parameters<typeof itensDoMenuBarra>[0]),
            texto
          ).length > 0
        )
      if (gatilho === ':') return temEmoji(texto, editor.dictionary.locale ?? 'en')
      return true
    })
  ]
}))
