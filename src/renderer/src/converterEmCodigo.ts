import type { Block, BlockNoteEditor } from '@blocknote/core'

/* =========================================================
   "Código" no menu de tipo de bloco da barra de formatação
   - 1 bloco: vira bloco de código (Texto), mantendo o texto
   - vários blocos: viram UM bloco de código, uma linha por bloco,
     na ordem, com o cursor no fim
   - se algum bloco não tiver texto (imagem, tabela...): não faz nada
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/** texto puro de um bloco; null se o bloco não tem texto (imagem, tabela, divisor...) */
export function textoDoBloco(b: Bloco): string | null {
  const c: unknown = b.content
  if (!Array.isArray(c)) return null // sem conteúdo (imagem/arquivo/divisor) ou tabela
  return c
    .map((i: any) =>
      i?.type === 'text'
        ? String(i.text ?? '')
        : i?.type === 'link' && Array.isArray(i.content)
          ? i.content.map((t: any) => String(t?.text ?? '')).join('')
          : ''
    )
    .join('')
}

/** blocos selecionados + subpáginas/filhos, na ordem do documento, sem repetir */
export function blocosEmOrdem(selecionados: Bloco[]): Bloco[] {
  const vistos = new Set<string>()
  const saida: Bloco[] = []
  const visitar = (b: Bloco): void => {
    if (vistos.has(b.id)) return
    vistos.add(b.id)
    saida.push(b)
    for (const f of b.children ?? []) visitar(f)
  }
  for (const b of selecionados) visitar(b)
  return saida
}

/** o que fazer ao clicar em "Código"; null = opção indisponível para esta seleção.
 *  `cadaUm` (blocos espalhados): cada bloco com texto vira o seu próprio bloco de código,
 *  no lugar dele (não junta blocos distantes num só); os sem texto ficam como estão. */
export function acaoConverterEmCodigo(
  editor: Editor,
  selecionados: Bloco[],
  cadaUm = false
): (() => void) | null {
  if (!selecionados.length) return null

  if (cadaUm && selecionados.length > 1) {
    const comTexto = selecionados.filter((b) => b.type !== 'codeBlock' && textoDoBloco(b) !== null)
    if (!comTexto.length) return null
    return () => {
      editor.focus()
      editor.transact(() => {
        for (const b of comTexto)
          editor.updateBlock(b.id, {
            type: 'codeBlock',
            props: { language: 'text' },
            content: textoDoBloco(b) ?? ''
          })
      })
    }
  }

  // um bloco só: troca o tipo e mantém o texto (os filhos continuam filhos)
  if (selecionados.length === 1) {
    const b = selecionados[0]
    if (b.type === 'codeBlock') return () => editor.focus() // já é código
    const texto = textoDoBloco(b)
    if (texto === null) return null
    return () => {
      editor.focus()
      editor.transact(() => {
        editor.updateBlock(b.id, { type: 'codeBlock', props: { language: 'text' }, content: texto })
        editor.setTextCursorPosition(b.id, 'end')
      })
    }
  }

  // vários blocos: todos (e os filhos deles, que também seriam removidos) precisam ter texto
  const todos = blocosEmOrdem(selecionados)
  const linhas = todos.map(textoDoBloco)
  if (linhas.some((l) => l === null)) return null
  const texto = linhas.join('\n')
  return () => {
    editor.focus()
    editor.transact(() => {
      const { insertedBlocks } = editor.replaceBlocks(
        selecionados.map((b) => b.id),
        [{ type: 'codeBlock', props: { language: 'text' }, content: texto }]
      )
      if (insertedBlocks[0]) editor.setTextCursorPosition(insertedBlocks[0].id, 'end')
    })
  }
}
