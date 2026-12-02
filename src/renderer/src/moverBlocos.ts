import { useSyncExternalStore } from 'react'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import { atualizarBusca } from './busca'
import { gravarPagina, gravarPaginaFechada, lerMaisRecente, motivoDoErro } from './salvamento'
import type { Documento } from './salvamento'
import { devolverPaiDasSubpaginas, mudarPaiDasSubpaginas } from './subpaginas'
import type { PaiAnterior } from './subpaginas'

/* =========================================================
   MOVER BLOCOS ENTRE PÁGINAS ("Mover para…" e recortar/colar entre páginas)
   Segurança dos dados, sempre nesta ordem:
   1) grava a página de DESTINO (a versão mais recente dela + os blocos no fim);
   2) só se essa gravação der certo, tira os blocos da página de ORIGEM — no editor, numa
      única transação, se ela estiver aberta; senão lendo a versão mais recente e gravando.
   Se o passo 1 falhar, nada é removido. Se o 2 falhar, os blocos ficam nas duas páginas
   (cópia a mais, nunca perda). Imagens e anexos ficam no cofre (compartilhados): os blocos
   levam só o endereço deles, então continuam funcionando na página nova.

   DESFAZER (botão no aviso, ou Ctrl+Z na origem/destino enquanto o aviso está na tela):
   o contrário, na mesma ordem segura — grava a ORIGEM com os blocos de volta no lugar
   guardado e só então os tira do DESTINO. Só o último mover pode ser desfeito.
   Mudanças de um mover/desfazer feitas num editor aberto NÃO entram no Ctrl+Z dele
   (desfazer ali criaria uma cópia ou apagaria blocos que já estão na outra página).

   BLOCOS "PÁGINA" (subpáginas): depois de mover, a subpágina que era filha da origem passa a
   ser filha do destino no índice (subpaginas.ts); o Desfazer devolve as duas coisas.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>
/** documento como é gravado no arquivo da página (o mesmo tipo do salvamento.ts) */
type Doc = Documento
type BlocoDoc = Doc[number]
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

/** editor aberto dessa página (undefined se ela estiver fechada) */
export const editorAberto = (pagina: string): Editor | undefined => editores.get(pagina)

/** id da página deste editor (null se ele não estiver aberto) */
export function paginaDoEditor(editor: Editor): string | null {
  for (const [pagina, e] of editores) if (e === editor) return pagina
  return null
}

/** muda o documento de um editor aberto numa única transação que NÃO entra no Ctrl+Z */
function semHistorico(editor: Editor, mudar: () => void): void {
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false)
    mudar()
  })
}

/* ---------- ações do App (marcar a página como editada agora) ---------- */

let aoTocar: (id: string) => void = () => {}
export function configurarMover(op: { tocar: (id: string) => void }): void {
  aoTocar = op.tocar
}

/* ---------- o que é preciso para desfazer o último mover ---------- */

/** lugar de um bloco na página: bloco pai (null = nível principal) e irmão anterior
 *  (null = primeiro filho / primeiro da página) */
interface Lugar {
  id: string
  pai: string | null
  anterior: string | null
}

export interface Movimento {
  origem: string
  destino: string
  /** blocos de cima (os filhos vão junto), na ordem: id deles no destino + lugar na origem.
   *  No "Mover para…" o id é o mesmo nas duas páginas; no colar, o destino ganha ids novos. */
  itens: { idDestino: string; lugar?: Lugar }[]
  /** subpáginas (blocos "Página") que mudaram de pai junto com os blocos */
  paginas?: PaiAnterior[]
}

/** "Desfazer" de outra ação (ex.: excluir um bloco "Página" = subpágina na Lixeira) */
export interface DesfazerAviso {
  /** páginas em que o Ctrl+Z (com o aviso na tela) desfaz */
  paginas: string[]
  /** o Ctrl+Z desfaz também fora do editor (ex.: Lixeira pela barra lateral), mas nunca com
   *  o foco num campo de texto (busca, título, o próprio editor) */
  global?: boolean
  /** páginas que esta ação mandou para a Lixeira: se forem excluídas de vez ou restauradas
   *  por outro caminho, o aviso some (não há mais o que desfazer) */
  lixeira?: string[]
  /** desfaz; devolve true se deu certo (o próprio desfazer mostra o aviso de erro) */
  executar: () => Promise<boolean>
}

