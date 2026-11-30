import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { blocosEmOrdem, textoDoBloco } from './converterEmCodigo'

/* =========================================================
   Ações do menu dos ⠿ (e do Ctrl+D) sobre blocos.
   Cada ação que muda o documento é UMA transação = um passo no Ctrl+Z.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/** blocos em que a ação vale: a seleção, se o bloco do ⠿ fizer parte dela; senão só ele */
export function blocosAlvo(editor: Editor, bloco: Bloco): Bloco[] {
  const sel = editor.getSelection()?.blocks
  return sel && sel.some((b) => b.id === bloco.id) ? sel : [bloco]
}

/** cópia sem ids (o BlockNote cria ids novos), com os filhos */
function semIds(b: Bloco): PartialBlock<any, any, any> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, children, ...resto } = b
  return { ...resto, children: (children ?? []).map(semIds) }
}

/** duplica os blocos (com filhos) logo abaixo do último deles; devolve os blocos novos */
export function duplicarBlocos(editor: Editor, blocos: Bloco[]): Bloco[] {
  if (!blocos.length) return []
  return editor.transact(() =>
    editor.insertBlocks(blocos.map(semIds), blocos[blocos.length - 1].id, 'after')
  )
}

/** texto puro dos blocos e dos filhos, um por linha (pula imagem/tabela); null se não houver texto */
export function textoParaCopiar(blocos: Bloco[]): string | null {
  const linhas = blocosEmOrdem(blocos)
    .map(textoDoBloco)
    .filter((l): l is string => l !== null)
  return linhas.length ? linhas.join('\n') : null
}
