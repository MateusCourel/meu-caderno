import { createExtension } from '@blocknote/core'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import { SideMenuExtension } from '@blocknote/core/extensions'
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import { Fragment, Slice } from 'prosemirror-model'
import type { Node as NoPM } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { duplicarBlocos, duplicarCadaUm } from './acoesBloco'
import { excluirBlocosEPaginas } from './acoesPagina'
import { abrirPagina, lerIndice, paginasDosBlocos } from './subpaginas'
import {
  avisarRecorte,
  cancelarRecorteDeTexto,
  concluirColarEntrePaginas,
  guardarRecorte,
  paginaDoEditor,
  pedirMoverPara,
  recorteDeTextoAtual,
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
   - Blocos "Página" no recorte: as subpáginas (filhas desta página) ficam marcadas na barra
     lateral, com o aviso "Página recortada — cole para mover".
   - Ctrl+Shift+P (com blocos selecionados ou o cursor num bloco): "Mover para…".

   BLOCOS ESPALHADOS (Ctrl+clique / Shift+clique nos ⠿)
   - Ctrl+clique no ⠿: põe ou tira o bloco da seleção, sem abrir o menu (não precisam ser
     vizinhos). Shift+clique: soma a faixa do último bloco clicado até este.
   - Filhos: o pai selecionado já leva os filhos. Ctrl+clique num filho de um pai selecionado
     não faz nada; selecionar um pai tira da lista os filhos dele que estavam nela.
   - A lista de ids fica no estado do plugin "blocosEspalhados" (só na memória, nunca no
     arquivo). Enquanto ela existe, ela É a seleção de blocos: destaque, atalhos, menu dos ⠿,
     barra de ações, copiar/recortar/mover/excluir valem para todos, na ordem do documento.
     A seleção do ProseMirror fica num dos blocos da lista (para o foco e o teclado).
   - Qualquer outra mudança de seleção (clicar no texto, Shift+setas, arrastar, Esc, clicar
     fora) apaga a lista. Bloco apagado sai da lista.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/** seletores dos menus do BlockNote (o dos ⠿, o submenu e o de cores) */
const MENUS = '.bn-drag-handle-menu, .bn-menu-dropdown, [data-menu-dropdown]'
/** lugares fora do texto que não tiram a seleção: os ⠿ e a barra dos blocos selecionados */
const SOLTOS = '.bn-side-menu, .barra-selecao'
/** painel de arquivo do BlockNote (Upload/Incorporar): clicar nele também não tira a seleção.
 *  O painel fecha a qualquer mudança de seleção: tirar a seleção no mousedown fazia o botão
 *  "Upload de imagem" sumir antes do mouseup, e o clique (que abre a janela de escolher
 *  arquivo) não acontecia. Só vale para o clique: as teclas digitadas no painel (o campo do
 *  link) continuam sendo do painel, nunca atalhos dos blocos selecionados */
const PAINEL_ARQUIVO = '.bn-panel'

/** seleção de bloco inteiro: a "multiple-node" do BlockNote ou um nó de bloco selecionado */
export function ehSelecaoDeBlocos(sel: Selection): boolean {
  if (sel.toJSON().type === 'multiple-node') return true
  return sel instanceof NodeSelection && sel.node.type.isInGroup('bnBlock')
}

/* ---------- blocos espalhados: lista de ids no estado do plugin ---------- */

interface Lista {
  /** blocos escolhidos (os de cima: um filho de bloco da lista nunca está nela) */
  ids: string[]
  /** último bloco clicado no ⠿ (início da faixa do Shift+clique) */
  ancora: string | null
}
const LISTA_VAZIA: Lista = { ids: [], ancora: null }
const chaveLista = new PluginKey<Lista>('blocosEspalhados')
const listaDe = (state: EditorState): Lista => chaveLista.getState(state) ?? LISTA_VAZIA

/** a seleção atual é de blocos espalhados (Ctrl/Shift+clique nos ⠿)? */
export function selecaoEspalhada(editor: Editor): boolean {
  const view = editor.prosemirrorView
  return !!view && listaDe(view.state).ids.length > 0
}

/** há blocos selecionados como bloco (espalhados ou seguidos)? */
export function temSelecaoDeBlocos(state: EditorState): boolean {
  return listaDe(state).ids.length > 0 || ehSelecaoDeBlocos(state.selection)
}

/** nós de bloco com esses ids, na ordem do documento (o filho de um deles não entra) */
function nosComIds(doc: NoPM, ids: Set<string>): { no: NoPM; pos: number }[] {
  const saida: { no: NoPM; pos: number }[] = []
  if (!ids.size) return saida
  doc.descendants((no, pos) => {
    if (!no.type.isInGroup('bnBlock')) return true
    if (!ids.has(String(no.attrs.id))) return true
    saida.push({ no, pos })
    return false
  })
  return saida
}

/** ids de todos os blocos do documento */
function idsDoDoc(doc: NoPM): Set<string> {
  const ids = new Set<string>()
  doc.descendants((no) => {
    if (no.type.isInGroup('bnBlock')) ids.add(String(no.attrs.id))
    return true
  })
  return ids
}

/** nós de bloco (blockContainer) inteiros selecionados, sem descer nos filhos, na ordem do
 *  documento: os da lista de espalhados, se houver; senão os da seleção do ProseMirror */
function nosSelecionados(state: EditorState): { no: NoPM; pos: number }[] {
  const { ids } = listaDe(state)
  if (ids.length) return nosComIds(state.doc, new Set(ids))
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
  const { de, ate } = faixaDeIrmaos(
    doc,
    Math.min(...posicoes.map((p) => p.pos)),
    Math.max(...posicoes.map((p) => p.pos + p.tamanho))
  )
  const sel = Selection.fromJSON(doc, { type: 'multiple-node', anchor: de, head: ate })
  view.dispatch(view.state.tr.setSelection(sel).setMeta(chaveLista, { ids: [] }))
}

/** faixa de blocos irmãos que cobre de `inicio` a `fim` (sobe de nível se precisar) */
function faixaDeIrmaos(doc: NoPM, inicio: number, fim: number): { de: number; ate: number } {
  const $ini = doc.resolve(inicio)
  const $fim = doc.resolve(fim)
  let d = $ini.sharedDepth(fim)
  while (d > 0 && $ini.node(d).type.name !== 'blockGroup') d--
  return { de: $ini.before(d + 1), ate: $fim.after(d + 1) }
}

/** tira a seleção de bloco, espalhada ou seguida (o cursor fica no começo do primeiro
 *  bloco, sem focar) */
export function limparSelecao(editor: Editor): void {
  const view = editor.prosemirrorView
  if (!view || !temSelecaoDeBlocos(view.state)) return
  const { tr } = view.state
  const sel = view.state.selection
  if (ehSelecaoDeBlocos(sel)) tr.setSelection(Selection.near(tr.doc.resolve(sel.from), 1))
  view.dispatch(tr.setMeta(chaveLista, LISTA_VAZIA))
}

/** seleciona exatamente esses blocos (espalhados), na ordem do documento. A seleção do
 *  ProseMirror fica no bloco `foco` (ou no último). Lista vazia = tira a seleção. */
export function selecionarLista(
  editor: Editor,
  ids: string[],
  foco: string | null = null,
  ancora: string | null = null
): void {
  const view = editor.prosemirrorView
  if (!view) return
  const { doc } = view.state
  const nos = nosComIds(doc, new Set(ids)) // na ordem do documento, sem filhos de outro da lista
  if (!nos.length) return limparSelecao(editor)
  const alvo = nos.find(({ no }) => no.attrs.id === foco) ?? nos[nos.length - 1]
  const sel = Selection.fromJSON(doc, {
    type: 'multiple-node',
    anchor: alvo.pos,
    head: alvo.pos + alvo.no.nodeSize
  })
  const lista: Lista = { ids: nos.map(({ no }) => String(no.attrs.id)), ancora }
  view.dispatch(view.state.tr.setSelection(sel).setMeta(chaveLista, lista))
  if (!view.hasFocus()) view.focus() // atalhos (Ctrl+C, Del, Esc...) seguem no editor
}

/** algum bloco acima deste (pai, avô...) está no conjunto? */
function temAncestralEm(doc: NoPM, id: string, ids: Set<string>): boolean {
  const p = posicaoDoBloco(doc, id)
  if (!p) return false
  const $pos = doc.resolve(p.pos)
  for (let d = $pos.depth; d > 0; d--) {
    const no = $pos.node(d)
    if (no.type.isInGroup('bnBlock') && ids.has(String(no.attrs.id))) return true
  }
  return false
}

/** Ctrl+clique no ⠿: põe o bloco na seleção ou tira dela (sem abrir o menu).
 *  Um filho de bloco já selecionado não muda nada (o pai já o leva). */
/** de onde o Ctrl/Shift+clique parte: os blocos já selecionados como bloco (espalhados ou
 *  seguidos: clique simples no ⠿, menu com texto marcado...) ou, se houver texto marcado
 *  que pega 2 ou mais blocos (Shift+setas, arrastar), esses blocos. Cursor ou texto dentro
 *  de um bloco só não entram. */
function idsDePartida(editor: Editor): string[] {
  const view = editor.prosemirrorView
  const nos = nosSelecionados(view.state).map(({ no }) => String(no.attrs.id))
  if (nos.length) return nos
  const sel = view.state.selection
  if (sel.empty || ehSelecaoDeBlocos(sel)) return []
  const blocos = editor.getSelection()?.blocks ?? []
  return blocos.length >= 2 ? blocos.map((b) => b.id) : []
}

export function alternarBloco(editor: Editor, id: string): void {
  const view = editor.prosemirrorView
  if (!view) return
  const atuais = idsDePartida(editor)
  if (atuais.includes(id))
    return selecionarLista(
      editor,
      atuais.filter((x) => x !== id),
      null,
      id
    )
  if (temAncestralEm(view.state.doc, id, new Set(atuais))) return
  selecionarLista(editor, [...atuais, id], id, id)
}

/** Shift+clique no ⠿: soma à seleção a faixa do último bloco clicado até este */
export function estenderAte(editor: Editor, id: string): void {
  const view = editor.prosemirrorView
  if (!view) return
  const { doc } = view.state
  const atuais = idsDePartida(editor)
  const ancora = listaDe(view.state).ancora
  const pa = ancora ? posicaoDoBloco(doc, ancora) : null
  const pb = posicaoDoBloco(doc, id)
  if (!pb) return
  if (!pa) return selecionarLista(editor, [...atuais, id], id, id) // sem âncora: só soma este
  const { de, ate } = faixaDeIrmaos(
    doc,
    Math.min(pa.pos, pb.pos),
    Math.max(pa.pos + pa.tamanho, pb.pos + pb.tamanho)
  )
  const faixa: string[] = []
  doc.nodesBetween(de, ate, (no, pos) => {
    if (!no.type.isInGroup('bnBlock')) return true
    if (pos >= de && pos + no.nodeSize <= ate) faixa.push(String(no.attrs.id))
    return false
  })
  selecionarLista(editor, [...atuais, ...faixa], id, ancora)
}

/** guarda o bloco do clique simples no ⠿ como começo da faixa do próximo Shift+clique */
function definirAncora(editor: Editor, id: string): void {
  const view = editor.prosemirrorView
  if (view && listaDe(view.state).ancora !== id)
    view.dispatch(view.state.tr.setMeta(chaveLista, { ancora: id }))
}

/** muda os blocos (cor, tipo...) sem perder a seleção espalhada: se a mudança mexeu na
 *  seleção do ProseMirror, os mesmos blocos voltam a ficar selecionados */
export function manterSelecao(editor: Editor, mudar: () => void): void {
  const view = editor.prosemirrorView
  const antes = view ? listaDe(view.state) : LISTA_VAZIA
  mudar()
  if (!view || !antes.ids.length) return
  const agora = listaDe(view.state)
  if (agora.ids.length !== antes.ids.length) selecionarLista(editor, antes.ids, null, antes.ancora)
}

/* ---------- avisar a barra de ações quando a seleção muda ---------- */

const ouvintes = new WeakMap<Editor, Set<() => void>>()

/** a barra assina as mudanças de seleção deste editor; devolve a função que cancela */
export function assinarSelecao(editor: Editor, ouvinte: () => void): () => void {
  let lista = ouvintes.get(editor)
  if (!lista) ouvintes.set(editor, (lista = new Set()))
  lista.add(ouvinte)
  return () => lista.delete(ouvinte)
}

/** há blocos selecionados como bloco neste editor (espalhados ou seguidos)? */
export function haSelecaoDeBlocos(editor: Editor): boolean {
  const view = editor.prosemirrorView
  return !!view && temSelecaoDeBlocos(view.state)
}

/** quantos blocos estão selecionados como bloco (os de cima; os filhos vão junto) */
export function quantosSelecionados(editor: Editor): number {
  const view = editor.prosemirrorView
  return view ? nosSelecionados(view.state).length : 0
}

/** plugin da lista de blocos espalhados (só estado na memória; o destaque é o mesmo) */
function pluginLista(editor: Editor): Plugin<Lista> {
  return new Plugin<Lista>({
    key: chaveLista,
    view: () => ({
      update: (view, anterior) => {
        if (view.state === anterior) return
        for (const o of ouvintes.get(editor) ?? []) o()
      }
    }),
    state: {
      init: () => LISTA_VAZIA,
      apply: (tr, atual, _velho, novo) => {
        const meta = tr.getMeta(chaveLista) as Partial<Lista> | undefined
        if (meta) return { ...atual, ...meta }
        let { ids, ancora } = atual
        // outra seleção (clicar no texto, Shift+setas, arrastar, menu dos ⠿...): a lista some
        if (tr.selectionSet) {
          if (ids.length) ids = []
          if (ancora && !ehSelecaoDeBlocos(novo.selection)) ancora = null
        }
        // bloco apagado sai da lista
        if (tr.docChanged && (ids.length || ancora)) {
          const existem = idsDoDoc(novo.doc)
          if (ids.some((id) => !existem.has(id))) ids = ids.filter((id) => existem.has(id))
          if (ancora && !existem.has(ancora)) ancora = null
        }
        return ids === atual.ids && ancora === atual.ancora ? atual : { ids, ancora }
      }
    }
  })
}

/** volta a editar: cursor no fim do último bloco selecionado.
 *  Um bloco "Página" sozinho: Enter abre a página (como no Notion). */
function editarBloco(editor: Editor): void {
  const selecionados = blocosSelecionados(editor)
  const ultimo = selecionados.at(-1)
  if (!ultimo) return
  if (selecionados.length === 1 && ultimo.type === 'pagina') {
    const id = String(ultimo.props.pagina ?? '')
    if (id) abrirPagina(id)
    return
  }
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
  if (listaDe(view.state).ids.length) return dadosDosEspalhados(editor)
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

/** o mesmo que o BlockNote põe na área de transferência, para blocos espalhados: os blocos
 *  vão juntos, na ordem do documento, como se fossem vizinhos */
function dadosDosEspalhados(editor: Editor): DataTransfer {
  const dados = new DataTransfer()
  const view = editor.prosemirrorView
  const blocos = blocosSelecionados(editor)
  try {
    const fatia = new Slice(Fragment.fromArray(nosSelecionados(view.state).map((n) => n.no)), 0, 0)
    dados.setData('blocknote/html', view.serializeForClipboard(fatia).dom.innerHTML)
  } catch {
    dados.setData('blocknote/html', editor.blocksToFullHTML(blocos))
  }
  dados.setData('text/html', editor.blocksToHTMLLossy(blocos))
  dados.setData('text/plain', editor.blocksToMarkdownLossy(blocos))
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

/** exclui os blocos selecionados (um passo no Ctrl+Z). Blocos "Página": a subpágina vai
 *  para a Lixeira, com o aviso "Desfazer" (acoesPagina.ts) */
export function excluirBlocos(editor: Editor): void {
  const blocos = blocosSelecionados(editor)
  if (!blocos.length) return
  excluirBlocosEPaginas(editor, blocos)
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
  if (!origem) return
  // subpáginas dos blocos "Página" recortados (só as filhas desta página): marcadas na barra lateral
  const indice = lerIndice()
  const paginas = paginasDosBlocos(blocosSelecionados(editor)).filter(
    (id) => indice?.paginas[id]?.pai === origem && !indice.paginas[id].lixeira
  )
  guardarRecorte({
    origem,
    ids: itens.map(({ no }) => String(no.attrs.id)),
    html: recorte.html,
    texto: recorte.texto,
    paginas
  })
  avisarRecorte(paginas.length)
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

/** duplica os blocos selecionados logo abaixo e deixa a cópia selecionada (como no Notion).
 *  Blocos espalhados: cada um ganha a cópia logo abaixo de si, e as cópias ficam selecionadas. */
export function duplicarSelecao(editor: Editor): void {
  const view = editor.prosemirrorView
  if (view && listaDe(view.state).ids.length) {
    const novos = duplicarCadaUm(editor, blocosSelecionados(editor))
    if (novos.length)
      selecionarLista(
        editor,
        novos.map((b) => b.id)
      )
    return
  }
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
    pluginLista(editor),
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
          temSelecaoDeBlocos(state) ? { 'data-selecao-blocos': 'true' } : {},
        // Ctrl+clique no TEXTO = clique normal (cursor onde clicou). O ProseMirror usaria o
        // Ctrl para selecionar o nó inteiro do parágrafo (contorno azul + barra de formatação,
        // misturado com a seleção de bloco). Links continuam com o tratamento do BlockNote.
        handleClick: (view, pos, event) => {
          if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false
          const alvo = event.target instanceof Element ? event.target : null
          if (alvo?.closest('a[href]')) return false
          const $pos = view.state.doc.resolve(pos)
          const sel = $pos.parent.inlineContent
            ? TextSelection.create(view.state.doc, pos)
            : Selection.near($pos)
          view.dispatch(view.state.tr.setSelection(sel))
          return true
        }
      }
    })
  ],

  mount: ({ dom, signal }) => {
    // Esc cancela o recorte (o "teclar" abaixo continua tirando a seleção de bloco). Recorte de
    // texto com blocos "Página" (o bloco já saiu da página): o recortado volta ao lugar.
    const escRecorte = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (!(recorteAtual(editor) || recorteEntrePaginas() || recorteDeTextoAtual())) return
      if (document.querySelector('.bn-drag-handle-menu')) return // Esc fecha o menu primeiro
      const view = editor.prosemirrorView
      const alvo = e.target instanceof Element ? e.target : null
      const noEditor = !!alvo && view.dom.contains(alvo)
      const solto = !alvo || alvo === document.body || !!alvo.closest(SOLTOS)
      if (!noEditor && !solto) return
      cancelarRecorte(editor)
      if (recorteDeTextoAtual()) {
        // o Esc foi usado para cancelar: não chega ao editor (o BlockNote tiraria o foco dele)
        e.preventDefault()
        e.stopPropagation()
        cancelarRecorteDeTexto('devolver')
      }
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
        !!alvo && (!!alvo.closest(MENUS + ', ' + SOLTOS) || alvo === document.body)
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
      if (!view || !temSelecaoDeBlocos(view.state)) return

      const alvo = e.target instanceof Element ? e.target : null
      const noEditor = !!alvo && view.dom.contains(alvo)
      const noMenu = !!alvo?.closest(MENUS)
      const solto = !alvo || alvo === document.body || !!alvo.closest(SOLTOS)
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
      if (!view || !temSelecaoDeBlocos(view.state)) return
      if (e.inputType.startsWith('insert') && !/Paste|Drop|Replacement/.test(e.inputType))
        e.preventDefault()
    }

    // clicar fora do editor (e fora dos menus/⠿) tira a seleção
    const clicar = (e: MouseEvent): void => {
      const view = editor.prosemirrorView
      const alvo = e.target instanceof Element ? e.target : null
      if (!view || !alvo || view.dom.contains(alvo)) return
      if (alvo.closest(MENUS + ', ' + SOLTOS + ', ' + PAINEL_ARQUIVO)) return
      ultimoCliqueFora = performance.now()
      limparSelecao(editor)
    }

    /* ---------- ⠿ com Ctrl/Shift: Ctrl+clique põe/tira o bloco, Shift+clique soma a faixa ----------
       A sequência real do mouse é pointerdown → mousedown → (dragstart, se a mão tremer) →
       mouseup → click. Por isso:
       - no MOUSEDOWN com Ctrl/Shift: guarda o bloco do ⠿ e cancela o efeito padrão. Assim o
         foco não sai do editor (o botão não ganha foco) e o navegador não começa a arrastar,
         mesmo com um tremido de alguns px (no dragstart o BlockNote trocaria a seleção).
       - no MOUSEUP (perto de onde apertou): faz a ação. Não depende do "click" chegar ao ⠿:
         se o ⠿ sumir ou mudar entre apertar e soltar, o click nem acontece.
       - o CLICK que vier depois é engolido (o Mantine não abre o menu).
       Clique simples: abre o menu como sempre e o bloco vira o começo da faixa do Shift+clique. */
    const NO_PEGADOR = '.bn-side-menu [draggable="true"]'
    const blocoDoPegador = (): Bloco | undefined =>
      (editor.getExtension(SideMenuExtension)?.store?.state as { block?: Bloco } | undefined)?.block
    const comModificador = (e: MouseEvent): { ctrl: boolean; shift: boolean } => ({
      ctrl: (e.ctrlKey || e.metaKey) && !e.altKey,
      shift: e.shiftKey && !e.altKey
    })
    let pendente: { id: string; shift: boolean; x: number; y: number } | null = null
    let engolirClique = 0

    const apertarPegador = (e: MouseEvent): void => {
      engolirClique = 0
      pendente = null
      const alvo = e.target instanceof Element ? e.target : null
      if (e.button !== 0 || !alvo?.closest(NO_PEGADOR)) return
      const { ctrl, shift } = comModificador(e)
      const bloco = blocoDoPegador()
      if ((!ctrl && !shift) || !bloco || !editor.prosemirrorView) return
      e.preventDefault() // sem foco no botão e sem começar a arrastar
      pendente = { id: bloco.id, shift, x: e.clientX, y: e.clientY }
    }

    const soltarPegador = (e: MouseEvent): void => {
      if (!pendente || e.button !== 0) return
      const p = pendente
      pendente = null
      // soltou longe de onde apertou: não era um clique
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) return
      engolirClique = performance.now()
      if (document.querySelector('.bn-drag-handle-menu')) fecharMenu()
      if (p.shift) estenderAte(editor, p.id)
      else alternarBloco(editor, p.id)
    }

    const clicarNoPegador = (e: MouseEvent): void => {
      if (engolirClique && performance.now() - engolirClique < 1000) {
        // o click do Ctrl/Shift+clique que já foi tratado no mouseup
        engolirClique = 0
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      const alvo = e.target instanceof Element ? e.target : null
      if (e.button !== 0 || !alvo?.closest(NO_PEGADOR)) return
      const bloco = blocoDoPegador()
      if (!bloco || !editor.prosemirrorView) return
      const { ctrl, shift } = comModificador(e)
      if (!ctrl && !shift) return definirAncora(editor, bloco.id)
      // Ctrl/Shift+click sem mousedown antes (ex.: teclado/leitor de tela): age aqui mesmo
      e.preventDefault()
      e.stopImmediatePropagation()
      if (document.querySelector('.bn-drag-handle-menu')) fecharMenu()
      if (shift) estenderAte(editor, bloco.id)
      else alternarBloco(editor, bloco.id)
    }

    // com Ctrl/Shift no ⠿ nunca começa a arrastar (o BlockNote trocaria a seleção no dragstart)
    // Menu dos ⠿ aberto: o BlockNote CONGELA o menu lateral (o ⠿ fica no bloco do menu e não
    // aparece em outros blocos). Com Ctrl/Shift seguro e o mouse saindo do menu, fecha o menu
    // (a seleção fica como está) para o ⠿ dos outros blocos aparecer e o Ctrl/Shift+clique somar.
    const moverComModificador = (e: MouseEvent): void => {
      if (!(e.ctrlKey || e.metaKey || e.shiftKey) || e.altKey || e.buttons) return
      if (!document.querySelector('.bn-drag-handle-menu')) return
      const alvo = e.target instanceof Element ? e.target : null
      if (alvo?.closest(MENUS + ', .bn-side-menu')) return
      fecharMenu()
    }

    const arrastarPegador = (e: DragEvent): void => {
      const alvo = e.target instanceof Element ? e.target : null
      const { ctrl, shift } = comModificador(e)
      if (!pendente && !(alvo?.closest(NO_PEGADOR) && (ctrl || shift))) return
      e.preventDefault()
      e.stopImmediatePropagation()
    }

    /* ---------- teclas modificadoras sozinhas não escondem o ⠿ e o + ----------
       O SideMenu do BlockNote (SideMenu.ts, no mount) esconde o menu em QUALQUER keydown com
       o editor focado: root.addEventListener("keydown", () => { if (show && editor.isFocused())
       esconder() }, { capture: true }). Segurar o Ctrl gera keydowns repetidos (autoRepeat) e o
       ⠿ pisca e some. Sem mexer no node_modules e sem bloquear o evento para ninguém: durante o
       keydown de uma tecla modificadora, se a "store" do SideMenu passar de visível para
       escondido no mesmo bloco, ela volta na hora. A store avisa os assinantes de forma
       síncrona, então o React nunca chega a desenhar o ⠿ escondido. Digitar texto continua
       escondendo. */
    const MODIFICADORAS = new Set(['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS'])
    let teclaModificadora = false
    const marcarModificadora = (e: KeyboardEvent): void => {
      if (!MODIFICADORAS.has(e.key)) return
      teclaModificadora = true
      window.setTimeout(() => (teclaModificadora = false), 0)
    }
    const fimDaTecla = (): void => {
      teclaModificadora = false
    }
    type EstadoMenu = { show?: boolean; block?: { id: string } } | undefined
    const lojaMenu = editor.getExtension(SideMenuExtension)?.store
    const pararDeOuvir = lojaMenu?.subscribe(({ prevVal, currentVal }) => {
      if (!teclaModificadora) return
      const antes = prevVal as EstadoMenu
      const agora = currentVal as EstadoMenu
      if (antes?.show && agora && !agora.show && agora.block?.id === antes.block?.id)
        lojaMenu.setState({ ...agora, show: true } as typeof currentVal)
    })
    if (pararDeOuvir) signal.addEventListener('abort', pararDeOuvir)

    window.addEventListener('keydown', marcarModificadora, { capture: true, signal })
    window.addEventListener('keydown', fimDaTecla, { signal })
    window.addEventListener('keydown', atalhoMover, { capture: true, signal })
    window.addEventListener('keydown', escRecorte, { capture: true, signal })
    window.addEventListener('keydown', teclar, { capture: true, signal })
    window.addEventListener('copy', outraCopia, { capture: true, signal })
    window.addEventListener('cut', outraCopia, { capture: true, signal })
    window.addEventListener('paste', colar, { capture: true, signal })
    dom.addEventListener('beforeinput', antesDeDigitar, { capture: true, signal })
    document.addEventListener('mousedown', clicar, { capture: true, signal })
    window.addEventListener('mousedown', apertarPegador, { capture: true, signal })
    window.addEventListener('mouseup', soltarPegador, { capture: true, signal })
    window.addEventListener('click', clicarNoPegador, { capture: true, signal })
    window.addEventListener('dragstart', arrastarPegador, { capture: true, signal })
    window.addEventListener('mousemove', moverComModificador, { capture: true, signal })
  }
}))