/* ---------- aviso no canto ("Movido para … — Desfazer · Abrir ×") ---------- */

export interface AvisoMover {
  /** muda a cada aviso */
  n: number
  tipo: 'ok' | 'erro'
  texto: string
  /** página cujo nome aparece logo depois do texto */
  pagina?: string
  /** texto depois do nome da página */
  depois?: string
  /** página do botão "Abrir" (só aparece se não for a aberta) */
  abrir?: string
  /** com isso, o aviso tem o botão "Desfazer" */
  movimento?: Movimento
  /** ou isso (o "Desfazer" de outra ação) */
  desfazer?: DesfazerAviso
}

const lojaAviso = criarLoja<AvisoMover | null>(null)
let nAviso = 0
// tempo do aviso: some sozinho; pausa com o mouse em cima; trocar de página não reinicia
let timerAviso: number | undefined
let restanteAviso = 0
let inicioAviso = 0
let pausado = false

function agendarFimDoAviso(ms: number): void {
  window.clearTimeout(timerAviso)
  restanteAviso = ms
  inicioAviso = performance.now()
  timerAviso = window.setTimeout(() => lojaAviso.mudar(null), ms)
}

export function avisar(a: Omit<AvisoMover, 'n'>, ms: number): void {
  pausado = false
  lojaAviso.mudar({ ...a, n: ++nAviso })
  agendarFimDoAviso(ms)
}

export function fecharAviso(): void {
  window.clearTimeout(timerAviso)
  pausado = false
  lojaAviso.mudar(null)
}
/** mouse em cima do aviso: o tempo para */
export function pausarAviso(): void {
  if (pausado || !lojaAviso.ler()) return
  pausado = true
  window.clearTimeout(timerAviso)
  restanteAviso = Math.max(0, restanteAviso - (performance.now() - inicioAviso))
}
/** mouse saiu: o tempo volta a correr de onde parou */
export function retomarAviso(): void {
  if (!pausado || !lojaAviso.ler()) return
  pausado = false
  agendarFimDoAviso(restanteAviso)
}
export function useAvisoMover(): AvisoMover | null {
  return useSyncExternalStore(lojaAviso.assinar, lojaAviso.ler)
}

export const TEMPO_MOVIDO = 10000
export const TEMPO_DESFEITO = 3000
export const TEMPO_ERRO = 10000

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

/* ---------- blocos (no formato do arquivo) ---------- */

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
const copiar = <T>(blocos: T): T => JSON.parse(JSON.stringify(blocos))

/** documento sem os blocos com esses ids (em qualquer nível) */
function semOsBlocos(doc: Doc, ids: Set<string>): Doc {
  return doc
    .filter((b) => !(b.id && ids.has(b.id)))
    .map((b) => (b.children?.length ? { ...b, children: semOsBlocos(b.children, ids) } : b))
}

/** bloco com esse id (em qualquer nível), com a lista onde ele está e a posição */
function acharNoDoc(doc: Doc, id: string): { bloco: BlocoDoc; lista: Doc; i: number } | null {
  for (let i = 0; i < doc.length; i++) {
    if (doc[i].id === id) return { bloco: doc[i], lista: doc, i }
    const r = acharNoDoc(doc[i].children ?? [], id)
    if (r) return r
  }
  return null
}

/** todos os ids do documento (com os filhos) */
function idsDoDoc(doc: Doc, saida = new Set<string>()): Set<string> {
  for (const b of doc) {
    if (b.id) saida.add(b.id)
    idsDoDoc(b.children ?? [], saida)
  }
  return saida
}

/** lugar de cada bloco no documento (pai e irmão anterior) */
export function lugaresNoDoc(doc: Doc, ids: string[]): Lugar[] {
  const achados = new Map<string, Lugar>()
  const visitar = (lista: Doc, pai: string | null): void =>
    lista.forEach((b, i) => {
      if (b.id && ids.includes(b.id))
        achados.set(b.id, { id: b.id, pai, anterior: i ? (lista[i - 1].id ?? null) : null })
      visitar(b.children ?? [], b.id ?? null)
    })
  visitar(doc, null)
  return ids.map((id) => achados.get(id)).filter((l): l is Lugar => !!l)
}

/** onde pôr um bloco de volta */
type Alvo =
  | { tipo: 'depois'; id: string }
  | { tipo: 'primeiroFilho'; pai: string }
  | { tipo: 'inicio' }
  | { tipo: 'fim' }

