import { createElement } from 'react'
import { createExtension, insertOrUpdateBlockForSlashMenu } from '@blocknote/core'
import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import type { DefaultReactSuggestionItem } from '@blocknote/react'
import { NodeSelection } from 'prosemirror-state'
import { IconePagina } from './blocoPagina'
import { blocosEmOrdem, textoDoBloco } from './converterEmCodigo'
import {
  avisar,
  devolverNaOrigem,
  editorAberto,
  lugaresNoDoc,
  paginaDoEditor,
  TEMPO_DESFEITO,
  TEMPO_ERRO,
  TEMPO_MOVIDO
} from './moverBlocos'
import { atualizarBusca } from './busca'
import { gravarPaginaFechada, lerMaisRecente, motivoDoErro } from './salvamento'
import type { Documento } from './salvamento'
import {
  abrirPagina,
  criarSubpaginas,
  lerIndice,
  mandarParaLixeira,
  paginasDosBlocos,
  restaurarDaLixeira,
  salvarIndice
} from './subpaginas'
import { novoId } from './util'

/* =========================================================
   AÇÕES DO BLOCO "PÁGINA" (o bloco em si está em blocoPagina.tsx)
   - Menu "/" → "Página": cria uma subpágina da página atual (no fim dos filhos dela), põe o
     bloco no lugar e abre a subpágina com o cursor no título (como o Ctrl+N).
   - Transformar em → "Página": cada bloco de texto vira uma subpágina (o texto vira o título
     e os filhos do bloco viram o conteúdo). Segurança: primeiro grava as páginas novas e o
     índice; só depois troca os blocos, numa transação (um passo no Ctrl+Z).
   - Excluir um bloco "Página" (Del, ⠿, barra): a subpágina vai para a Lixeira (nunca é
     apagada de vez) e aparece o aviso "Página movida para a Lixeira — Desfazer". Só vai para
     a Lixeira a página que é FILHA desta (um link copiado para outra página só some o link)
     e que não tem outro bloco "Página" apontando para ela aqui.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/* ---------- menu "/" ---------- */

export function itemMenuPagina(editor: Editor, grupo?: string): DefaultReactSuggestionItem {
  return {
    key: 'pagina',
    title: 'Página',
    subtext: 'Subpágina dentro desta página',
    aliases: ['pagina', 'subpagina', 'pagina dentro', 'nova pagina', 'page', 'sub pagina'],
    group: grupo,
    icon: createElement(IconePagina, { size: 18 }),
    onItemClick: () => criarPeloMenu(editor)
  } as DefaultReactSuggestionItem
}

/** "/" → Página: subpágina nova no índice, bloco no lugar do "/", e abre a subpágina.
 *  O índice é gravado antes de abrir (a página atual é gravada ao fechar). */
function criarPeloMenu(editor: Editor): void {
  const pai = paginaDoEditor(editor)
  if (!pai || !lerIndice()?.paginas[pai]) return
  const id = novoId()
  criarSubpaginasNaMemoria(pai, [{ id, titulo: '' }])
  if (!lerIndice()?.paginas[id]) return
  editor.transact(() =>
    insertOrUpdateBlockForSlashMenu(editor, {
      type: 'pagina',
      props: { pagina: id }
    } as PartialBlock<any, any, any>)
  )
  // abre depois de gravar o índice (se falhar, a faixa vermelha avisa e tenta de novo sozinha)
  salvarIndice()
    .catch(() => {})
    .finally(() => abrirPagina(id))
}

/** põe as páginas novas no índice da memória (sem esperar gravar; a parte que muda o índice
 *  roda na hora, antes do primeiro await) */
function criarSubpaginasNaMemoria(pai: string, novas: { id: string; titulo: string }[]): void {
  criarSubpaginas(pai, novas, false).catch(() => {})
}

/* ---------- Transformar em → Página ---------- */

/** blocos que podem virar página: os de texto, sem os que já vão dentro de outro da lista */
function blocosParaPagina(blocos: Bloco[]): Bloco[] {
  const dentro = new Set<string>()
  for (const b of blocos) for (const f of blocosEmOrdem(b.children ?? [])) dentro.add(f.id)
  return blocos.filter(
    (b, i) =>
      !dentro.has(b.id) && blocos.findIndex((o) => o.id === b.id) === i && textoDoBloco(b) !== null
  )
}

/** a opção "Página" do Transformar em está disponível para esses blocos? */
export const podeVirarPagina = (blocos: Bloco[]): boolean => blocosParaPagina(blocos).length > 0

const copiar = <T>(x: T): T => JSON.parse(JSON.stringify(x))

