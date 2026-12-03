import { createElement } from 'react'
import { createExtension, insertOrUpdateBlockForSlashMenu, nodeToBlock } from '@blocknote/core'
import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import type { DefaultReactSuggestionItem } from '@blocknote/react'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { Transaction } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { closeHistory } from '@tiptap/pm/history'
import { Mapping } from '@tiptap/pm/transform'
import type { Step } from '@tiptap/pm/transform'
import { IconePagina } from './blocoPagina'
import { blocosEmOrdem, textoDoBloco } from './converterEmCodigo'
import {
  avisar,
  avisarRecorte,
  blocosDoTrecho,
  devolverNaOrigem,
  editorAberto,
  esquecerAvisoDaLixeira,
  guardarRecorteDeTexto,
  lugaresNoDoc,
  moverColadoDeTexto,
  moverTrechoColado,
  paginaDoEditor,
  recorteDeTextoAtual,
  TEMPO_DESFEITO,
  TEMPO_ERRO,
  TEMPO_MOVIDO,
  tirarDoRecorteDeTexto
} from './moverBlocos'
import type { Ancora, TrechoDeTexto } from './moverBlocos'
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
   - Tirar um bloco "Página" da página (Del, ⠿, barra, marcar texto por cima e apagar...):
     a subpágina vai para a Lixeira (nunca é apagada de vez) e aparece o aviso
     "Página movida para a Lixeira — Desfazer" (o vigia, no fim do arquivo). Só vai para a
     Lixeira a página que é FILHA desta (um link copiado para outra página só some o link)
     e que não tem outro bloco "Página" apontando para ela aqui.
   - Recortar (Ctrl+X) não manda para a Lixeira: a subpágina fica "recortada" até colar
     (mesma página: só volta; outra página: muda de pai) ou cancelar (Esc: o recortado volta ao
     lugar; outro copiar/recortar ou fechar o app: vai para a Lixeira).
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
  /** a subpágina do bloco */
  pagina: string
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
   por cima e apagar ou digitar...) passa por aqui: se a subpágina é filha desta página e não
   sobrou outro link para ela aqui, vai para a Lixeira com o aviso
   "Página movida para a Lixeira — Desfazer".
   RECORTAR (Ctrl+X de texto que pega o bloco): a subpágina NÃO vai para a Lixeira; fica
   "recortada" (marcada na barra lateral, aviso "Página recortada — cole para mover"), como no
   Explorador do Windows. Colar nesta página (ou Ctrl+Z) tira a marca; colar em outra página
   a move para lá; o Esc devolve o recortado ao lugar (devolverRecorte); outro copiar/recortar
   ou fechar o app a manda para a Lixeira (moverBlocos.ts, "subpágina recortada com o TEXTO").
   Não contam: mover/desfazer/colar de outra página (não entram no Ctrl+Z), o próprio Ctrl+Z /
   Ctrl+Y e o carregar da página.
   Colar de volta NESTA página o link de uma subpágina que foi assim para a Lixeira a tira da
   Lixeira. */

/** páginas que o vigia mandou para a Lixeira (só elas voltam ao colar o link de volta) */
const mandadasPeloVigia = new Set<string>()

/** true só durante o evento "cut" (recortar do navegador) num editor: o BlockNote apaga a
 *  seleção nesse evento, sem marcar a transação */
let recortando = false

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
          pagina: String(conteudo.attrs.pagina),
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

/** transação de colar (Ctrl+V, menu do botão direito) */
const ehColar = (tr: Transaction): boolean =>
  !!tr.getMeta('paste') || tr.getMeta('uiEvent') === 'paste'

/** blocos "Página" que saíram numa ação (para a Lixeira ou recortados) */
interface Saida {
  pagina: string
  ids: string[]
  itens: ItemVolta[]
  docAntes: NoPM
  /** recorte de texto que só apagou, num passo: o trecho e de onde saiu (colar em outra página) */
  trecho?: TrechoDeTexto
}

/** o trecho que um recorte (um passo que só apaga) tirou do documento e de onde ele saiu
 *  (por id de bloco, para achar o lugar de novo mesmo depois de outras mudanças) */