/** lugar guardado → lugar possível agora. Se o irmão anterior sumiu: logo depois do pai,
 *  ou no fim da página; se o pai sumiu: no fim. Sem lugar: logo depois do bloco anterior
 *  que voltou. `mapa` traduz ids da origem para os ids com que os blocos voltam. */
function resolverLugar(
  existe: (id: string) => boolean,
  lugar: Lugar | undefined,
  ultimoVoltou: string | null,
  mapa: Map<string, string>
): Alvo {
  if (!lugar) return ultimoVoltou ? { tipo: 'depois', id: ultimoVoltou } : { tipo: 'fim' }
  const anterior = lugar.anterior && (mapa.get(lugar.anterior) ?? lugar.anterior)
  if (anterior && existe(anterior)) return { tipo: 'depois', id: anterior }
  if (!lugar.anterior) {
    if (!lugar.pai) return { tipo: 'inicio' }
    return existe(lugar.pai) ? { tipo: 'primeiroFilho', pai: lugar.pai } : { tipo: 'fim' }
  }
  if (lugar.pai && existe(lugar.pai)) return { tipo: 'depois', id: lugar.pai }
  return { tipo: 'fim' }
}

/** tira o id dos filhos que já existem na página (o BlockNote cria ids novos): nunca dois
 *  blocos com o mesmo id */
function semIdsRepetidos(b: BlocoDoc, existe: (id: string) => boolean): BlocoDoc {
  const filhos = (b.children ?? []).map((f) => {
    const g = semIdsRepetidos(f, existe)
    if (g.id && existe(g.id)) delete g.id
    return g
  })
  return { ...b, children: filhos }
}

/* ---------- gravar / tirar blocos de uma página (aberta ou fechada) ---------- */

