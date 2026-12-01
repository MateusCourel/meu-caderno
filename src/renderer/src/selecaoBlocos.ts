import { createExtension } from '@blocknote/core'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import { NodeSelection, Plugin, PluginKey, Selection } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { duplicarBlocos } from './acoesBloco'
import {
  concluirColarEntrePaginas,
  guardarRecorte,
  paginaDoEditor,
  pedirMoverPara,
  recorteEntrePaginas
} from './moverBlocos'
import type { RecorteGlobal } from './moverBlocos'

/* =========================================================
   SELEÇÃO DE BLOCO INTEIRO (estilo Notion)
   - Ao abrir o menu dos ⠿, o bloco (com os filhos) fica selecionado como BLOCO.
     Usamos a mesma seleção que o BlockNote usa ao arrastar pelos ⠿
     ("multiple-node"), então copiar/arrastar/colar seguem o caminho dele.
   - Com blocos selecionados: Ctrl+C copia os blocos (colando no app voltam iguais;
     fora do app vai o Markdown), Ctrl+X recorta (ver abaixo), Del/Backspace exclui,
     Ctrl+D duplica, Esc ou clicar fora desfaz a seleção, Enter volta a editar o texto.
     Digitar uma letra NÃO apaga o bloco.
   - Cada ação que muda o documento é UMA transação = um passo no Ctrl+Z.

   RECORTAR (como no Explorador do Windows: recortar = marcar, colar = mover)
   - Ctrl+X copia como o Ctrl+C e só MARCA o(s) bloco(s) como recortado(s) (apagado + tracejado).
   - Ctrl+V na mesma página, fora dos recortados: cola e apaga os originais na MESMA
     transação (um Ctrl+Z desfaz tudo). Colar dentro do próprio bloco recortado não faz nada.
   - Ctrl+V em OUTRA página: move de verdade (moverBlocos.ts): cola, grava esta página e só
     então tira os originais da página de origem. Esse colar não entra no Ctrl+Z (desfazer
     só aqui apagaria os blocos, que já saíram da origem).
   - Esc, novo Ctrl+C/Ctrl+X, editar o bloco recortado ou fechar o app cancelam o recorte:
     nada é apagado. Trocar de página NÃO cancela (para poder colar em outra); voltando à
     página de origem, a marca reaparece.
   - A marca é só uma decoração na tela: nunca vai para o arquivo da página.
   - Ctrl+Shift+P (com blocos selecionados ou o cursor num bloco): "Mover para…".
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/** seletores dos menus do BlockNote (o dos ⠿, o submenu e o de cores) */
const MENUS = '.bn-drag-handle-menu, .bn-menu-dropdown, [data-menu-dropdown]'

/** seleção de bloco inteiro: a "multiple-node" do BlockNote ou um nó de bloco selecionado */
export function ehSelecaoDeBlocos(sel: Selection): boolean {
  if (sel.toJSON().type === 'multiple-node') return true
  return sel instanceof NodeSelection && sel.node.type.isInGroup('bnBlock')
}

/** nós de bloco (blockContainer) inteiros dentro da seleção, sem descer nos filhos */
function nosSelecionados(state: EditorState): { no: NoPM; pos: number }[] {
  const sel = state.selection
  if (!ehSelecaoDeBlocos(sel)) return []
  const saida: { no: NoPM; pos: number }[] = []
  state.doc.nodesBetween(sel.from, sel.to, (no, pos) => {
    if (!no.type.isInGroup('bnBlock')) return true
    if (pos >= sel.from && pos + no.nodeSize <= sel.to) {
      saida.push({ no, pos })
      return false
    }
    return true
  })
  return saida
}

/** blocos selecionados como bloco (com os filhos); vazio se a seleção for de texto */
export function blocosSelecionados(editor: Editor): Bloco[] {
  const view = editor.prosemirrorView
  if (!view) return []
  return nosSelecionados(view.state)
    .map(({ no }) => editor.getBlock(String(no.attrs.id)))
    .filter((b): b is Bloco => !!b)
}

