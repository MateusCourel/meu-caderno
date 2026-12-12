import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorState } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { EditorView } from 'prosemirror-view'
import { normalizar } from './busca'

/* =========================================================
   PROCURAR NA PÁGINA (Ctrl+F) — destaques dentro do editor
   Os resultados são DECORAÇÕES do ProseMirror: só aparecem na tela, não entram no documento.
   Por isso não vão para o arquivo da página, não entram no Ctrl+Z e não marcam a página como
   alterada (as transações daqui não têm passos: o histórico e o onChange as ignoram).
   O webContents.findInPage do Electron não foi usado porque acha também o texto da barra
   lateral, dos menus e dos botões, e não sabe ignorar acentos.
   - ignora maiúsculas/minúsculas e acentos ("acao" acha "ação"), como a busca Ctrl+K
   - editar o texto com a busca aberta refaz os resultados (o atual fica no mesmo lugar)
   - o resultado atual tem a classe procura-atual (destaque mais forte) e a página rola até ele
   O título da página (fora do editor) é tratado pela barra (BarraProcurar.tsx).
   ========================================================= */

export interface Achado {
  from: number
  to: number
}

export interface EstadoProcura {
  consulta: string
  achados: Achado[]
  /** índice do resultado atual no editor; -1 = nenhum (ou o atual está no título) */
  atual: number
  /** o resultado atual está no título (fora do editor) */
  noTitulo: boolean
  /** muda quando a página deve rolar até o atual (navegar ou nova busca; editar não rola) */
  rolar: number
  decoracoes: DecorationSet
}

/** o que a barra manda para o plugin (sempre numa transação sem passos) */
export interface PedidoProcura {
  consulta?: string
  atual?: number
  noTitulo?: boolean
}

export const chaveProcura = new PluginKey<EstadoProcura>('procurarNaPagina')

const VAZIO: EstadoProcura = {
  consulta: '',
  achados: [],
  atual: -1,
  noTitulo: false,
  rolar: 0,
  decoracoes: DecorationSet.empty
}

/** onde o texto (já normalizado) aparece numa string: [início, fim) */
export function acharNoTexto(texto: string, consulta: string): [number, number][] {
  const q = normalizar(consulta)
  if (!q.trim()) return []
  const t = normalizar(texto)
  const r: [number, number][] = []
  for (let k = t.indexOf(q); k >= 0; k = t.indexOf(q, k + q.length)) r.push([k, k + q.length])
  return r
}

/** todos os resultados no documento, na ordem. Cada bloco de texto é olhado inteiro (um
 *  resultado não atravessa blocos); o que não é texto vira um caractere que nunca é achado */
function acharNoDoc(doc: NoPM, consulta: string): Achado[] {
  if (!normalizar(consulta).trim()) return []
  const achados: Achado[] = []
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return true
    let texto = ''
    const posicoes: number[] = []
    no.forEach((filho, desloc) => {
      if (filho.isText && filho.text) {
        for (let i = 0; i < filho.text.length; i++) posicoes.push(pos + 1 + desloc + i)
        texto += filho.text
      } else {
        posicoes.push(-1)
        texto += '￼'
      }
    })
    for (const [ini, fim] of acharNoTexto(texto, consulta)) {
      const from = posicoes[ini]
      const ultimo = posicoes[fim - 1]
      if (from !== undefined && ultimo !== undefined && from >= 0 && ultimo >= 0)
        achados.push({ from, to: ultimo + 1 })
    }
    return false
  })
  return achados
}

function decorar(doc: NoPM, achados: Achado[], atual: number): DecorationSet {
  if (!achados.length) return DecorationSet.empty
  return DecorationSet.create(
    doc,
    achados.map((a, i) =>
      Decoration.inline(a.from, a.to, {
        class: i === atual ? 'procura-achado procura-atual' : 'procura-achado'
      })
    )
  )
}

