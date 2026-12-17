import type { BlockNoteEditor } from '@blocknote/core'
import { redoDepth, undoDepth } from '@tiptap/pm/history'
import { avisoParaDesfazer, desfazerDoAviso } from './moverBlocos'

/* =========================================================
   DESFAZER / REFAZER DA PÁGINA
   O mesmo caminho para os botões ↶ ↷ (BotoesDesfazer.tsx) e para o Desfazer/Refazer do menu
   do botão direito (menuContexto.ts): com o aviso "… — Desfazer" (mover blocos, Lixeira) na
   tela, desfazer volta a ação do aviso, como o Ctrl+Z; senão, o histórico do editor.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
export type EditorDaPagina = BlockNoteEditor<any, any, any>

/** 1 = dá para desfazer, 2 = dá para refazer (somados) */
export function estadoDoHistorico(editor: EditorDaPagina): number {
  const view = editor.prosemirrorView
  if (!view) return 0
  return (undoDepth(view.state) > 0 ? 1 : 0) + (redoDepth(view.state) > 0 ? 2 : 0)
}

export const podeDesfazerNaPagina = (editor: EditorDaPagina, pagina: string): boolean =>
  !!avisoParaDesfazer(pagina, true) || (estadoDoHistorico(editor) & 1) > 0

export const podeRefazerNaPagina = (editor: EditorDaPagina): boolean =>
  (estadoDoHistorico(editor) & 2) > 0

export function desfazerNaPagina(editor: EditorDaPagina, pagina: string): void {
  const a = avisoParaDesfazer(pagina, true)
  if (a) void desfazerDoAviso(a)
  else editor.undo()
}

export function refazerNaPagina(editor: EditorDaPagina): void {
  editor.redo()
}

/* ---------- onde está o foco (Ctrl+Z / Ctrl+Y fora do texto, App.tsx) ---------- */

/** controles do editor: barra de formatação, seletor de cor, ⠿ e o menu dele, tabela (tudo dentro
 *  do .bn-root, inclusive os menus, que o BlockNote monta num portal lá dentro) e as duas janelinhas
 *  que ficam presas ao corpo da página (linguagem do código e emoji do Destaque) */
const CONTROLES_DO_EDITOR = '.bn-root, .menu-linguagem, .popover-emoji'

/** pesquisa que recebe o foco sozinha quando o menu abre (menu do ⠿ e linguagem do código) */
const PESQUISA_DE_MENU = '.bn-drag-handle-menu input, .menu-linguagem-busca'

/** tipos de <input> em que não se digita (caixa da lista de tarefas, botões...) */
const SEM_TEXTO = /^(?:button|checkbox|color|file|image|radio|range|reset|submit)$/

/** campos em que já se digitou: o Ctrl+Z é deles até fecharem */
const digitados = new WeakSet<EventTarget>()
/** guarda em que campos se digitou (ligado uma vez, com o atalho do App.tsx) */
export function anotarCampoDigitado(e: Event): void {
  if (e.target) digitados.add(e.target)
}

const ehTexto = (el: HTMLElement): boolean =>
  el instanceof HTMLInputElement
    ? !SEM_TEXTO.test(el.type)
    : el instanceof HTMLTextAreaElement || el.isContentEditable

/** o Ctrl+Z / Ctrl+Y com o foco em `el` é do histórico da página aberta? Sim com o foco no corpo
 *  da janela ou num controle do editor que não é campo de texto. Na pesquisa de um menu do editor
 *  em que nada foi digitado também (o menu abre com o foco nela); depois de digitar, é do campo */
export function desfazerEhDaPagina(el: Element | null): boolean {
  if (!el || el === document.body || el === document.documentElement) return true
  if (!(el instanceof HTMLElement) || !el.closest(CONTROLES_DO_EDITOR)) return false
  if (el.matches(PESQUISA_DE_MENU)) return !digitados.has(el)
  return !ehTexto(el)
}

/** campo do link (botão "Criar link" e "Editar link"): endereço e texto */
const CAMPO_DO_LINK = '.bn-form input[name="url"], .bn-form input[name="title"]'

/** no campo do link e em qualquer campo do editor em que já se digitou (pesquisa de um menu, nome ou
 *  legenda da imagem), o Ctrl+Z / Ctrl+Y nativo é só do campo: sem mais nada dele para desfazer, o
 *  Chromium passaria para a última edição da página. Nos outros campos ainda intocados (a legenda
 *  abre sozinha com o foco), ele continua passando para a página, como sempre */
export function segurarNativoNoCampo(e: InputEvent): void {
  if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return
  const el = document.activeElement
  if (!(el instanceof HTMLInputElement) || e.target === el || !ehTexto(el)) return
  if (!el.closest(CONTROLES_DO_EDITOR)) return
  if (!digitados.has(el) && !el.matches(CAMPO_DO_LINK)) return
  e.preventDefault()
  e.stopPropagation()
}
