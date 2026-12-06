import { createElement } from 'react'
import { editorHasBlockWithType, insertOrUpdateBlockForSlashMenu } from '@blocknote/core'
import type { BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { getDefaultReactSlashMenuItems } from '@blocknote/react'
import type { DefaultReactSuggestionItem } from '@blocknote/react'
import { NIVEIS_TITULO } from './acoesBloco'
import { ITENS_SEM_DICA } from './codigo'
import { IconeDestaque } from './BlocoDestaque'
import { irParaLinhaAbaixo } from './divisor'
import { itemMenuPagina } from './acoesPagina'

/* =========================================================
   MENU "/" (barra): itens padrão do BlockNote, com os títulos como no Notion
   - Título 1, 2, 3, 4 e Título expansível 1, 2, 3, 4, juntos, no lugar do "Título 1"
     (sem o 5 e o 6; páginas antigas com eles continuam abrindo iguais).
   - "Separador" do BlockNote aparece como "Divisor"; "Destaque" logo depois da Citação.
   - "Página" (subpágina, acoesPagina.ts) no começo do grupo dos títulos.
   - Pesquisa sem acento: "titulo 4", "h4", "expansivel 2"...
   - Sem as dicas dos atalhos Ctrl+Alt (desativados).
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>

/** itens de título padrão do BlockNote, que são trocados pelos nossos */
const TITULOS_PADRAO = new Set([
  'heading',
  'heading_2',
  'heading_3',
  'heading_4',
  'heading_5',
  'heading_6',
  'toggle_heading',
  'toggle_heading_2',
  'toggle_heading_3'
])

const chave = (i: DefaultReactSuggestionItem): string => (i as { key?: string }).key ?? ''
const chaveTitulo = (n: number, expansivel: boolean): string =>
  (expansivel ? 'toggle_heading' : 'heading') + (n === 1 ? '' : '_' + n)

export function itensDoMenuBarra(editor: Editor): DefaultReactSuggestionItem[] {
  const padrao = getDefaultReactSlashMenuItems(editor).map((i) =>
    ITENS_SEM_DICA.has(chave(i)) ? { ...i, badge: undefined } : i
  )
  const porChave = new Map(padrao.map((i) => [chave(i), i]))
  const primeiro = porChave.get('heading')
  if (!primeiro) return padrao // schema sem títulos: deixa como está

  const titulo = (n: number, expansivel: boolean): DefaultReactSuggestionItem => {
    const original = porChave.get(chaveTitulo(n, expansivel))
    return {
      key: chaveTitulo(n, expansivel),
      title: expansivel ? `Título expansível ${n}` : `Título ${n}`,
      subtext:
        original?.subtext ??
        (expansivel ? `Título expansível de nível ${n}` : `Título de nível ${n}`),
      aliases: expansivel
        ? [`titulo expansivel ${n}`, `expansivel ${n}`, `toggle heading ${n}`, `th${n}`]
        : [`h${n}`, `titulo ${n}`, `heading ${n}`, `cabecalho ${n}`, '#'.repeat(n)],
      group: primeiro.group,
      // o expansível usa o ícone do título do mesmo nível (como o BlockNote faz)
      icon: porChave.get(chaveTitulo(n, false))?.icon ?? primeiro.icon,
      onItemClick: () =>
        insertOrUpdateBlockForSlashMenu(editor, {
          type: 'heading',
          props: { level: n, isToggleable: expansivel }
        } as PartialBlock<any, any, any>)
    } as DefaultReactSuggestionItem
  }
  const titulos = [
    ...NIVEIS_TITULO.map((n) => titulo(n, false)),
    ...NIVEIS_TITULO.map((n) => titulo(n, true))
  ]

  // Destaque (callout do Notion), logo depois da Citação e no mesmo grupo dela
  const citacao = porChave.get('quote')
  const destaque = {
    key: 'callout',
    title: 'Destaque',
    subtext: 'Caixa com emoji para chamar atenção',
    aliases: ['destaque', 'callout', 'aviso', 'nota', 'dica'],
    group: citacao?.group ?? primeiro.group,
    icon: createElement(IconeDestaque, { size: 18 }),
    onItemClick: () =>
      insertOrUpdateBlockForSlashMenu(editor, { type: 'callout' } as PartialBlock<any, any, any>)
  } as DefaultReactSuggestionItem

  // Página (subpágina): logo antes dos títulos, no mesmo grupo
  const pagina = editorHasBlockWithType(editor, 'pagina')
    ? itemMenuPagina(editor, primeiro.group)
    : null

  // os nossos entram onde estava o "Título 1"; os outros títulos padrão saem
  const saida: DefaultReactSuggestionItem[] = []
  for (const i of padrao) {
    if (i === primeiro) saida.push(...(pagina ? [pagina] : []), ...titulos)
    else if (chave(i) === 'divider')
      // o "Separador" do BlockNote aparece como "Divisor" (o bloco é o mesmo). Depois de
      // inserir, o cursor vai para uma linha vazia logo abaixo (o BlockNote o mandava para o
      // fim do bloco seguinte, que podia ser um código, uma imagem...). Um passo no Ctrl+Z.
      saida.push({
        ...i,
        title: 'Divisor',
        subtext: 'Linha para separar blocos',
        aliases: ['divisor', 'separador', 'linha', 'linha horizontal', 'hr', '---'],
        onItemClick: () =>
          editor.transact(() => {
            const div = insertOrUpdateBlockForSlashMenu(editor, {
              type: 'divider'
            } as PartialBlock<any, any, any>)
            irParaLinhaAbaixo(editor, div.id)
          })
      })
    else if (!TITULOS_PADRAO.has(chave(i))) saida.push(i)
    if (i === citacao && editorHasBlockWithType(editor, 'callout')) saida.push(destaque)
  }
  return saida
}

/** "Título" e "titulo" casam: sem acentos e sem maiúsculas */
const normalizar = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** o mesmo filtro do BlockNote (título ou apelido contém o que foi digitado), sem acentos */
export function filtrarItensMenu<T extends { title: string; aliases?: readonly string[] }>(
  itens: T[],
  busca: string
): T[] {
  const q = normalizar(busca)
  if (!q) return itens
  return itens.filter(
    (i) =>
      normalizar(i.title).includes(q) || (i.aliases ?? []).some((a) => normalizar(a).includes(q))
  )
}