/** posição (antes do nó) do bloco com esse id */
function posicaoDoBloco(doc: NoPM, id: string): { pos: number; tamanho: number } | null {
  let achado: { pos: number; tamanho: number } | null = null
  doc.descendants((no, pos) => {
    if (achado) return false
    if (no.type.isInGroup('bnBlock') && no.attrs.id === id) {
      achado = { pos, tamanho: no.nodeSize }
      return false
    }
    return true
  })
  return achado
}

/** seleciona os blocos como BLOCO, do primeiro ao último (com o que houver entre eles).
 *  Se estiverem em níveis diferentes, sobe até os blocos irmãos que contêm os dois. */
export function selecionarBlocos(editor: Editor, blocos: Bloco[]): void {
  const view = editor.prosemirrorView
  if (!view || !blocos.length) return
  const doc = view.state.doc
  const posicoes = blocos
    .map((b) => posicaoDoBloco(doc, b.id))
    .filter((p): p is { pos: number; tamanho: number } => !!p)
  if (!posicoes.length) return
  const inicio = Math.min(...posicoes.map((p) => p.pos))
  const fim = Math.max(...posicoes.map((p) => p.pos + p.tamanho))
  const $ini = doc.resolve(inicio)
  const $fim = doc.resolve(fim)
  let d = $ini.sharedDepth(fim)
  while (d > 0 && $ini.node(d).type.name !== 'blockGroup') d--
  const de = $ini.before(d + 1)
  const ate = $fim.after(d + 1)
  const sel = Selection.fromJSON(doc, { type: 'multiple-node', anchor: de, head: ate })
  view.dispatch(view.state.tr.setSelection(sel))
}

/** tira a seleção de bloco (o cursor fica no começo do primeiro bloco, sem focar) */
export function limparSelecao(editor: Editor): void {
  const view = editor.prosemirrorView
  if (!view || !ehSelecaoDeBlocos(view.state.selection)) return
  const { tr } = view.state
  view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(view.state.selection.from), 1)))
}

/** volta a editar: cursor no fim do último bloco selecionado */
function editarBloco(editor: Editor): void {
  const ultimo = blocosSelecionados(editor).at(-1)
  if (!ultimo) return
  try {
    editor.setTextCursorPosition(ultimo, 'end')
  } catch {
    limparSelecao(editor)
  }
  editor.focus()
}

/** dados da área de transferência para os blocos selecionados, gerados pelo próprio BlockNote
 *  (o mesmo que ele faz no Ctrl+C e ao arrastar): blocknote/html, text/html e text/plain */
function dadosDaCopia(editor: Editor): DataTransfer {
  const dados = new DataTransfer()
  const view = editor.prosemirrorView
  try {
    view.dom.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dados, cancelable: true }))
  } catch {
    /* segue para o plano B */
  }
  if (!dados.types.includes('blocknote/html')) {
    // plano B: as conversões públicas do BlockNote
    const blocos = blocosSelecionados(editor)
    dados.setData('blocknote/html', editor.blocksToFullHTML(blocos))
    dados.setData('text/html', editor.blocksToHTMLLossy(blocos))
    dados.setData('text/plain', editor.blocksToMarkdownLossy(blocos))
  }
  return dados
}

/** copia os blocos selecionados (com filhos, tipo e propriedades);
 *  devolve o que foi para a área de transferência (null se não havia blocos) */
export function copiarBlocos(editor: Editor): DataTransfer | null {
  if (!blocosSelecionados(editor).length) return null
  const dados = dadosDaCopia(editor)
  // grava pelo evento "copy" do navegador: é o único jeito de pôr o formato "blocknote/html"
  const escrever = (e: ClipboardEvent): void => {
    if (!e.clipboardData) return
    e.preventDefault()
    e.stopImmediatePropagation()
    for (const t of dados.types) e.clipboardData.setData(t, dados.getData(t))
  }
  window.addEventListener('copy', escrever, true)
  try {
    if (!document.execCommand('copy'))
      navigator.clipboard.writeText(dados.getData('text/plain')).catch(() => {})
  } finally {
    window.removeEventListener('copy', escrever, true)
  }
  return dados
}

