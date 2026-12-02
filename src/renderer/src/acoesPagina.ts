import { createElement } from 'react'
import { createExtension, insertOrUpdateBlockForSlashMenu, nodeToBlock } from '@blocknote/core'
import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import type { DefaultReactSuggestionItem } from '@blocknote/react'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { Transaction } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { closeHistory } from '@tiptap/pm/history'
import { IconePagina } from './blocoPagina'
import { blocosEmOrdem, textoDoBloco } from './converterEmCodigo'
import {
  avisar,
  devolverNaOrigem,
  editorAberto,
  esquecerAvisoDaLixeira,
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
   - Tirar um bloco "Página" da página (Del, ⠿, barra, marcar texto por cima e apagar,
     recortar...): a subpágina vai para a Lixeira (nunca é apagada de vez) e aparece o aviso
     "Página movida para a Lixeira — Desfazer" (o vigia, no fim do arquivo). Só vai para a
     Lixeira a página que é FILHA desta (um link copiado para outra página só some o link)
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

/** exclui os blocos (um passo no Ctrl+Z). Os blocos "Página" que saem são vistos pelo vigia
 *  (abaixo), que manda as subpáginas para a Lixeira e mostra o aviso com "Desfazer". */
export function excluirBlocosEPaginas(editor: Editor, blocos: Bloco[]): void {
  if (!blocos.length) return
  editor.transact(() => editor.removeBlocks(blocos))
}

type Lugar = ReturnType<typeof lugaresNoDoc>[number]
/** bloco "Página" que saiu: id, lugar (pai e irmão anterior) e cópia, para pôr de volta */
interface ItemVolta {
  idDestino: string
  lugar: Lugar
  bloco: Documento[number]
}

/** Desfazer da exclusão: tira as páginas da Lixeira e devolve os blocos ao mesmo lugar.
 *  Se nada mudou na página desde a exclusão, é o próprio Ctrl+Z do editor (volta tudo como
 *  estava, inclusive o texto apagado junto); senão os blocos "Página" voltam cada um ao seu
 *  lugar. */
async function desfazerExclusao(
  pagina: string,
  ids: string[],
  itens: ItemVolta[],
  docAntes: unknown,
  docDepois: unknown
): Promise<boolean> {
  const indice = lerIndice()
  restaurarDaLixeira(ids.filter((id) => indice?.paginas[id]?.lixeira))
  for (const id of ids) mandadasPeloVigia.delete(id)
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

/* ---------- vigia: blocos "Página" que somem numa ação do usuário ----------
   Qualquer jeito de tirar um bloco "Página" da página (⠿, barra, Del/Backspace, marcar texto
   por cima e apagar ou digitar, recortar com Ctrl+X...) passa por aqui: se a subpágina é filha
   desta página e não sobrou outro link para ela aqui, vai para a Lixeira com o aviso
   "Página movida para a Lixeira — Desfazer".
   Não contam: mover/desfazer/colar de outra página (não entram no Ctrl+Z), o próprio Ctrl+Z /
   Ctrl+Y e o carregar da página.
   Colar de volta NESTA página o link de uma subpágina que foi assim para a Lixeira (recortar e
   colar) a tira da Lixeira. */

/** páginas que o vigia mandou para a Lixeira (só elas voltam ao colar o link de volta) */
const mandadasPeloVigia = new Set<string>()

/** ids das páginas dos blocos "Página" do documento */
function paginasNoDoc(doc: NoPM): Set<string> {
  const ids = new Set<string>()
  doc.descendants((no) => {
    if (no.type.name === 'pagina' && no.attrs.pagina) ids.add(String(no.attrs.pagina))
    return !no.isTextblock && !no.isAtom
  })
  return ids
}

/** páginas dos blocos "Página" nos trechos que a transação mudou: 'saiu' = o que estava nos
 *  trechos substituídos (antes de cada passo), 'entrou' = o que está nos trechos novos */
function paginasNosTrechos(tr: Transaction, lado: 'saiu' | 'entrou'): Set<string> {
  const ids = new Set<string>()
  tr.steps.forEach((passo, i) => {
    const doc = lado === 'saiu' ? tr.docs[i] : (tr.docs[i + 1] ?? tr.doc)
    passo.getMap().forEach((de, ate, deNovo, ateNovo) => {
      const [a, b] = lado === 'saiu' ? [de, ate] : [deNovo, ateNovo]
      if (b <= a) return
      doc.nodesBetween(a, b, (no) => {
        if (no.type.name === 'pagina' && no.attrs.pagina) ids.add(String(no.attrs.pagina))
        return !no.isTextblock
      })
    })
  })
  return ids
}

/** os blocos "Página" dessas páginas no documento, com o lugar e uma cópia de cada */
function blocosDasPaginas(doc: NoPM, ids: Set<string>): ItemVolta[] {
  const itens: ItemVolta[] = []
  const visitar = (lista: NoPM, pai: string | null): void => {
    let anterior: string | null = null
    lista.forEach((no) => {
      if (!no.type.isInGroup('bnBlock')) {
        visitar(no, pai)
        return
      }
      const id = String(no.attrs.id)
      const conteudo = no.firstChild
      if (conteudo?.type.name === 'pagina' && ids.has(String(conteudo.attrs.pagina)))
        itens.push({
          idDestino: id,
          lugar: { id, pai, anterior },
          bloco: nodeToBlock(no, doc) as unknown as Documento[number]
        })
      no.forEach((g) => {
        if (!g.type.isInGroup('bnBlock') && !g.isTextblock && !g.isAtom) visitar(g, id)
      })
      anterior = id
    })
  }
  visitar(doc, null)
  return itens
}

/** transação que o vigia não olha: fora do Ctrl+Z (mover, desfazer do aviso, colar de outra
 *  página) ou o próprio Ctrl+Z / Ctrl+Y */
function ignorar(tr: Transaction, chaveHistorico: PluginKey | undefined): boolean {
  const raiz = (tr.getMeta('appendedTransaction') as Transaction | undefined) ?? tr
  return [tr, raiz].some(
    (t) => t.getMeta('addToHistory') === false || (!!chaveHistorico && !!t.getMeta(chaveHistorico))
  )
}

interface Removidas {
  pagina: string
  ids: string[]
  itens: ItemVolta[]
  docAntes: NoPM
}

function pluginVigia(editor: Editor): Plugin {
  let removidas: Removidas | null = null
  let coladas: string[] = []
  // a chave do plugin de histórico (Ctrl+Z) do BlockNote: as transações dele têm essa marca
  const chaveHistorico = (): PluginKey | undefined =>
    (editor.getExtension('history') as unknown as { prosemirrorPlugins?: Plugin[] } | undefined)
      ?.prosemirrorPlugins?.[0]?.spec.key

  return new Plugin({
    key: new PluginKey('vigiaBlocoPagina'),
    // olha cada transação ANTES de aplicar (para separar o passo no Ctrl+Z); as ações (Lixeira,
    // aviso) ficam para depois que o editor já mudou (view.update)
    filterTransaction: (tr) => {
      if (!tr.docChanged || ignorar(tr, chaveHistorico())) return true
      const pagina = paginaDoEditor(editor)
      const indice = lerIndice()
      if (!pagina || !indice) return true

      const saiu = paginasNosTrechos(tr, 'saiu')
      if (saiu.size) {
        const ficam = paginasNoDoc(tr.doc)
        const ids = [...saiu].filter((id) => {
          const p = indice.paginas[id]
          return !ficam.has(id) && !!p && p.pai === pagina && !p.lixeira
        })
        if (ids.length) {
          // um passo só no Ctrl+Z: o Desfazer volta exatamente o que esta ação mudou
          if (!tr.getMeta('appendedTransaction')) closeHistory(tr)
          const novos = blocosDasPaginas(tr.before, new Set(ids))
          removidas =
            removidas && removidas.pagina === pagina
              ? {
                  ...removidas,
                  ids: [...removidas.ids, ...ids],
                  itens: [...removidas.itens, ...novos]
                }
              : { pagina, ids, itens: novos, docAntes: tr.before }
        }
      }

      if (tr.getMeta('paste') || tr.getMeta('uiEvent') === 'paste') {
        for (const id of paginasNosTrechos(tr, 'entrou')) {
          const p = indice.paginas[id]
          if (mandadasPeloVigia.has(id) && p?.lixeira && p.pai === pagina) coladas.push(id)
        }
      }
      return true
    },
    view: () => ({
      update: (view) => {
        if (coladas.length) {
          const ids = coladas
          coladas = []
          for (const id of ids) mandadasPeloVigia.delete(id)
          restaurarDaLixeira(ids)
          esquecerAvisoDaLixeira(ids)
        }
        if (!removidas) return
        const r = removidas
        removidas = null
        mandarParaLixeira(r.ids)
        for (const id of r.ids) mandadasPeloVigia.add(id)
        const docDepois = view.state.doc
        avisar(
          {
            tipo: 'ok',
            texto:
              r.ids.length === 1
                ? 'Página movida para a Lixeira'
                : `${r.ids.length} páginas movidas para a Lixeira`,
            desfazer: {
              paginas: [r.pagina],
              lixeira: r.ids,
              executar: () => desfazerExclusao(r.pagina, r.ids, r.itens, r.docAntes, docDepois)
            }
          },
          TEMPO_MOVIDO
        )
      }
    })
  })
}

/** extensão do editor: o vigia dos blocos "Página" */
export const vigiaBlocoPagina = createExtension(({ editor }: { editor: Editor }) => ({
  key: 'vigiaBlocoPagina',
  prosemirrorPlugins: [pluginVigia(editor)]
}))
