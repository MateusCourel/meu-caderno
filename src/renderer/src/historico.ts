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