/** exclui os blocos selecionados (um passo no Ctrl+Z) */
export function excluirBlocos(editor: Editor): void {
  const blocos = blocosSelecionados(editor)
  if (!blocos.length) return
  editor.transact(() => {
    editor.removeBlocks(blocos)
  })
}

/* ---------- recortar (marcar) e colar (mover) ---------- */

/** blocos marcados como recortados: posição atual (acompanhada a cada mudança), o nó como
 *  estava no Ctrl+X e o que foi para a área de transferência (para reconhecer o colar) */
interface Recorte {
  itens: { pos: number; no: NoPM }[]
  html: string
  texto: string
}

const chaveRecorte = new PluginKey<Recorte | null>('recorteDeBlocos')

/** compara dados da área de transferência sem ligar para \r\n (o Windows pode trocar) */
const normalizarDados = (t: string | undefined): string => (t ?? '').replace(/\r\n?/g, '\n').trim()

/** o recorte da página aberta (null se não houver) */
export function recorteAtual(editor: Editor): Recorte | null {
  const view = editor.prosemirrorView
  return view ? (chaveRecorte.getState(view.state) ?? null) : null
}

/** desfaz a marca de recortado (o bloco volta ao normal; nada é apagado), nesta página
 *  e o recorte guardado para colar em outra página */
export function cancelarRecorte(editor: Editor): void {
  guardarRecorte(null)
  const view = editor.prosemirrorView
  if (view && chaveRecorte.getState(view.state))
    view.dispatch(view.state.tr.setMeta(chaveRecorte, null))
}

/** ao abrir a página de onde os blocos foram recortados, a marca volta (se ainda estão lá) */
export function restaurarRecorte(editor: Editor): void {
  const r = recorteEntrePaginas()
  const view = editor.prosemirrorView
  if (!r || !view || r.origem !== paginaDoEditor(editor)) return
  const itens: Recorte['itens'] = []
  view.state.doc.descendants((no, pos) => {
    if (no.type.isInGroup('bnBlock') && r.ids.includes(String(no.attrs.id))) {
      itens.push({ pos, no })
      return false
    }
    return true
  })
  if (itens.length !== r.ids.length) return guardarRecorte(null) // mudaram: o recorte não vale
  view.dispatch(view.state.tr.setMeta(chaveRecorte, { itens, html: r.html, texto: r.texto }))
}

/** recortar = copiar + marcar (o bloco só sai do lugar ao colar, como no Explorador) */
export function recortarBlocos(editor: Editor): void {
  const view = editor.prosemirrorView
  if (!view) return
  cancelarRecorte(editor)
  const dados = copiarBlocos(editor)
  const itens = nosSelecionados(view.state)
  if (!dados || !itens.length) return
  const recorte: Recorte = {
    itens,
    html: dados.getData('blocknote/html'),
    texto: dados.getData('text/plain')
  }
  view.dispatch(view.state.tr.setMeta(chaveRecorte, recorte))
  // guarda fora do editor também, para colar em outra página (o editor é recriado)
  const origem = paginaDoEditor(editor)
  if (origem)
    guardarRecorte({
      origem,
      ids: itens.map(({ no }) => String(no.attrs.id)),
      html: recorte.html,
      texto: recorte.texto
    })
}

/** a área de transferência tem o que foi recortado? */
function mesmoConteudo(dados: DataTransfer | null, r: { html: string; texto: string }): boolean {
  return r.html
    ? normalizarDados(dados?.getData('blocknote/html')) === normalizarDados(r.html)
    : normalizarDados(dados?.getData('text/plain')) === normalizarDados(r.texto)
}