/** troca, num documento (página fechada), cada bloco pelo bloco "Página" correspondente */
function trocarNoDoc(doc: Documento, troca: Map<string, string>): Documento {
  return doc.map((b) =>
    b.id && troca.has(b.id)
      ? { id: b.id, type: 'pagina', props: { pagina: troca.get(b.id)! }, children: [] }
      : b.children?.length
        ? { ...b, children: trocarNoDoc(b.children as Documento, troca) }
        : b
  ) as Documento
}

/** cada bloco de texto vira uma subpágina (título = texto, conteúdo = filhos do bloco) e, no
 *  lugar, fica o bloco "Página". Devolve true se trocou. */
export async function transformarEmPagina(editor: Editor, blocos: Bloco[]): Promise<boolean> {
  const pai = paginaDoEditor(editor)
  const alvos = blocosParaPagina(blocos)
  if (!pai || !alvos.length || !lerIndice()?.paginas[pai]) return false
  const novas = alvos.map((b) => ({
    id: novoId(),
    bloco: b.id,
    titulo: (textoDoBloco(b) ?? '').replace(/\s+/g, ' ').trim(),
    conteudo: copiar(b.children ?? []) as Documento
  }))

  // 1) grava as páginas novas (se uma falhar, nada muda nesta página)
  const gravadas: string[] = []
  try {
    for (const n of novas) {
      await gravarPaginaFechada(n.id, n.conteudo)
      atualizarBusca(n.id, n.conteudo)
      gravadas.push(n.id)
    }
  } catch (e) {
    for (const id of gravadas) void window.api.apagarPagina(id) // ainda não estão no índice
    avisar(
      {
        tipo: 'erro',
        texto: `Não foi possível criar a página (${motivoDoErro(e)}). Nada foi mudado.`
      },
      TEMPO_ERRO
    )
    return false
  }

  // 2) entrada no índice (filhas desta página, no fim) e grava o índice
  try {
    await criarSubpaginas(pai, novas)
  } catch (e) {
    // as páginas novas já estão no índice da memória (e ele tenta gravar de novo sozinho):
    // os blocos ficam como estão, o conteúdo existe nas duas partes (nunca some)
    avisar(
      {
        tipo: 'erro',
        texto: `A página foi criada, mas o índice não foi salvo (${motivoDoErro(e)}). Os blocos continuam aqui.`
      },
      TEMPO_ERRO
    )
    return false
  }

  // 3) só agora troca os blocos (numa transação = um passo no Ctrl+Z)
  const troca = new Map(novas.map((n) => [n.bloco, n.id]))
  const aberto = editorAberto(pai)
  if (aberto === editor) {
    editor.transact(() => {
      for (const n of novas) {
        if (!editor.getBlock(n.bloco)) continue
        editor.replaceBlocks(
          [n.bloco],
          [{ id: n.bloco, type: 'pagina', props: { pagina: n.id } } as PartialBlock<any, any, any>]
        )
      }
    })
  } else {
    // a página foi fechada durante a gravação: troca no arquivo dela
    const doc = await lerMaisRecente(pai)
    if (doc) {
      const novo = trocarNoDoc(doc, troca)
      await gravarPaginaFechada(pai, novo).catch(() => {})
      atualizarBusca(pai, novo)
    }
  }
  return true
}

/* ---------- Excluir: subpágina vai para a Lixeira, com "Desfazer" ---------- */

/** exclui os blocos (um passo no Ctrl+Z). Blocos "Página" (ou com blocos "Página" dentro)
 *  mandam a subpágina para a Lixeira e mostram o aviso com "Desfazer". */
export function excluirBlocosEPaginas(editor: Editor, blocos: Bloco[]): void {
  if (!blocos.length) return
  const pagina = paginaDoEditor(editor)
  const view = editor.prosemirrorView
  // blocos "Página" que saem (inclusive dentro de outros) e o lugar de cada um
  const blocosPagina = blocosEmOrdem(blocos).filter((b) => b.type === 'pagina')
  const docAntes = view?.state.doc
  const lugares = blocosPagina.length
    ? lugaresNoDoc(
        editor.document as unknown as Documento,
        blocosPagina.map((b) => b.id)
      )
    : []
  const copias = new Map(blocosPagina.map((b) => [b.id, copiar(b) as unknown as Documento[number]]))

  editor.transact(() => editor.removeBlocks(blocos))
  if (!pagina || !blocosPagina.length) return

  // vão para a Lixeira: filhas desta página, fora da Lixeira, sem outro link aqui
  const indice = lerIndice()
  const restam = new Set(paginasDosBlocos(editor.document))
  const ids = paginasDosBlocos(blocosPagina).filter((id) => {
    const p = indice?.paginas[id]
    return !!p && p.pai === pagina && !p.lixeira && !restam.has(id)
  })
  if (!ids.length) return
  mandarParaLixeira(ids)

  const docDepois = view?.state.doc
  const itens = lugares
    .filter((l) => ids.includes(String((copias.get(l.id)?.props as any)?.pagina)))
    .map((l) => ({ idDestino: l.id, lugar: l, bloco: copias.get(l.id)! }))

  avisar(
    {
      tipo: 'ok',
      texto:
        ids.length === 1
          ? 'Página movida para a Lixeira'
          : `${ids.length} páginas movidas para a Lixeira`,
      desfazer: {
        paginas: [pagina],
        executar: () => desfazerExclusao(pagina, ids, itens, docAntes, docDepois)
      }
    },
    TEMPO_MOVIDO
  )
}

