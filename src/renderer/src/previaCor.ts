import { createExtension } from '@blocknote/core'
import type { BlockNoteEditor } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { Mark } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { EditorView } from 'prosemirror-view'
import { folgaAntes, folgaDepois, vizinhas } from './pontasDoFundo'

/* =========================================================
   PRÉVIA DA COR (1.2, rodada 1b)
   No seletor de cor, passar o mouse (ou as setas) numa cor mostra na hora como o texto ou os
   blocos ficariam. Só o clique aplica. A prévia NUNCA muda o documento: não vai para o arquivo,
   o Ctrl+Z, o "página alterada", a gravação nem o backup.
   - Texto selecionado: decorações do ProseMirror (como os resultados do Ctrl+F), em transações
     sem passos (o histórico e o onChange as ignoram). A decoração imita o <span> do estilo
     (data-style-type/data-value), então o estilo.css pinta igual, com a regra da letra legível
     do fundo forte.
   - Blocos (menu do ⠿ e barra dos selecionados): o BlockNote pinta pelo atributo
     data-background-color / data-text-color do conteúdo do bloco. A prévia troca esse atributo
     direto na tela, com o vigia do ProseMirror desligado durante a troca (senão ele leria a
     troca como uma edição), e devolve o valor de antes ao sair. Qualquer mudança de verdade no
     documento devolve antes os valores.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
export type TipoPrevia = 'textColor' | 'backgroundColor'
export interface Previa {
  tipo: TipoPrevia
  cor: string
  /** ids dos blocos; sem isso, o texto selecionado */
  blocos?: string[]
}

const chave = new PluginKey<DecorationSet>('previaCor')

/* ---------- blocos: atributos trocados na tela ---------- */

/** atributos trocados pela prévia dos blocos: elemento, atributo e o valor de antes */
const trocados: { el: Element; nome: string; antes: string | null }[] = []
let vistaDosBlocos: EditorView | null = null
/** a última prévia pedida (JSON), para não refazer a mesma */
let ultima = ''

/** o vigia de mudanças do ProseMirror (interno): parado, ele não vê a troca de atributos */
const semVigia = (view: EditorView, fn: () => void): void => {
  const vigia = (view as unknown as { domObserver?: { stop(): void; start(): void } }).domObserver
  vigia?.stop()
  try {
    fn()
  } finally {
    vigia?.start()
  }
}

function devolverBlocos(): void {
  if (!trocados.length || !vistaDosBlocos) return
  const view = vistaDosBlocos
  semVigia(view, () => {
    for (const { el, nome, antes } of trocados.splice(0).reverse())
      if (antes === null) el.removeAttribute(nome)
      else el.setAttribute(nome, antes)
  })
}

function previaNosBlocos(view: EditorView, p: Previa): void {
  devolverBlocos()
  vistaDosBlocos = view
  const nome = p.tipo === 'backgroundColor' ? 'data-background-color' : 'data-text-color'
  semVigia(view, () => {
    for (const id of p.blocos ?? []) {
      const sel = `.bn-block-outer[data-id="${CSS.escape(id)}"] > .bn-block`
      const el = view.dom.querySelector(
        `${sel} > .bn-block-content, ${sel} > .node-callout > .bn-block-content`
      )
      if (!el) continue
      trocados.push({ el, nome, antes: el.getAttribute(nome) })
      if (p.cor === 'default') el.removeAttribute(nome)
      else el.setAttribute(nome, p.cor)
    }
  })
}

/* ---------- texto selecionado: decorações ---------- */

const corDoEstilo = (marks: readonly Mark[], tipo: TipoPrevia): string | null => {
  for (const m of marks)
    if (m.type.name === tipo && m.attrs.stringValue !== 'default')
      return String(m.attrs.stringValue)
  return null
}
const ehForte = (cor: string | null): boolean => !!cor && cor.endsWith('-forte')

/** o fundo pintado mais perto em volta do texto do bloco (bloco, pai pintado, destaque, célula) */
function emVolta(inline: Element): { fundo: string; cor: string; forte: boolean } {
  const pintado = inline.closest(
    '.bn-block:has(> .bn-block-content[data-background-color]:not([data-background-color="default"])), ' +
      '.bn-block:has(> .node-callout > .bn-block-content), ' +
      ':is(td, th)[data-background-color]:not([data-background-color="default"])'
  )
  const corDoPintado =
    pintado?.getAttribute('data-background-color') ??
    pintado
      ?.querySelector(':scope > .bn-block-content, :scope > .node-callout > .bn-block-content')
      ?.getAttribute('data-background-color') ??
    null
  // a primeira cor de fundo de verdade subindo a partir do texto (o editor tem a da página)
  let fundo = 'transparent'
  for (let e: Element | null = inline; e; e = e.parentElement) {
    const f = getComputedStyle(e).backgroundColor
    if (f && f !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(f)) {
      fundo = f
      break
    }
  }
  return { fundo, cor: getComputedStyle(inline).color, forte: ehForte(corDoPintado) }
}