function trechoDoRecorte(tr: Transaction): TrechoDeTexto | undefined {
  if (tr.steps.length !== 1) return undefined
  const passo = tr.steps[0] as unknown as { from?: number; to?: number; slice?: { size: number } }
  if (typeof passo.from !== 'number' || typeof passo.to !== 'number' || passo.slice?.size !== 0)
    return undefined
  const antes = tr.docs[0]
  const $p = tr.doc.resolve(passo.from)
  const idDe = (d: number): string | null => {
    const no = d >= 0 ? $p.node(d) : null
    return no && no.type.isInGroup('bnBlock') ? String(no.attrs.id) : null
  }
  let ancora: Ancora
  let pai: string | null
  let anterior: string | null
  if ($p.parent.isTextblock) {
    const id = idDe($p.depth - 1)
    if (!id) return undefined
    ancora = {
      tipo: 'texto',
      id,
      dentro: $p.parentOffset,
      prefixo: $p.parent.textBetween(0, $p.parentOffset, '', '\ufffc')
    }
    pai = idDe($p.depth - 3)
    anterior = id
  } else {
    const antesId = $p.nodeBefore?.type.isInGroup('bnBlock') ? String($p.nodeBefore.attrs.id) : null
    const depoisId = $p.nodeAfter?.type.isInGroup('bnBlock') ? String($p.nodeAfter.attrs.id) : null
    ancora = { tipo: 'entre', antes: antesId, depois: depoisId }
    pai = idDe($p.depth - 1)
    anterior = antesId
  }
  return {
    slice: antes.slice(passo.from, passo.to).toJSON(),
    ancora,
    lugar: { id: '', pai, anterior }
  }
}

/** junta o que saiu agora ao que já tinha saído na mesma ação */
const juntar = (atual: Saida | null, nova: Saida): Saida =>
  atual && atual.pagina === nova.pagina
    ? { ...atual, ids: [...atual.ids, ...nova.ids], itens: [...atual.itens, ...nova.itens] }
    : nova

/** manda as subpáginas para a Lixeira, com o aviso "Página movida para a Lixeira — Desfazer".
 *  O Desfazer volta o documento a `docAntes` (se nada mudou depois de `docDepois`) ou põe os
 *  blocos "Página" de volta no lugar. Só vai quem ainda é filha da página e não está lá. */
function lixeiraComAviso(s: Saida, docDepois: NoPM): void {
  const indice = lerIndice()
  const ids = s.ids.filter((id) => {
    const p = indice?.paginas[id]
    return !!p && p.pai === s.pagina && !p.lixeira
  })
  if (!ids.length) return
  const itens = s.itens.filter((it) => ids.includes(it.pagina))
  mandarParaLixeira(ids)
  for (const id of ids) mandadasPeloVigia.add(id)
  avisar(
    {
      tipo: 'ok',
      texto:
        ids.length === 1
          ? 'Página movida para a Lixeira'
          : `${ids.length} páginas movidas para a Lixeira`,
      desfazer: {
        paginas: [s.pagina],
        lixeira: ids,
        executar: () => desfazerExclusao(s.pagina, ids, itens, s.docAntes, docDepois)
      }
    },
    TEMPO_MOVIDO
  )
}

/** Esc no recorte de texto: devolve o recortado ao lugar, sem Lixeira.
 *  1) nada mudou na página desde o recorte: o próprio desfazer do editor (volta exatamente);
 *  2) mudou, mas a página do recorte continua aberta: põe de volta o trecho recortado (texto e
 *     blocos "Página", com os mesmos ids) no lugar correspondente de agora (`restaurarTexto`);
 *  3) não deu (outra página aberta, o lugar sumiu...): os blocos "Página" voltam ao lugar
 *     guardado pelo caminho seguro (editor aberto ou arquivo da página fechada).
 *  Se nem isso der, as subpáginas vão para a Lixeira (nunca ficam sem link). */
async function devolverRecorte(
  s: Saida,
  ids: string[],
  docDepois: NoPM,
  restaurarTexto: () => boolean
): Promise<void> {
  const itens = s.itens.filter((it) => ids.includes(it.pagina))
  try {
    const ed = editorAberto(s.pagina)
    const view = ed?.prosemirrorView
    if (ed && view && view.state.doc === docDepois) {
      ed.undo()
      if (view.state.doc.eq(s.docAntes)) return
      ed.redo() // o desfazer voltou outra coisa junto: segue pelos outros caminhos
    }
    if (ed && view && restaurarTexto()) {
      const aqui = paginasNoDoc(view.state.doc)
      if (ids.every((id) => aqui.has(id))) return
    }
    await devolverNaOrigem(s.pagina, itens) // não duplica o que já voltou
  } catch (e) {
    console.error('recorte não voltou', e)
    lixeiraComAviso({ ...s, ids }, docDepois)
  }
}

/** o passo que desfaz o recorte (o trecho de volta) e as mudanças feitas depois dele */
interface TrechoRecortado {
  tr: Transaction
  inverso: Step
  mapa: Mapping
}