/** a seleção (cursor ou blocos) encosta em algum bloco recortado? */
function selecaoNoRecorte(state: EditorState, recorte: Recorte): boolean {
  const { from, to } = state.selection
  return recorte.itens.some(({ pos, no }) => from < pos + no.nodeSize && to > pos)
}

/** apaga os blocos recortados (já colados em outro lugar) na transação dada.
 *  Se um grupo de filhos ficaria vazio, apaga o grupo (o schema não aceita grupo vazio).
 *  Devolve false (sem apagar nada) se não der, ex.: seriam todos os blocos da página. */
function apagarOriginais(tr: Transaction, recorte: Recorte): boolean {
  const doc = tr.doc
  const faixas: { de: number; ate: number }[] = []
  for (const { pos, no } of recorte.itens) {
    const atual = doc.nodeAt(pos)
    if (!atual || !atual.eq(no)) return false
    const $pos = doc.resolve(pos)
    const ini = $pos.start()
    const fim = $pos.end()
    const cobertos = recorte.itens
      .filter((o) => o.pos >= ini && o.pos + o.no.nodeSize <= fim)
      .filter((o) => doc.resolve(o.pos).depth === $pos.depth)
      .reduce((soma, o) => soma + o.no.nodeSize, 0)
    if (cobertos < $pos.parent.content.size) faixas.push({ de: pos, ate: pos + no.nodeSize })
    else if ($pos.depth > 1) faixas.push({ de: $pos.before(), ate: $pos.after() })
    else return false
  }
  faixas
    .filter((f, i) => faixas.findIndex((g) => g.de === f.de) === i)
    .sort((a, b) => b.de - a.de) // de trás para frente: apagar não mexe nas posições anteriores
    .forEach(({ de, ate }) => tr.delete(de, ate))
  return true
}

/** duplica os blocos selecionados logo abaixo e deixa a cópia selecionada (como no Notion) */
export function duplicarSelecao(editor: Editor): void {
  const novos = duplicarBlocos(editor, blocosSelecionados(editor))
  if (novos.length) selecionarBlocos(editor, novos)
}

/** fecha o menu dos ⠿, se estiver aberto (o Mantine fecha o menu com Esc) */
function fecharMenu(): void {
  document
    .querySelector('.bn-drag-handle-menu')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
}

/** última vez que se clicou fora do editor (para não devolver o foco ao editor depois) */
let ultimoCliqueFora = 0

/** depois de fechar o menu dos ⠿: devolve o foco ao editor (para Esc, Ctrl+Z etc. funcionarem),
 *  a não ser que o usuário tenha clicado em outro lugar */
export function focarDepoisDoMenu(editor: Editor): void {
  window.setTimeout(() => {
    if (performance.now() - ultimoCliqueFora < 600) return
    const ativo = document.activeElement
    if (ativo && ativo !== document.body && !ativo.closest(MENUS + ', .bn-side-menu')) return
    editor.prosemirrorView?.focus()
  }, 0)
}

/** tecla que escreveria texto (letra, número, acento, espaço...) */
function teclaDeTexto(e: KeyboardEvent): boolean {
  if (e.metaKey || (e.ctrlKey && !e.altKey)) return false // atalho (AltGr = Ctrl+Alt escreve)
  return e.key.length === 1 || e.key === 'Dead' || e.key === 'Process'
}

/** true só durante o Ctrl+V que deve MOVER os blocos recortados (um evento de colar por vez) */
let colandoRecorte = false
/** true só durante o Ctrl+V do que foi recortado em OUTRA página */
let colandoDeOutraPagina = false

