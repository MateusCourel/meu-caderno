import { useSyncExternalStore } from 'react'
import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { atualizarBusca } from './busca'
import {
  gravarPagina,
  gravarPaginaFechada,
  lerMaisRecente,
  motivoDoErro,
  pendentes
} from './salvamento'

/* =========================================================
   MOVER BLOCOS ENTRE PÁGINAS ("Mover para…" e recortar/colar entre páginas)
   Segurança dos dados, sempre nesta ordem:
   1) grava a página de DESTINO (a versão mais recente dela + os blocos no fim);
   2) só se essa gravação der certo, tira os blocos da página de ORIGEM — no editor, numa
      única transação, se ela estiver aberta; senão lendo a versão mais recente e gravando.
   Se o passo 1 falhar, nada é removido. Se o 2 falhar, os blocos ficam nas duas páginas
   (cópia a mais, nunca perda). Imagens e anexos ficam no cofre (compartilhados): os blocos
   levam só o endereço deles, então continuam funcionando na página nova.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>
/** documento como é gravado no arquivo da página (o mesmo tipo do salvamento.ts) */
type Doc = PartialBlock[]
/** documento de um editor, no formato do arquivo */
const documento = (e: Editor): Doc => e.document as unknown as Doc

/* ---------- loja simples (para o React acompanhar) ---------- */

function criarLoja<T>(inicial: T): {
  ler: () => T
  mudar: (v: T) => void
  assinar: (ouvinte: () => void) => () => void
} {
  let valor = inicial
  const ouvintes = new Set<() => void>()
  return {
    ler: () => valor,
    mudar: (v) => {
      valor = v
      for (const o of ouvintes) o()
    },
    assinar: (o) => {
      ouvintes.add(o)
      return () => ouvintes.delete(o)
    }
  }
}

/* ---------- editores abertos (um por página) ---------- */

const editores = new Map<string, Editor>()

/** o Editor da página avisa que abriu; devolve a função que avisa que fechou */
export function registrarEditor(pagina: string, editor: Editor): () => void {
  editores.set(pagina, editor)
  return () => {
    if (editores.get(pagina) === editor) editores.delete(pagina)
  }
}

/** id da página deste editor (null se ele não estiver aberto) */
export function paginaDoEditor(editor: Editor): string | null {
  for (const [pagina, e] of editores) if (e === editor) return pagina
  return null
}

/* ---------- ações do App (marcar a página como editada agora) ---------- */

let aoTocar: (id: string) => void = () => {}
export function configurarMover(op: { tocar: (id: string) => void }): void {
  aoTocar = op.tocar
}

/* ---------- aviso no canto ("Movido para … — Abrir") ---------- */

export interface AvisoMover {
  /** muda a cada aviso (para reiniciar o tempo de sumir) */
  n: number
  tipo: 'ok' | 'erro'
  texto: string
  /** página de destino (para o "Abrir" e o nome no aviso de sucesso) */
  destino?: string
}

const lojaAviso = criarLoja<AvisoMover | null>(null)
let nAviso = 0
let timerAviso: number | undefined

function avisar(a: Omit<AvisoMover, 'n'>): void {
  window.clearTimeout(timerAviso)
  lojaAviso.mudar({ ...a, n: ++nAviso })
  timerAviso = window.setTimeout(() => lojaAviso.mudar(null), a.tipo === 'ok' ? 5000 : 10000)
}
export const fecharAviso = (): void => {
  window.clearTimeout(timerAviso)
  lojaAviso.mudar(null)
}
export function useAvisoMover(): AvisoMover | null {
  return useSyncExternalStore(lojaAviso.assinar, lojaAviso.ler)
}

/* ---------- janelinha "Mover para…" ---------- */

export interface PedidoMover {
  origem: string
  ids: string[]
}

const lojaPedido = criarLoja<PedidoMover | null>(null)
export function useMoverPara(): PedidoMover | null {
  return useSyncExternalStore(lojaPedido.assinar, lojaPedido.ler)
}
/** fecha a janelinha e devolve o foco ao editor da página de origem */
export function fecharMoverPara(): void {
  const pedido = lojaPedido.ler()
  lojaPedido.mudar(null)
  const editor = pedido && editores.get(pedido.origem)
  if (editor) window.setTimeout(() => editor.prosemirrorView?.focus(), 0)
}

/** abre a janelinha "Mover para…" para esses blocos da página deste editor */
export function pedirMoverPara(editor: Editor, blocos: Bloco[]): void {
  const origem = paginaDoEditor(editor)
  const ids = semDescendentes(blocos).map((b) => b.id)
  if (!origem || !ids.length) return
  lojaPedido.mudar({ origem, ids })
}

/* ---------- blocos ---------- */

/** tira da lista os blocos que já vão dentro de outro da lista (o pai leva os filhos) */
function semDescendentes(blocos: Bloco[]): Bloco[] {
  const dentro = new Set<string>()
  const marcar = (b: Bloco): void => {
    for (const f of b.children ?? []) {
      dentro.add(f.id)
      marcar(f)
    }
  }
  blocos.forEach(marcar)
  return blocos.filter((b, i) => !dentro.has(b.id) && blocos.findIndex((o) => o.id === b.id) === i)
}

/** cópia simples (JSON) dos blocos, com filhos, tipo, propriedades e ids */
const copiar = (blocos: Bloco[]): Doc => JSON.parse(JSON.stringify(blocos))