/* quem quer saber das mudanças (a barra) */
const ouvintes = new Set<() => void>()
export function assinarProcura(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => {
    ouvintes.delete(fn)
  }
}

export const estadoProcura = (state: EditorState | undefined): EstadoProcura =>
  (state && chaveProcura.getState(state)) || VAZIO

/** manda um pedido para o plugin (sem passos: não entra no histórico nem marca a página) */
export function pedirProcura(view: EditorView | undefined, pedido: PedidoProcura): void {
  if (!view || view.isDestroyed) return
  view.dispatch(view.state.tr.setMeta(chaveProcura, pedido).setMeta('addToHistory', false))
}

/** fecha a busca: tira os destaques (o editor pode já ter sido desmontado ao trocar de página) */
export function limparProcura(editor: { prosemirrorView?: EditorView }): void {
  try {
    pedirProcura(editor.prosemirrorView, { consulta: '' })
  } catch {
    /* editor já desmontado: os destaques foram junto */
  }
}

/** começa uma busca nova: os resultados do título vêm primeiro (o 1º do título é o atual, se
 *  houver); senão, o 1º do editor. Devolve o índice atual no título (null = o atual é do editor) */
export function iniciarProcura(
  view: EditorView | undefined,
  titulo: string,
  consulta: string
): number | null {
  const noTitulo = acharNoTexto(titulo, consulta).length > 0
  pedirProcura(view, { consulta, atual: noTitulo ? -1 : 0, noTitulo })
  return noTitulo ? 0 : null
}

function pluginProcura(): Plugin<EstadoProcura> {
  return new Plugin<EstadoProcura>({
    key: chaveProcura,
    state: {
      init: () => VAZIO,
      apply(tr, velho, _antes, depois) {
        const pedido = tr.getMeta(chaveProcura) as PedidoProcura | undefined
        if (!pedido && !(tr.docChanged && velho.consulta)) return velho
        const consulta = pedido?.consulta ?? velho.consulta
        const novaBusca = pedido?.consulta !== undefined
        const achados =
          novaBusca || tr.docChanged ? acharNoDoc(depois.doc, consulta) : velho.achados
        let atual: number
        let noTitulo = pedido?.noTitulo ?? (novaBusca ? false : velho.noTitulo)
        if (pedido?.atual !== undefined) atual = pedido.atual
        else if (novaBusca) atual = 0
        else if (noTitulo) atual = -1
        else if (velho.atual >= 0 && velho.achados[velho.atual]) {
          // editou o texto: o atual continua no mesmo lugar (ou no próximo resultado)
          const p = tr.mapping.map(velho.achados[velho.atual].from)
          atual = achados.findIndex((a) => a.to > p)
          if (atual < 0) atual = achados.length - 1
        } else atual = 0
        if (noTitulo) atual = -1
        if (atual >= achados.length) atual = achados.length - 1
        if (!achados.length) atual = -1
        if (!consulta) noTitulo = false
        const navegou = !!pedido && (novaBusca || pedido.atual !== undefined)
        return {
          consulta,
          achados,
          atual,
          noTitulo,
          rolar: navegou ? velho.rolar + 1 : velho.rolar,
          decoracoes: decorar(depois.doc, achados, atual)
        }
      }
    },
    props: {
      decorations: (state) => estadoProcura(state).decoracoes
    },
    view: () => ({
      update: (view, antes) => {
        const agora = estadoProcura(view.state)
        const velho = estadoProcura(antes)
        if (agora === velho) return
        if (agora.rolar !== velho.rolar && agora.atual >= 0) {
          // rola até o resultado atual (depois de desenhar a decoração)
          requestAnimationFrame(() =>
            view.dom
              .querySelector('.procura-atual')
              ?.scrollIntoView({ block: 'center', inline: 'nearest' })
          )
        }
        for (const fn of ouvintes) fn()
      }
    })
  })
}

export const procurarNaPagina = createExtension(() => ({
  key: 'procurarNaPagina',
  prosemirrorPlugins: [pluginProcura()]
}))