/** Desfazer da exclusão: tira as páginas da Lixeira e devolve os blocos ao mesmo lugar.
 *  Se nada mudou na página desde a exclusão, é o próprio Ctrl+Z do editor (volta tudo como
 *  estava); senão os blocos "Página" voltam cada um ao seu lugar. */
async function desfazerExclusao(
  pagina: string,
  ids: string[],
  itens: {
    idDestino: string
    lugar: ReturnType<typeof lugaresNoDoc>[number]
    bloco: Documento[number]
  }[],
  docAntes: unknown,
  docDepois: unknown
): Promise<boolean> {
  const indice = lerIndice()
  restaurarDaLixeira(ids.filter((id) => indice?.paginas[id]?.lixeira))
  const ed = editorAberto(pagina)
  const view = ed?.prosemirrorView
  try {
    if (ed && view && view.state.doc === docDepois) {
      ed.undo()
      if (view.state.doc.eq(docAntes as typeof view.state.doc)) {
        avisar({ tipo: 'ok', texto: 'Exclusão desfeita' }, TEMPO_DESFEITO)
        return true
      }
      ed.redo() // o Ctrl+Z desfez outra coisa junto: volta e põe os blocos um a um
    }
    await devolverNaOrigem(pagina, itens)
  } catch (e) {
    avisar(
      {
        tipo: 'erro',
        texto: `As páginas saíram da Lixeira, mas o bloco não voltou (${motivoDoErro(e)}). Elas continuam em`,
        pagina
      },
      TEMPO_ERRO
    )
    return false
  }
  avisar({ tipo: 'ok', texto: 'Exclusão desfeita' }, TEMPO_DESFEITO)
  return true
}

/* ---------- teclado: Backspace/Del que apagariam um bloco "Página" ---------- */

/** bloco "Página" que esta tecla apagaria (null = a tecla segue normal):
 *  - o bloco "Página" selecionado (NodeSelection);
 *  - Backspace no começo de uma linha com texto logo abaixo de um bloco "Página" (o BlockNote
 *    apagaria o bloco de cima numa tecla só);
 *  - Del no fim de uma linha com texto (sem filhos) logo acima de um bloco "Página". */
function paginaApagadaPelaTecla(editor: Editor, e: KeyboardEvent): Bloco | null {
  if (e.key !== 'Backspace' && e.key !== 'Delete') return null
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return null
  const view = editor.prosemirrorView
  if (!view) return null
  const sel = view.state.selection
  if (sel instanceof NodeSelection) {
    if (sel.node.type.name !== 'pagina') return null
    const $pos = view.state.doc.resolve(sel.from)
    const id = $pos.node($pos.depth)?.attrs?.id
    const b = id ? editor.getBlock(String(id)) : undefined
    return b?.type === 'pagina' ? b : null
  }
  if (!sel.empty || !sel.$from.parent.isTextblock || sel.$from.parent.content.size === 0)
    return null
  const pos = editor.getTextCursorPosition()
  if (e.key === 'Backspace' && sel.$from.parentOffset === 0)
    return pos.prevBlock?.type === 'pagina' ? pos.prevBlock : null
  if (e.key === 'Delete' && sel.$from.parentOffset === sel.$from.parent.content.size)
    return !pos.block.children.length && pos.nextBlock?.type === 'pagina' ? pos.nextBlock : null
  return null
}

/** essas teclas excluem o bloco "Página" pelo mesmo caminho do menu (Lixeira + Desfazer).
 *  Escuta antes do ProseMirror (captura), como os atalhos de selecaoBlocos.ts. */
export const teclasBlocoPagina = createExtension(({ editor }: { editor: Editor }) => ({
  key: 'teclasBlocoPagina',
  mount: ({ dom, signal }: { dom: HTMLElement; signal: AbortSignal }) => {
    const teclar = (e: KeyboardEvent): void => {
      if (e.defaultPrevented) return
      const bloco = paginaApagadaPelaTecla(editor, e)
      if (!bloco) return
      e.preventDefault()
      e.stopPropagation()
      excluirBlocosEPaginas(editor, [bloco])
    }
    dom.addEventListener('keydown', teclar, { capture: true, signal })
  }
}))