/** plugin dos blocos recortados: marca visual (decoração, nunca salva) e o "mover" ao colar */
function pluginRecorte(editor: Editor): Plugin {
  return new Plugin<Recorte | null>({
    key: chaveRecorte,
    // a marca sumiu nesta página (editou o bloco, colou e moveu, Esc...): o recorte guardado
    // para outras páginas também deixa de valer. Fechar a página (destroy) não passa aqui.
    view: () => ({
      update: (view, anterior) => {
        if (!chaveRecorte.getState(anterior) || chaveRecorte.getState(view.state)) return
        const r = recorteEntrePaginas()
        if (r && r.origem === paginaDoEditor(editor)) guardarRecorte(null)
      }
    }),
    // colar o que veio de OUTRA página não entra no Ctrl+Z: desfazer aqui apagaria os blocos,
    // que já foram tirados da página de origem
    filterTransaction: (tr) => {
      if (colandoDeOutraPagina && tr.getMeta('paste')) tr.setMeta('addToHistory', false)
      return true
    },
    state: {
      init: () => null,
      apply: (tr, recorte, _velho, novo) => {
        const meta = tr.getMeta(chaveRecorte) as Recorte | null | undefined
        if (meta !== undefined) return meta
        if (!recorte || !tr.docChanged) return recorte
        // acompanha os blocos; se algum foi editado, movido ou apagado, cancela o recorte
        const itens: Recorte['itens'] = []
        for (const { pos, no } of recorte.itens) {
          const mapeado = tr.mapping.mapResult(pos, 1)
          const atual = mapeado.deleted ? null : novo.doc.nodeAt(mapeado.pos)
          if (!atual || !atual.eq(no)) return null
          itens.push({ pos: mapeado.pos, no: atual })
        }
        return { ...recorte, itens }
      }
    },
    props: {
      decorations: (state) => {
        const recorte = chaveRecorte.getState(state)
        if (!recorte) return null
        return DecorationSet.create(
          state.doc,
          recorte.itens.map(({ pos, no }) =>
            Decoration.node(pos, pos + no.nodeSize, { class: 'bloco-recortado' })
          )
        )
      }
    },
    // colou o conteúdo recortado: apaga os originais. A transação anexada ao colar entra
    // no MESMO passo do histórico, então um Ctrl+Z desfaz o colar e o apagar juntos.
    appendTransaction: (trs, _velho, novo) => {
      if (!colandoRecorte || !trs.some((t) => t.docChanged && t.getMeta('paste'))) return null
      colandoRecorte = false
      const recorte = chaveRecorte.getState(novo)
      const tr = novo.tr.setMeta(chaveRecorte, null)
      if (recorte) apagarOriginais(tr, recorte) // se não der, fica só a cópia colada
      return tr
    }
  })
}