function pluginVigia(editor: Editor): Plugin {
  let removidas: Saida | null = null
  let recortadas: Saida | null = null
  /** subpáginas que estavam na Lixeira (pelo vigia) e voltaram coladas nesta página */
  let coladas: string[] = []
  /** subpáginas recortadas com o texto em OUTRA página e coladas nesta */
  let deOutra: string[] = []
  /** o último recorte de texto feito neste editor, para o Esc pôr o trecho de volta */
  let trecho: TrechoRecortado | null = null
  // a chave do plugin de histórico (Ctrl+Z) do BlockNote: as transações dele têm essa marca
  const chaveHistorico = (): PluginKey | undefined =>
    (editor.getExtension('history') as unknown as { prosemirrorPlugins?: Plugin[] } | undefined)
      ?.prosemirrorPlugins?.[0]?.spec.key

  return new Plugin({
    key: new PluginKey('vigiaBlocoPagina'),
    // olha cada transação ANTES de aplicar (para separar o passo no Ctrl+Z); as ações (Lixeira,
    // marca, aviso) ficam para depois que o editor já mudou (view.update)
    filterTransaction: (tr) => {
      if (!tr.docChanged) return true
      const pagina = paginaDoEditor(editor)
      const indice = lerIndice()
      if (!pagina || !indice) return true

      // colar aqui subpáginas recortadas com o texto em OUTRA página: vão ser movidas para cá.
      // Esse colar não entra no Ctrl+Z (o "Desfazer" é o do aviso "Movido para…", como no
      // colar dos ⠿ entre páginas)
      const rt = recorteDeTextoAtual()
      if (rt && rt.origem !== pagina && ehColar(tr) && !ignorar(tr, chaveHistorico())) {
        const vindas = [...paginasNosTrechos(tr, 'entrou')].filter((id) => rt.ids.includes(id))
        if (vindas.length) {
          deOutra.push(...vindas)
          tr.setMeta('addToHistory', false)
          return true
        }
      }

      if (ignorar(tr, chaveHistorico())) return true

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
          const nova = {
            pagina,
            ids,
            itens: blocosDasPaginas(tr.before, new Set(ids)),
            docAntes: tr.before
          }
          if (recortando) {
            // um recorte é um passo só (apagar a seleção): guarda o inverso (o trecho de volta)
            trecho =
              tr.steps.length === 1 && !recortadas
                ? { tr, inverso: tr.steps[0].invert(tr.docs[0]), mapa: new Mapping() }
                : null
            recortadas = recortadas
              ? juntar(recortadas, nova) // mais de um passo: sem trecho exato
              : { ...nova, trecho: trechoDoRecorte(tr) }
          } else removidas = juntar(removidas, nova)
        }
      }

      if (ehColar(tr)) {
        for (const id of paginasNosTrechos(tr, 'entrou')) {
          const p = indice.paginas[id]
          if (mandadasPeloVigia.has(id) && p?.lixeira && p.pai === pagina) coladas.push(id)
        }
      }
      return true
    },
    // mudanças depois do recorte: o trecho, se voltar, vai para o lugar correspondente
    appendTransaction: (trs) => {
      if (trecho) for (const t of trs) if (t !== trecho.tr) trecho.mapa.appendMapping(t.mapping)
      return null
    },
    view: () => ({
      update: (view, anterior) => {
        if (coladas.length) {
          const ids = coladas
          coladas = []
          for (const id of ids) mandadasPeloVigia.delete(id)
          restaurarDaLixeira(ids)
          esquecerAvisoDaLixeira(ids)
        }
        if (deOutra.length) {
          const ids = deOutra
          deOutra = []
          const rt = recorteDeTextoAtual()
          if (rt) {
            tirarDoRecorteDeTexto(ids)
            const itens = blocosDasPaginas(view.state.doc, new Set(ids)).filter(
              (it, i, todos) => todos.findIndex((o) => o.pagina === it.pagina) === i
            )
            void moverColadoDeTexto(editor, rt, itens)
          }
        }
        if (removidas) {
          const r = removidas
          removidas = null
          lixeiraComAviso(r, view.state.doc)
        }
        if (recortadas) {
          // recortou: marca (sem Lixeira); cancelar o recorte manda para a Lixeira
          const r = recortadas
          recortadas = null
          const docDepois = view.state.doc
          const lugares = new Map(r.itens.map((it) => [it.pagina, it.lugar]))
          const meu = trecho
          // põe o trecho recortado de volta, no lugar correspondente de agora (fora do Ctrl+Z)
          const restaurarTexto = (): boolean => {
            const v = editor.prosemirrorView
            if (!meu || trecho !== meu || !v || editorAberto(r.pagina) !== editor) return false
            trecho = null
            const passo = meu.inverso.map(meu.mapa)
            if (!passo) return false
            const tr = v.state.tr
            if (tr.maybeStep(passo).failed) return false
            v.dispatch(tr.setMeta('addToHistory', false))
            return true
          }
          guardarRecorteDeTexto({
            origem: r.pagina,
            ids: r.ids,
            lugares,
            paraLixeira: (ids) => lixeiraComAviso({ ...r, ids }, docDepois),
            devolver: (ids) => void devolverRecorte(r, ids, docDepois, restaurarTexto),
            trecho: r.trecho
          })
          avisarRecorte(r.ids.length)
        }
        // o link de uma subpágina recortada voltou a esta página (colou aqui, Ctrl+Z): a marca sai
        const rt = recorteDeTextoAtual()
        if (rt && view.state.doc !== anterior.doc && rt.origem === paginaDoEditor(editor)) {
          const aqui = paginasNoDoc(view.state.doc)
          const voltaram = rt.ids.filter((id) => aqui.has(id))
          if (voltaram.length) tirarDoRecorteDeTexto(voltaram)
        }
      }
    })
  })
}

