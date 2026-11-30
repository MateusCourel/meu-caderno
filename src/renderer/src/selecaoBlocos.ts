import { createExtension } from '@blocknote/core'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import { NodeSelection, Plugin, PluginKey, Selection } from 'prosemirror-state'
import type { EditorState } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { duplicarBlocos } from './acoesBloco'

/* =========================================================
   SELEÇÃO DE BLOCO INTEIRO (estilo Notion)
   - Ao abrir o menu dos ⠿, o bloco (com os filhos) fica selecionado como BLOCO.
     Usamos a mesma seleção que o BlockNote usa ao arrastar pelos ⠿
     ("multiple-node"), então copiar/arrastar/colar seguem o caminho dele.
   - Com blocos selecionados: Ctrl+C copia os blocos (colando no app voltam iguais;
     fora do app vai o Markdown), Ctrl+X recorta, Del/Backspace exclui, Ctrl+D duplica,
     Esc ou clicar fora desfaz a seleção, Enter volta a editar o texto.
     Digitar uma letra NÃO apaga o bloco.
   - Cada ação que muda o documento é UMA transação = um passo no Ctrl+Z.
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

/** copia os blocos selecionados (com filhos, tipo e propriedades) */
export function copiarBlocos(editor: Editor): void {
  if (!blocosSelecionados(editor).length) return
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
}

/** exclui os blocos selecionados (um passo no Ctrl+Z) */
export function excluirBlocos(editor: Editor): void {
  const blocos = blocosSelecionados(editor)
  if (!blocos.length) return
  editor.transact(() => {
    editor.removeBlocks(blocos)
  })
}

/** recorta = copia + exclui */
export function recortarBlocos(editor: Editor): void {
  copiarBlocos(editor)
  excluirBlocos(editor)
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

/** extensão do BlockNote: destaque azul dos blocos selecionados + atalhos */
export const selecaoDeBlocos = createExtension(({ editor }: { editor: Editor }) => ({
  key: 'selecaoDeBlocos',

  prosemirrorPlugins: [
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
      else if (
        teclaExcluir &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !campoComTexto
      )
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

    window.addEventListener('keydown', teclar, { capture: true, signal })
    dom.addEventListener('beforeinput', antesDeDigitar, { capture: true, signal })
    document.addEventListener('mousedown', clicar, { capture: true, signal })
  }
}))