/** põe os blocos no FIM da página e grava. Lança o erro se não gravar. */
async function gravarNoFim(destino: string, blocos: Doc): Promise<void> {
  const aberto = editores.get(destino)
  if (aberto) {
    // (raro) a página de destino está aberta: insere no editor e grava o documento dele
    const ultimo = aberto.document.at(-1)
    semHistorico(aberto, () => {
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

/** tira os blocos (com os filhos) da página e grava. Devolve o lugar de cada um antes de
 *  sair (para o desfazer). Lança o erro se não gravar. */
async function tirarDaPagina(pagina: string, ids: string[]): Promise<Lugar[]> {
  const conjunto = new Set(ids)
  const aberto = editores.get(pagina)
  let lugares: Lugar[]
  if (aberto) {
    const existentes = ids.filter((id) => aberto.getBlock(id))
    if (!existentes.length) return []
    const antes = documento(aberto)
    lugares = lugaresNoDoc(antes, existentes)
    // página inteira saindo: deixa um parágrafo vazio (a página não pode ficar sem blocos)
    const sobra = semOsBlocos(antes, conjunto)
    semHistorico(aberto, () => {
      if (!sobra.length) aberto.insertBlocks([{ type: 'paragraph' }], existentes[0], 'before')
      aberto.removeBlocks(existentes)
    })
    const doc = documento(aberto)
    atualizarBusca(pagina, doc)
    await gravarPagina(pagina, doc) // se falhar, o editor também tenta de novo sozinho
  } else {
    const doc = await lerMaisRecente(pagina)
    if (!doc || !ids.some((id) => acharNoDoc(doc, id))) return [] // apagada / já não estão lá
    lugares = lugaresNoDoc(doc, ids)
    const novo = semOsBlocos(doc, conjunto)
    await gravarPaginaFechada(pagina, novo)
    atualizarBusca(pagina, novo)
  }
  aoTocar(pagina)
  return lugares
}

/** move os blocos e mostra o aviso com "Desfazer". Devolve true se moveu.
 *  `gravarDestino` grava o destino e devolve os ids que os blocos têm lá (na ordem). */
async function moverComSeguranca(
  origem: string,
  ids: string[],
  destino: string,
  gravarDestino: () => Promise<string[]>,
  /** os blocos movidos, como ficaram no destino (para achar os blocos "Página") */
  blocosNoDestino: () => Doc
): Promise<boolean> {
  let idsDestino: string[]
  try {
    idsDestino = await gravarDestino()
  } catch (e) {
    avisar(
      {
        tipo: 'erro',
        texto: `Não foi possível mover: a página de destino não foi salva (${motivoDoErro(e)}). Nada foi removido da página de origem.`
      },
      TEMPO_ERRO
    )
    return false
  }
  let lugares: Lugar[]
  try {
    lugares = await tirarDaPagina(origem, ids)
  } catch (e) {
    avisar(
      {
        tipo: 'erro',
        abrir: destino,
        texto: `Os blocos foram copiados, mas não consegui tirá-los da página de origem (${motivoDoErro(e)}). Eles ficaram nas duas páginas.`
      },
      TEMPO_ERRO
    )
    return false
  }
  // blocos "Página": a subpágina vai junto (passa a ser filha do destino no índice)
  const paginas = mudarPaiDasSubpaginas(origem, destino, blocosNoDestino())
  // lugar de cada bloco na origem, na ordem em que estão no destino
  const porId = new Map(lugares.map((l) => [l.id, l]))
  const movimento: Movimento = {
    origem,
    destino,
    itens: idsDestino.map((idDestino, i) => ({ idDestino, lugar: porId.get(ids[i]) })),
    paginas
  }
  avisar(
    { tipo: 'ok', texto: 'Movido para', pagina: destino, abrir: destino, movimento },
    TEMPO_MOVIDO
  )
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
  const copia = copiar(blocos) as unknown as Doc
  const ids = blocos.map((b) => b.id)
  return moverComSeguranca(
    pedido.origem,
    ids,
    destino,
    async () => {
      await gravarNoFim(destino, copia)
      return ids // os blocos mantêm o id no destino
    },
    () => copia
  )
}

/* ---------- desfazer o último mover ---------- */

let desfazendo = false

/** desfaz o movimento do aviso (botão "Desfazer" ou Ctrl+Z na origem/destino) */
export async function desfazerMover(m: Movimento): Promise<boolean> {
  return desfazerUmaVez(() => desfazer(m))
}

/** o "Desfazer" do aviso que está na tela (mover ou outra ação) */
export function desfazerDoAviso(a: AvisoMover): Promise<boolean> {
  if (a.movimento) return desfazerMover(a.movimento)
  const d = a.desfazer
  return d ? desfazerUmaVez(d.executar) : Promise.resolve(false)
}

async function desfazerUmaVez(fazer: () => Promise<boolean>): Promise<boolean> {
  if (desfazendo) return false
  desfazendo = true
  fecharAviso() // o aviso some na hora (não dá para desfazer duas vezes)
  try {
    return await fazer()
  } finally {
    desfazendo = false
  }
}

async function desfazer(m: Movimento): Promise<boolean> {
  // a) a versão ATUAL dos blocos no destino (editados lá depois, vai a versão editada)
  const edDestino = editores.get(m.destino)
  const docDestino = edDestino ? documento(edDestino) : await lerMaisRecente(m.destino)
  const voltando = m.itens
    .map((it) => ({ ...it, bloco: docDestino && acharNoDoc(docDestino, it.idDestino)?.bloco }))
    .filter((it): it is typeof it & { bloco: BlocoDoc } => !!it.bloco)
  if (!voltando.length) {
    avisar(
      {
        tipo: 'erro',
        texto: 'Não dá para desfazer: os blocos não estão mais em',
        pagina: m.destino
      },
      TEMPO_ERRO
    )
    return false
  }
  const blocos = voltando.map((it) => ({ ...it, bloco: copiar(it.bloco) }))

  // b) grava a ORIGEM com os blocos de volta no lugar guardado
  let voltaram: string[]
  try {
    voltaram = await devolverNaOrigem(m.origem, blocos)
  } catch (e) {
    avisar(
      {
        tipo: 'erro',
        texto: `Não foi possível desfazer: a página de origem não foi salva (${motivoDoErro(e)}). Os blocos continuam em`,
        pagina: m.destino
      },
      TEMPO_ERRO
    )
    return false
  }

  // c) só agora tira do destino (os que voltaram; um que já estava na origem fica onde está)
  try {
    if (voltaram.length) await tirarDaPagina(m.destino, voltaram)
  } catch (e) {
    avisar(
      {
        tipo: 'erro',
        texto: 'Os blocos voltaram, mas não consegui tirá-los de',
        pagina: m.destino,
        depois: `(${motivoDoErro(e)}). Eles ficaram nas duas páginas.`,
        abrir: m.origem
      },
      TEMPO_ERRO
    )
    return false
  }

  // d) as subpáginas dos blocos "Página" voltam a ser filhas da origem
  devolverPaiDasSubpaginas(m.destino, m.paginas ?? [])

  // e) aviso curto
  avisar({ tipo: 'ok', texto: 'Movimento desfeito', abrir: m.origem }, TEMPO_DESFEITO)
  return true
}

/** põe os blocos de volta na origem, cada um no lugar guardado, e grava.
 *  Devolve os ids que voltaram (um bloco que já está na página não é duplicado). */
export async function devolverNaOrigem(
  origem: string,
  blocos: { idDestino: string; lugar?: Lugar; bloco: BlocoDoc }[]
): Promise<string[]> {
  const mapa = new Map<string, string>() // id na origem -> id com que voltou
  const voltaram: string[] = []
  const aberto = editores.get(origem)

  if (aberto) {
    const existe = (id: string): boolean => !!aberto.getBlock(id)
    let ultimo: string | null = null
    semHistorico(aberto, () => {
      for (const { idDestino, lugar, bloco } of blocos) {
        if (existe(idDestino)) continue // já está na página: não duplica
        const b = semIdsRepetidos(bloco, existe)
        const alvo = resolverLugar(existe, lugar, ultimo, mapa)
        const doc = aberto.document
        if (alvo.tipo === 'depois') aberto.insertBlocks([b], alvo.id, 'after')
        else if (alvo.tipo === 'primeiroFilho') {
          const pai = aberto.getBlock(alvo.pai)!
          if (pai.children.length) aberto.insertBlocks([b], pai.children[0], 'before')
          else aberto.updateBlock(pai, { children: [b] })
        } else if (alvo.tipo === 'inicio' && doc.length) aberto.insertBlocks([b], doc[0], 'before')
        else if (doc.length) aberto.insertBlocks([b], doc[doc.length - 1], 'after')
        else aberto.replaceBlocks(doc, [b])
        if (lugar) mapa.set(lugar.id, idDestino)
        ultimo = idDestino
        voltaram.push(idDestino)
      }
    })
    const doc = documento(aberto)
    try {
      await gravarPagina(origem, doc)
    } catch (e) {
      // não gravou: tira de novo do editor (os blocos seguem só no destino, como estavam)
      semHistorico(aberto, () => aberto.removeBlocks(voltaram.filter((id) => existe(id))))
      throw e
    }
    atualizarBusca(origem, doc)
  } else {
    const doc = copiar((await lerMaisRecente(origem)) ?? [])
    const ids = idsDoDoc(doc)
    const existe = (id: string): boolean => ids.has(id)
    let ultimo: string | null = null
    for (const { idDestino, lugar, bloco } of blocos) {
      if (existe(idDestino)) continue
      const b = semIdsRepetidos(bloco, existe)
      const alvo = resolverLugar(existe, lugar, ultimo, mapa)
      if (alvo.tipo === 'depois') {
        const r = acharNoDoc(doc, alvo.id)!
        r.lista.splice(r.i + 1, 0, b)
      } else if (alvo.tipo === 'primeiroFilho') {
        const pai = acharNoDoc(doc, alvo.pai)!.bloco
        pai.children = [b, ...(pai.children ?? [])]
      } else if (alvo.tipo === 'inicio') doc.unshift(b)
      else doc.push(b)
      idsDoDoc([b], ids)
      if (lugar) mapa.set(lugar.id, idDestino)
      ultimo = idDestino
      voltaram.push(idDestino)
    }
    if (voltaram.length) {
      await gravarPaginaFechada(origem, doc)
      atualizarBusca(origem, doc)
    }
  }
  aoTocar(origem)
  return voltaram
}

/* ---------- Ctrl+Z com o aviso na tela = "Desfazer" ---------- */

/** páginas em que o Ctrl+Z (com o aviso na tela) desfaz a ação do aviso */
function paginasDoAviso(aviso: AvisoMover | null): string[] {
  if (aviso?.movimento) return [aviso.movimento.origem, aviso.movimento.destino]
  return aviso?.desfazer?.paginas ?? []
}

/** campo onde o Ctrl+Z desfaz o texto digitado (input, textarea, editor...) */
const ehCampoDeTexto = (el: Element | null): boolean =>
  !!el &&
  (el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable))
const naCaixaDeTexto = (n: Node): boolean =>
  ehCampoDeTexto(n instanceof Element ? n : n.parentElement)

/** o aviso na tela cujo "Desfazer" vale para o Ctrl+Z / ↶ desta página (null = nenhum).
 *  `foraDoTexto`: o foco não está num campo de texto (vale o aviso "global" da barra lateral). */
export function avisoParaDesfazer(pagina: string | null, foraDoTexto: boolean): AvisoMover | null {
  const aviso = lojaAviso.ler()
  if (!aviso || (!aviso.movimento && !aviso.desfazer)) return null
  if (pagina && paginasDoAviso(aviso).includes(pagina)) return aviso
  return aviso.desfazer?.global && foraDoTexto ? aviso : null
}

/** enquanto o aviso com "Desfazer" está na tela, Ctrl+Z no editor da página de origem ou de
 *  destino desfaz o mover (ou a ação do aviso). Aviso "global" (Lixeira pela barra lateral):
 *  Ctrl+Z fora de campos de texto também desfaz. Fora disso, Ctrl+Z normal. */
export function instalarAtalhoDesfazer(): () => void {
  const teclar = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
    const aviso = lojaAviso.ler()
    if (!aviso || !(e.target instanceof Node)) return
    const alvo = e.target
    const naPagina = paginasDoAviso(aviso).some((p) =>
      editores.get(p)?.prosemirrorView?.dom.contains(alvo)
    )
    const global =
      !!aviso.desfazer?.global && !ehCampoDeTexto(document.activeElement) && !naCaixaDeTexto(alvo)
    if (!naPagina && !global) return
    e.preventDefault()
    e.stopPropagation()
    void desfazerDoAviso(aviso)
  }
  window.addEventListener('keydown', teclar, true)
  return () => window.removeEventListener('keydown', teclar, true)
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

/** troca de cofre, restaurar backup, reconstruir índice: esquece o recorte guardado, a
 *  janelinha "Mover para…" e o aviso com o "Desfazer" (nada de colar num cofre blocos
 *  recortados de outro; os anexos cofre://anexo/... nem existiriam lá) */
export function esquecerMover(): void {
  recorte = null
  lojaPedido.mudar(null)
  fecharAviso()
}

/** páginas excluídas de vez: o recorte guardado de uma delas e o "Desfazer" de um mover
 *  que envolve uma delas deixam de valer */
export function esquecerRecorteDasPaginas(ids: string[]): void {
  if (recorte && ids.includes(recorte.origem)) recorte = null
  const a = lojaAviso.ler()
  const m = a?.movimento
  if (m && (ids.includes(m.origem) || ids.includes(m.destino))) fecharAviso()
  else if (a?.desfazer?.paginas.some((p) => ids.includes(p))) fecharAviso()
  else if (a?.desfazer?.lixeira?.some((p) => ids.includes(p))) fecharAviso()
}

/** essas páginas saíram da Lixeira por outro caminho (colar o link de volta, Restaurar): o
 *  aviso "movida para a Lixeira — Desfazer" delas some, se todas já saíram */
export function esquecerAvisoDaLixeira(ids: string[]): void {
  const lixeira = lojaAviso.ler()?.desfazer?.lixeira
  if (lixeira?.length && lixeira.every((p) => ids.includes(p))) fecharAviso()
}

/** depois de colar numa página o que foi recortado em outra: grava esta página (destino) e,
 *  só se der certo, tira os originais da página de origem.
 *  `idsColados`: ids que os blocos colados ganharam aqui (de cima, na ordem). */
export async function concluirColarEntrePaginas(
  editor: Editor,
  r: RecorteGlobal,
  idsColados: string[]
): Promise<boolean> {
  const destino = paginaDoEditor(editor)
  if (recorte === r) recorte = null // já usado: um segundo Ctrl+V cola só uma cópia
  if (!destino) return false
  return moverComSeguranca(
    r.origem,
    r.ids,
    destino,
    async () => {
      const doc = documento(editor)
      await gravarPagina(destino, doc)
      atualizarBusca(destino, doc)
      aoTocar(destino)
      return idsColados
    },
    () =>
      copiar(
        idsColados.map((id) => editor.getBlock(id)).filter((b): b is Bloco => !!b)
      ) as unknown as Doc
  )
}
