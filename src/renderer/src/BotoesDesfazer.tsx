import { useCallback, useSyncExternalStore } from 'react'
import type { BlockNoteEditor } from '@blocknote/core'
import { redoDepth, undoDepth } from '@tiptap/pm/history'
import { avisoParaDesfazer, desfazerDoAviso, useAvisoMover } from './moverBlocos'

/* =========================================================
   SETAS DE DESFAZER / REFAZER (↶ ↷) no topo da página, à esquerda de "Exportar"
   - Fazem o mesmo que Ctrl+Z / Ctrl+Y no editor. Com o aviso "… — Desfazer" (mover blocos,
     Lixeira) na tela, ↶ desfaz a ação do aviso, como o Ctrl+Z.
   - Ficam apagadas quando não há o que desfazer/refazer e atualizam a cada mudança.
   - Clicar nelas não tira o foco do editor (o cursor continua onde estava).
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>

/** 1 = dá para desfazer, 2 = dá para refazer (somados) */
function estadoDoHistorico(editor: Editor): number {
  const view = editor.prosemirrorView
  if (!view) return 0
  return (undoDepth(view.state) > 0 ? 1 : 0) + (redoDepth(view.state) > 0 ? 2 : 0)
}

export default function BotoesDesfazer({
  editor,
  pagina
}: {
  editor: Editor
  pagina: string
}): React.JSX.Element {
  // cada mudança no documento (inclusive o próprio Ctrl+Z) atualiza as setas
  const assinar = useCallback((o: () => void) => editor.onChange(o), [editor])
  const historico = useSyncExternalStore(assinar, () => estadoDoHistorico(editor))
  useAvisoMover() // redesenha quando o aviso com "Desfazer" aparece ou some
  const aviso = avisoParaDesfazer(pagina, true)
  const podeDesfazer = !!aviso || (historico & 1) > 0
  const podeRefazer = (historico & 2) > 0

  const desfazer = (): void => {
    const a = avisoParaDesfazer(pagina, true)
    if (a) void desfazerDoAviso(a)
    else editor.undo()
  }

  return (
    <div className="botoes-desfazer">
      <button
        className="botao-ia botao-historico"
        title="Desfazer (Ctrl+Z)"
        aria-label="Desfazer"
        disabled={!podeDesfazer}
        onMouseDown={(e) => e.preventDefault()} // o foco fica onde estava (editor, título...)
        onClick={desfazer}
      >
        ↶
      </button>
      <button
        className="botao-ia botao-historico"
        title="Refazer (Ctrl+Y)"
        aria-label="Refazer"
        disabled={!podeRefazer}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.redo()}
      >
        ↷
      </button>
    </div>
  )
}
