import { useCallback, useSyncExternalStore } from 'react'
import { avisoParaDesfazer, useAvisoMover } from './moverBlocos'
import { desfazerNaPagina, estadoDoHistorico, refazerNaPagina } from './historico'
import type { EditorDaPagina } from './historico'

/* =========================================================
   SETAS DE DESFAZER / REFAZER (↶ ↷) no topo da página, à esquerda de "Exportar"
   - Fazem o mesmo que Ctrl+Z / Ctrl+Y no editor. Com o aviso "… — Desfazer" (mover blocos,
     Lixeira) na tela, ↶ desfaz a ação do aviso, como o Ctrl+Z (historico.ts; o Desfazer do
     menu do botão direito usa o mesmo caminho).
   - Ficam apagadas quando não há o que desfazer/refazer e atualizam a cada mudança.
   - Clicar nelas não tira o foco do editor (o cursor continua onde estava).
   ========================================================= */

export default function BotoesDesfazer({
  editor,
  pagina
}: {
  editor: EditorDaPagina
  pagina: string
}): React.JSX.Element {
  // cada mudança no documento (inclusive o próprio Ctrl+Z) atualiza as setas
  const assinar = useCallback((o: () => void) => editor.onChange(o), [editor])
  const historico = useSyncExternalStore(assinar, () => estadoDoHistorico(editor))
  useAvisoMover() // redesenha quando o aviso com "Desfazer" aparece ou some
  const aviso = avisoParaDesfazer(pagina, true)
  const podeDesfazer = !!aviso || (historico & 1) > 0
  const podeRefazer = (historico & 2) > 0

  const desfazer = (): void => desfazerNaPagina(editor, pagina)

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
        <span aria-hidden="true">↶</span>
      </button>
      <button
        className="botao-ia botao-historico"
        title="Refazer (Ctrl+Y)"
        aria-label="Refazer"
        disabled={!podeRefazer}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => refazerNaPagina(editor)}
      >
        <span aria-hidden="true">↷</span>
      </button>
    </div>
  )
}