/** documento sem os blocos com esses ids (em qualquer nível) */
function semOsBlocos(doc: Doc, ids: Set<string>): Doc {
  return doc
    .filter((b) => !(b.id && ids.has(b.id)))
    .map((b) => (b.children?.length ? { ...b, children: semOsBlocos(b.children, ids) } : b))
}

/** algum bloco com esses ids no documento? */
function temAlgum(doc: Doc, ids: Set<string>): boolean {
  return doc.some((b) => (b.id && ids.has(b.id)) || temAlgum(b.children ?? [], ids))
}

/** passo 1: põe os blocos no FIM da página e grava. Lança o erro se não gravar. */
async function gravarNoFim(destino: string, blocos: Doc): Promise<void> {
  const aberto = editores.get(destino)
  if (aberto) {
    // (raro) a página de destino está aberta: insere no editor e grava o documento dele
    const ultimo = aberto.document.at(-1)
    aberto.transact(() => {
      if (ultimo) aberto.insertBlocks(blocos, ultimo, 'after')
      else aberto.replaceBlocks(aberto.document, blocos)
    })
    const doc = documento(aberto)
    await gravarPagina(destino, doc)
    atualizarBusca(destino, doc)
  } else {
    const doc = [...((await lerMaisRecente(destino)) ?? []), ...blocos]
    await gravarPaginaFechada(destino, doc)
    atualizarBusca(destino, doc)
  }
  aoTocar(destino)
}

/** passo 2: tira os blocos da página de origem (com os filhos). Lança o erro se não gravar. */
async function tirarDaOrigem(origem: string, ids: string[]): Promise<void> {
  const conjunto = new Set(ids)
  const aberto = editores.get(origem)
  if (aberto) {
    const existentes = ids.filter((id) => aberto.getBlock(id))
    if (!existentes.length) return
    // página inteira saindo: deixa um parágrafo vazio (a página não pode ficar sem blocos)
    const sobra = semOsBlocos(documento(aberto), conjunto)
    aberto.transact(() => {
      if (!sobra.length) aberto.insertBlocks([{ type: 'paragraph' }], existentes[0], 'before')
      aberto.removeBlocks(existentes)
    })
    atualizarBusca(origem, aberto.document)
    // grava logo (se falhar, a faixa vermelha avisa e o editor tenta de novo sozinho)
    pendentes
      .get(origem)?.()
      .catch(() => {})
  } else {
    const doc = await lerMaisRecente(origem)
    if (!doc || !temAlgum(doc, conjunto)) return // página apagada ou blocos já não estão lá
    const novo = semOsBlocos(doc, conjunto)
    await gravarPaginaFechada(origem, novo)
    atualizarBusca(origem, novo)
  }
  aoTocar(origem)
}

/** move os blocos (já copiados) e mostra o aviso. Devolve true se moveu. */
async function moverComSeguranca(
  origem: string,
  ids: string[],
  destino: string,
  gravarDestino: () => Promise<void>
): Promise<boolean> {
  try {
    await gravarDestino()
  } catch (e) {
    avisar({
      tipo: 'erro',
      texto: `Não foi possível mover: a página de destino não foi salva (${motivoDoErro(e)}). Nada foi removido da página de origem.`
    })
    return false
  }
  try {
    await tirarDaOrigem(origem, ids)
  } catch (e) {
    avisar({
      tipo: 'erro',
      destino,
      texto: `Os blocos foram copiados, mas não consegui tirá-los da página de origem (${motivoDoErro(e)}). Eles ficaram nas duas páginas.`
    })
    return false
  }
  avisar({ tipo: 'ok', destino, texto: 'Movido para' })
  return true
}

/** "Mover para…": leva os blocos do pedido para o FIM da página de destino */
export async function moverPara(pedido: PedidoMover, destino: string): Promise<boolean> {
  if (destino === pedido.origem) return false
  const editor = editores.get(pedido.origem)
  if (!editor) return false
  // pega os blocos AGORA (como estão no editor), na ordem do documento
  const blocos = semDescendentes(
    pedido.ids.map((id) => editor.getBlock(id)).filter((b): b is Bloco => !!b)
  )
  if (!blocos.length) return false
  const copia = copiar(blocos)
  return moverComSeguranca(
    pedido.origem,
    blocos.map((b) => b.id),
    destino,
    () => gravarNoFim(destino, copia)
  )
}

/* ---------- recortar numa página e colar em OUTRA (mover de verdade) ---------- */

/** blocos recortados (Ctrl+X), guardados fora do editor para sobreviver à troca de página */
export interface RecorteGlobal {
  origem: string
  ids: string[]
  html: string
  texto: string
}

let recorte: RecorteGlobal | null = null
export const recorteEntrePaginas = (): RecorteGlobal | null => recorte
export function guardarRecorte(r: RecorteGlobal | null): void {
  recorte = r
}

/** depois de colar numa página o que foi recortado em outra: grava esta página (destino) e,
 *  só se der certo, tira os originais da página de origem */
export async function concluirColarEntrePaginas(
  editor: Editor,
  r: RecorteGlobal
): Promise<boolean> {
  const destino = paginaDoEditor(editor)
  if (recorte === r) recorte = null // já usado: um segundo Ctrl+V cola só uma cópia
  if (!destino) return false
  return moverComSeguranca(r.origem, r.ids, destino, async () => {
    const doc = documento(editor)
    await gravarPagina(destino, doc)
    atualizarBusca(destino, doc)
    aoTocar(destino)
  })
}