/** extensão do BlockNote: destaque azul dos blocos selecionados + atalhos + recortar/colar */
export const selecaoDeBlocos = createExtension(({ editor }: { editor: Editor }) => ({
  key: 'selecaoDeBlocos',

  prosemirrorPlugins: [
    pluginRecorte(editor),
    new Plugin({
      key: new PluginKey('selecaoDeBlocos'),
      props: {
        // cada bloco selecionado (com os filhos) ganha a classe do destaque azul
        decorations: (state) => {
          const nos = nosSelecionados(state)
          if (!nos.length) return null
          return DecorationSet.create(
            state.doc,
            nos.map(({ no, pos }) =>
              Decoration.node(pos, pos + no.nodeSize, { class: 'bloco-selecionado' })
            )
          )
        },
        // marca o editor para esconder a seleção de texto do navegador por baixo do destaque
        attributes: (state): Record<string, string> =>
          ehSelecaoDeBlocos(state.selection) ? { 'data-selecao-blocos': 'true' } : {}
      }
    })
  ],

  mount: ({ dom, signal }) => {
    // Esc cancela o recorte (o "teclar" abaixo continua tirando a seleção de bloco)
    const escRecorte = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || !(recorteAtual(editor) || recorteEntrePaginas())) return
      if (document.querySelector('.bn-drag-handle-menu')) return // Esc fecha o menu primeiro
      const view = editor.prosemirrorView
      const alvo = e.target instanceof Element ? e.target : null
      const noEditor = !!alvo && view.dom.contains(alvo)
      const solto = !alvo || alvo === document.body || !!alvo.closest('.bn-side-menu')
      if (noEditor || solto) cancelarRecorte(editor)
    }

    // qualquer outro copiar/recortar (Ctrl+C no texto, no título, botão direito...) troca a
    // área de transferência: o recorte anterior deixa de valer. O recortarBlocos marca de novo
    // logo depois de copiar.
    const outraCopia = (): void => cancelarRecorte(editor)

    // Ctrl+V com blocos recortados: se é o conteúdo recortado, colar = mover
    const colar = (e: ClipboardEvent): void => {
      const view = editor.prosemirrorView
      if (!view) return
      if (!(e.target instanceof Node) || !view.dom.contains(e.target)) return
      const recorte = chaveRecorte.getState(view.state)
      const global = recorteEntrePaginas()
      const deOutra = !recorte && global && global.origem !== paginaDoEditor(editor) ? global : null
      if (!recorte && !deOutra) return
      if (!mesmoConteudo(e.clipboardData, (recorte ?? deOutra)!)) {
        cancelarRecorte(editor) // a área de transferência mudou (copiou em outro programa)
        return
      }
      if (deOutra) {
        colarDeOutraPagina(view.state, deOutra)
        return
      }
      if (!recorte) return
      if (selecaoNoRecorte(view.state, recorte)) {
        // colar dentro do próprio bloco recortado: não faz nada
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      // dentro de bloco de código o BlockNote cola só o texto: aí é cópia, o original fica
      if (view.state.selection.$from.parent.type.spec.code) return
      colandoRecorte = true
      window.setTimeout(() => (colandoRecorte = false), 0)
    }

    // colar aqui o que foi recortado em outra página: o BlockNote cola normalmente (sem entrar
    // no Ctrl+Z) e, logo depois, o moverBlocos grava esta página e tira os originais da origem
    const colarDeOutraPagina = (antes: EditorState, r: RecorteGlobal): void => {
      // dentro de bloco de código o BlockNote cola só o texto: aí é cópia, o original fica
      if (antes.selection.$from.parent.type.spec.code) return
      colandoDeOutraPagina = true
      const idsAntes = new Set<string>()
      antes.doc.descendants((no) => {
        if (no.type.isInGroup('bnBlock')) idsAntes.add(String(no.attrs.id))
        return true
      })
      window.setTimeout(() => {
        colandoDeOutraPagina = false
        const depois = editor.prosemirrorView?.state.doc
        if (!depois || depois === antes.doc) return // nada foi colado
        // o BlockNote dá ids novos ao que é colado: os blocos novos de cima são os colados
        // (pega só tantos quantos foram recortados; um pedaço de parágrafo dividido vem depois)
        const novos: string[] = []
        depois.descendants((no) => {
          if (!no.type.isInGroup('bnBlock')) return true
          const id = String(no.attrs.id)
          if (idsAntes.has(id)) return true
          novos.push(id)
          return false // os filhos vão junto com ele
        })
        void concluirColarEntrePaginas(editor, r, novos.slice(0, r.ids.length))
      }, 0)
    }

    // Ctrl+Shift+P: "Mover para…" (blocos selecionados, ou o bloco do cursor / da seleção de texto)
    const atalhoMover = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.altKey) return
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.key.toLowerCase() !== 'p') return
      const view = editor.prosemirrorView
      if (!view) return
      const alvo = e.target instanceof Element ? e.target : null
      const noEditor = !!alvo && view.dom.contains(alvo)
      const emBloco = blocosSelecionados(editor)
      const noMenuOuSolto =
        !!alvo && (!!alvo.closest(MENUS + ', .bn-side-menu') || alvo === document.body)
      if (!noEditor && !(emBloco.length && noMenuOuSolto)) return
      const blocos = emBloco.length
        ? emBloco
        : (editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block])
      e.preventDefault()
      e.stopPropagation()
      if (document.querySelector('.bn-drag-handle-menu')) fecharMenu()
      pedirMoverPara(editor, blocos)
    }

    const teclar = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing) return
      const view = editor.prosemirrorView
      if (!view || !ehSelecaoDeBlocos(view.state.selection)) return

      const alvo = e.target instanceof Element ? e.target : null
      const noEditor = !!alvo && view.dom.contains(alvo)
      const noMenu = !!alvo?.closest(MENUS)
      const solto = !alvo || alvo === document.body || !!alvo.closest('.bn-side-menu')
      if (!noEditor && !noMenu && !solto) return // ex.: título da página, outra janela

      const menuAberto = !!document.querySelector('.bn-drag-handle-menu')
      // campo "Pesquisar ações…": Backspace é sempre do campo (nunca exclui o bloco);
      // Del só exclui com o campo vazio; Ctrl+C/X só copiam o bloco sem trecho marcado no campo
      const campo = alvo instanceof HTMLInputElement ? alvo : null
      const campoComTexto = !!campo && campo.value !== ''
      const teclaExcluir = e.key === 'Delete' || (e.key === 'Backspace' && !campo)
      const trechoNoCampo = !!campo && campo.selectionStart !== campo.selectionEnd
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
      const tecla = e.key.toLowerCase()

      let acao: (() => void) | null = null
      let fechar = menuAberto
      if (ctrl && tecla === 'c' && !trechoNoCampo) acao = () => copiarBlocos(editor)
      else if (ctrl && tecla === 'x' && !trechoNoCampo) acao = () => recortarBlocos(editor)
      else if (ctrl && tecla === 'd') acao = () => duplicarSelecao(editor)
      else if (teclaExcluir && !e.ctrlKey && !e.metaKey && !e.altKey && !campoComTexto)
        acao = () => excluirBlocos(editor)
      else if (!menuAberto) {
        fechar = false
        if (e.key === 'Escape') acao = () => limparSelecao(editor)
        else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey)
          acao = () => editarBloco(editor)
        else if (noEditor && teclaDeTexto(e)) acao = () => {} // só impede de apagar o bloco
      }
      if (!acao) return

      e.preventDefault()
      e.stopPropagation()
      acao()
      if (fechar) fecharMenu()
      else if (!noEditor && view.dom.isConnected) view.focus() // Ctrl+Z e Esc seguem no editor
    }

    // se algo escapar do teclado (ex.: teclado virtual), também não deixa substituir o bloco
    const antesDeDigitar = (e: InputEvent): void => {
      const view = editor.prosemirrorView
      if (!view || !ehSelecaoDeBlocos(view.state.selection)) return
      if (e.inputType.startsWith('insert') && !/Paste|Drop|Replacement/.test(e.inputType))
        e.preventDefault()
    }

    // clicar fora do editor (e fora dos menus/⠿) tira a seleção
    const clicar = (e: MouseEvent): void => {
      const view = editor.prosemirrorView
      const alvo = e.target instanceof Element ? e.target : null
      if (!view || !alvo || view.dom.contains(alvo)) return
      if (alvo.closest(MENUS + ', .bn-side-menu')) return
      ultimoCliqueFora = performance.now()
      limparSelecao(editor)
    }

    window.addEventListener('keydown', atalhoMover, { capture: true, signal })
    window.addEventListener('keydown', escRecorte, { capture: true, signal })
    window.addEventListener('keydown', teclar, { capture: true, signal })
    window.addEventListener('copy', outraCopia, { capture: true, signal })
    window.addEventListener('cut', outraCopia, { capture: true, signal })
    window.addEventListener('paste', colar, { capture: true, signal })
    dom.addEventListener('beforeinput', antesDeDigitar, { capture: true, signal })
    document.addEventListener('mousedown', clicar, { capture: true, signal })
  }
}))