function decoracoesDoTexto(view: EditorView, p: Previa): DecorationSet {
  const { doc, selection } = view.state
  if (selection.empty) return DecorationSet.empty
  const decos: { de: number; ate: number; attrs: Record<string, string>; bloco: number }[] = []
  const cache = new Map<number, ReturnType<typeof emVolta>>()
  doc.nodesBetween(selection.from, selection.to, (no, pos) => {
    if (!no.isText) return true
    const de = Math.max(pos, selection.from)
    const ate = Math.min(pos + no.nodeSize, selection.to)
    if (de >= ate) return false
    const fundo = corDoEstilo(no.marks, 'backgroundColor')
    const texto = corDoEstilo(no.marks, 'textColor')
    // o contexto do bloco de texto (calculado uma vez por bloco)
    const inicio = doc.resolve(de).start()
    let ctx = cache.get(inicio)
    if (!ctx) {
      const dom = view.domAtPos(de).node
      const el = (dom instanceof Element ? dom : dom.parentElement)?.closest('.bn-inline-content')
      ctx = el ? emVolta(el) : { fundo: 'transparent', cor: 'inherit', forte: false }
      cache.set(inicio, ctx)
    }
    let attrs: Record<string, string> | null = null
    if (p.tipo === 'backgroundColor') {
      if (p.cor !== 'default') {
        attrs = { 'data-style-type': 'backgroundColor', 'data-value': p.cor, 'data-previa': '' }
        // a prévia fica dentro da marca forte que vai sair: o claro mostra o tom da página
        // (sem a regra do tema escuro para claro dentro de forte), como ficará depois do clique
        if (ehForte(fundo) && !ehForte(p.cor) && !ctx.forte) attrs['data-previa-fora'] = ''
      } else if (fundo) {
        // sem o fundo do texto: o que está em volta, com a letra que ficaria
        const cor = ctx.forte
          ? ctx.cor
          : texto
            ? `var(--bn-colors-highlights-${texto}-text)`
            : ctx.cor
        attrs = { 'data-previa': '', style: `background-color: ${ctx.fundo}; color: ${cor}` }
      }
    } else if (p.cor !== 'default')
      attrs = { 'data-style-type': 'textColor', 'data-value': p.cor, 'data-previa': '' }
    else if (texto && !ehForte(fundo) && !(ctx.forte && !fundo)) {
      // cor automática: a do bloco (ou a do tema, num fundo claro dentro de um forte)
      const cor = fundo && ctx.forte ? 'var(--tema-editor-texto)' : ctx.cor
      attrs = { 'data-previa': '', style: `color: ${cor}` }
    }
    if (attrs) decos.push({ de, ate, attrs, bloco: inicio })
    return false
  })
  // fundo novo: cantos e folga nas pontas do trecho de cada bloco, como no texto já pintado
  // (pontasDoFundo.ts: mesma regra das vizinhas). Classes próprias da prévia: as do texto pintado
  // em volta (fundo-ini...) fariam a marca de fora ganhar a folga
  if (p.tipo === 'backgroundColor' && p.cor !== 'default')
    decos.forEach((d, i) => {
      const extra: string[] = []
      if (decos[i - 1]?.bloco !== d.bloco) {
        extra.push('previa-ini')
        if (folgaAntes(vizinhas(doc, d.de, d.ate)[0])) extra.push('previa-folga-ini')
      }
      if (decos[i + 1]?.bloco !== d.bloco) {
        extra.push('previa-fim')
        if (folgaDepois(vizinhas(doc, d.de, d.ate)[1])) extra.push('previa-folga-fim')
      }
      if (extra.length) d.attrs = { ...d.attrs, class: extra.join(' ') }
    })
  return DecorationSet.create(
    doc,
    decos.map((d) => Decoration.inline(d.de, d.ate, d.attrs))
  )
}

/* ---------- a API ---------- */

const vista = (editor: Editor): EditorView | undefined => {
  const v = editor.prosemirrorView
  return v && !v.isDestroyed ? v : undefined
}

/** mostra a prévia (troca a anterior); null tira */
export function mostrarPrevia(editor: Editor, p: Previa | null): void {
  const view = vista(editor)
  if (!view) return
  // a mesma de antes (o mouse andou dentro do mesmo item): nada a fazer
  const chaveDaPrevia = p ? JSON.stringify(p) : ''
  if (chaveDaPrevia === ultima && (p || !trocados.length)) return
  ultima = chaveDaPrevia
  if (p?.blocos) previaNosBlocos(view, p)
  else devolverBlocos()
  const decos = p && !p.blocos ? decoracoesDoTexto(view, p) : DecorationSet.empty
  const atual = chave.getState(view.state)
  if (atual === decos || (atual === DecorationSet.empty && decos === DecorationSet.empty)) return
  view.dispatch(view.state.tr.setMeta(chave, decos).setMeta('addToHistory', false))
}

export const tirarPrevia = (editor: Editor): void => mostrarPrevia(editor, null)

export const previaCor = createExtension(() => ({
  key: 'previaCor',
  prosemirrorPlugins: [
    new Plugin<DecorationSet>({
      key: chave,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, velho) => {
          const nova = tr.getMeta(chave) as DecorationSet | undefined
          if (nova) return nova
          // o documento mudou de verdade: a prévia sai (o clique já a tirou antes de aplicar)
          return tr.docChanged ? DecorationSet.empty : velho
        }
      },
      // antes de qualquer mudança de verdade, os atributos dos blocos voltam ao que eram
      filterTransaction: (tr) => {
        if (tr.docChanged) {
          devolverBlocos()
          ultima = ''
        }
        return true
      },
      props: { decorations: (estado) => chave.getState(estado) },
      view: () => ({ destroy: devolverBlocos })
    })
  ]
}))
