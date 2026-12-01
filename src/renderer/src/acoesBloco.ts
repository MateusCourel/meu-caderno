import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { editorHasBlockWithType } from '@blocknote/core'
import { blockTypeSelectItems } from '@blocknote/react'
import { blocosEmOrdem, textoDoBloco } from './converterEmCodigo'
import { IconeDestaque } from './BlocoDestaque'

/* =========================================================
   Ações sobre blocos (menu dos ⠿, barra dos blocos selecionados e atalhos).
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

/** duplica cada bloco logo abaixo DELE MESMO (blocos espalhados); devolve as cópias, na ordem */
export function duplicarCadaUm(editor: Editor, blocos: Bloco[]): Bloco[] {
  if (!blocos.length) return []
  return editor.transact(() =>
    blocos.flatMap((b) => editor.insertBlocks([semIds(b)], b.id, 'after'))
  )
}

/** texto puro dos blocos e dos filhos, um por linha (pula imagem/tabela); null se não houver texto */
export function textoParaCopiar(blocos: Bloco[]): string | null {
  const linhas = blocosEmOrdem(blocos)
    .map((b) => {
      const t = textoDoBloco(b)
      // destaque: o emoji vai junto ("💡 texto"), como no colar em outro programa
      return t !== null && b.type === 'callout' ? `${b.props.emoji || '💡'} ${t}` : t
    })
    .filter((l): l is string => l !== null)
  return linhas.length ? linhas.join('\n') : null
}

/* ---------- Transformar em ---------- */

export interface OpcaoTipo {
  nome: string
  type: string
  props?: Record<string, boolean | number | string>
  /** palavras extras para a pesquisa ("h4", "titulo 4", "expansivel 2"...) */
  busca?: string
}

/** níveis de título nos menus (o BlockNote aceita 1 a 6: páginas antigas com 5 ou 6 abrem
 *  iguais, só não aparecem nos menus — como no Notion, que vai até o 4) */
export const NIVEIS_TITULO = [1, 2, 3, 4] as const

/** palavras de busca de um título (sem acento: a pesquisa ignora acentos) */
export const buscaDoTitulo = (n: number, expansivel: boolean): string =>
  expansivel
    ? `titulo expansivel ${n} expansivel ${n} toggle heading ${n} th${n}`
    : `h${n} titulo ${n} heading ${n} cabecalho ${n}`

export const OPCOES_TIPO: OpcaoTipo[] = [
  { nome: 'Texto', type: 'paragraph', busca: 'paragrafo texto normal' },
  ...NIVEIS_TITULO.map((n) => ({
    nome: `Título ${n}`,
    type: 'heading',
    props: { level: n, isToggleable: false },
    busca: buscaDoTitulo(n, false)
  })),
  ...NIVEIS_TITULO.map((n) => ({
    nome: `Título expansível ${n}`,
    type: 'heading',
    props: { level: n, isToggleable: true },
    busca: buscaDoTitulo(n, true)
  })),
  { nome: 'Lista com marcadores', type: 'bulletListItem', busca: 'lista marcadores bolinhas' },
  { nome: 'Lista numerada', type: 'numberedListItem', busca: 'lista numerada numeros' },
  { nome: 'Lista de tarefas', type: 'checkListItem', busca: 'lista tarefas caixas checklist' },
  { nome: 'Lista expansível', type: 'toggleListItem', busca: 'lista expansivel toggle' },
  { nome: 'Citação', type: 'quote', busca: 'citacao' },
  // "Código" vem logo depois, à parte (converterEmCodigo.ts): ele junta vários blocos num só
  { nome: 'Destaque', type: 'callout', busca: 'destaque callout aviso nota dica' }
]

/** o bloco já é desse tipo (e nível)? Título sem "isToggleable" (páginas antigas) = não expansível */
export function ehDoTipo(o: OpcaoTipo, b: Bloco): boolean {
  return (
    b.type === o.type &&
    Object.entries(o.props ?? {}).every(([k, v]) =>
      typeof v === 'boolean' ? (b.props[k] ?? false) === v : b.props[k] === v
    )
  )
}

/** troca o tipo dos blocos; saindo de um bloco de código, as linhas viram quebras de linha.
 *  Imagem, tabela, divisor... (sem texto) ficam como estão. */
export function transformar(editor: Editor, blocos: Bloco[], o: OpcaoTipo): void {
  editor.focus()
  editor.transact(() => {
    for (const b of blocos) {
      if (textoDoBloco(b) === null) continue
      const props: Record<string, unknown> = { ...o.props }
      const mudanca: Record<string, unknown> = { type: o.type, props }
      if (b.type === 'codeBlock') mudanca.content = textoDoBloco(b) ?? ''
      editor.updateBlock(b, mudanca as PartialBlock<any, any, any>)
    }
  })
}

/* ---------- Cores ---------- */

export type TipoCor = 'textColor' | 'backgroundColor'
export const CORES = [
  'default',
  'gray',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink'
] as const

/** o bloco aceita esse tipo de cor? (imagem não tem cor de texto, divisor não tem nenhuma...) */
export const aceitaCor = (b: Bloco, tipo: TipoCor): boolean => tipo in (b.props ?? {})

/** pinta os blocos que aceitam essa cor (os outros ficam como estão), num passo do Ctrl+Z */
export function aplicarCor(editor: Editor, blocos: Bloco[], tipo: TipoCor, cor: string): void {
  editor.transact(() => {
    for (const b of blocos)
      if (aceitaCor(b, tipo)) editor.updateBlock(b, { props: { [tipo]: cor } } as any)
  })
}

/** opções de "Transformar em" que existem no schema, com o ícone que o BlockNote usa no
 *  menu de tipo */
export function opcoesComIcone(
  editor: Editor
): (OpcaoTipo & { Icone?: ReturnType<typeof blockTypeSelectItems>[number]['icon'] })[] {
  const padrao = blockTypeSelectItems(editor)
  return OPCOES_TIPO.filter((o) =>
    editorHasBlockWithType(
      editor,
      o.type,
      Object.fromEntries(
        Object.entries(o.props ?? {}).map(([k, v]) => [
          k,
          typeof v as 'boolean' | 'number' | 'string'
        ])
      )
    )
  ).map((o) => {
    const igual =
      padrao.find(
        (p) =>
          p.type === o.type &&
          Object.entries(o.props ?? {}).every(([k, v]) => (p.props?.[k] ?? false) === v)
      ) ??
      // título expansível 4 não tem ícone próprio no BlockNote: usa o do título do mesmo nível
      padrao.find((p) => p.type === o.type && p.props?.level === o.props?.level)
    // o Destaque é nosso: o BlockNote não tem ícone para ele
    return { ...o, Icone: igual?.icon ?? (o.type === 'callout' ? IconeDestaque : undefined) }
  })
}