/** extensão do editor: o vigia dos blocos "Página" */
export const vigiaBlocoPagina = createExtension(({ editor }: { editor: Editor }) => ({
  key: 'vigiaBlocoPagina',
  prosemirrorPlugins: [pluginVigia(editor)],
  mount: ({ dom, signal }: { dom: HTMLElement; signal: AbortSignal }) => {
    // o recortar do navegador (Ctrl+X, botão direito): o BlockNote apaga a seleção durante este
    // evento. Em captura, roda antes dele.
    dom.addEventListener(
      'cut',
      () => {
        recortando = true
        window.setTimeout(() => (recortando = false), 0)
      },
      { capture: true, signal }
    )
    // depois do BlockNote escrever na área de transferência: guarda o que foi para lá, para
    // reconhecer o colar deste recorte em outra página
    dom.addEventListener(
      'cut',
      (e) => {
        const rt = recorteDeTextoAtual()
        if (!rt || rt.dados || rt.origem !== paginaDoEditor(editor) || !e.clipboardData) return
        rt.dados = {
          html: e.clipboardData.getData('blocknote/html'),
          texto: e.clipboardData.getData('text/plain')
        }
      },
      { signal }
    )
    // colar em OUTRA página um trecho recortado com o texto (com blocos "Página"): os blocos do
    // trecho entram inteiros, e o movimento todo pode ser desfeito (moverBlocos.ts)
    dom.addEventListener('paste', (e) => colarTrecho(editor, e), { capture: true, signal })
  }
}))

/** compara dados da área de transferência sem ligar para \r\n (o Windows pode trocar) */
const normalizar = (t: string | undefined): string => (t ?? '').replace(/\r\n?/g, '\n').trim()

function colarTrecho(editor: Editor, e: ClipboardEvent): void {
  const rt = recorteDeTextoAtual()
  const pagina = paginaDoEditor(editor)
  if (!rt?.trecho || !rt.dados || !pagina || rt.origem === pagina) return
  const d = e.clipboardData
  const igual = rt.dados.html
    ? normalizar(d?.getData('blocknote/html')) === normalizar(rt.dados.html)
    : normalizar(d?.getData('text/plain')) === normalizar(rt.dados.texto)
  if (!igual) return // a área de transferência mudou: colar normal
  const view = editor.prosemirrorView
  if (!view || view.state.selection.$from.parent.type.spec.code) return // em código: só o texto
  let blocos: Bloco[]
  try {
    blocos = blocosDoTrecho(editor, rt.trecho)
  } catch {
    return // não deu para ler o trecho: segue o colar normal
  }
  if (!blocos.length) return
  e.preventDefault()
  e.stopImmediatePropagation()
  // os blocos entram inteiros depois do bloco do cursor (ou no lugar dele, se estiver vazio).
  // Fora do Ctrl+Z: o "Desfazer" é o do aviso "Movido para…"
  const atual = editor.getTextCursorPosition().block
  const vazio =
    atual.type === 'paragraph' &&
    !(atual.children ?? []).length &&
    (!Array.isArray(atual.content) || !atual.content.length)
  let inseridos: Bloco[] = []
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    inseridos = vazio
      ? editor.replaceBlocks([atual], blocos).insertedBlocks
      : editor.insertBlocks(blocos, atual, 'after')
  })
  const ultimo = inseridos.at(-1)
  try {
    if (ultimo && Array.isArray(ultimo.content)) editor.setTextCursorPosition(ultimo, 'end')
  } catch {
    /* o cursor fica onde estava */
  }
  void moverTrechoColado(
    editor,
    rt,
    inseridos.map((b) => b.id)
  )
}
