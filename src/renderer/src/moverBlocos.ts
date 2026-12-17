import { useSyncExternalStore } from 'react'
import { blockToNode, docToBlocks } from '@blocknote/core'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import { Slice } from 'prosemirror-model'
import type { Node as NoPM, Schema } from 'prosemirror-model'
import { ReplaceStep, Transform } from '@tiptap/pm/transform'
import { redoDepth } from '@tiptap/pm/history'
import { PAINEIS_POR_CIMA } from './atalhos'
import { atualizarBusca } from './busca'
import { gravarPagina, gravarPaginaFechada, lerMaisRecente, motivoDoErro } from './salvamento'
import type { Documento } from './salvamento'
import { devolverPaiDasSubpaginas, marcarRecortadas, mudarPaiDasSubpaginas } from './subpaginas'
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
  itens: { idDestino: string; lugar?: Lugar; original?: BlocoDoc }[]
  /** subpáginas (blocos "Página") que mudaram de pai junto com os blocos */
  paginas?: PaiAnterior[]
  /** colar em outra página um trecho recortado com o TEXTO: o necessário para o Desfazer pôr o
   *  trecho de volta na origem exatamente como estava antes do Ctrl+X */
  volta?: VoltaDoTrecho
}

/** onde o trecho recortado estava, na página de origem DEPOIS do recorte:
 *  - 'texto': dentro do parágrafo (bloco `id`), depois de `dentro` posições do conteúdo dele
 *    (`prefixo` = o texto até ali, para conferir que o parágrafo não mudou nesse ponto);
 *  - 'entre': entre dois blocos (depois de `antes` ou, sem ele, antes de `depois`) */
export type Ancora =
  | { tipo: 'texto'; id: string; dentro: number; prefixo: string }
  | { tipo: 'entre'; antes: string | null; depois: string | null }

/** o trecho recortado com o texto (só um recorte que só APAGOU, num passo) */
export interface TrechoDeTexto {
  /** o que foi recortado (Slice do ProseMirror, em JSON: texto parcial e blocos inteiros) */
  slice: unknown
  ancora: Ancora
  /** se não der para pôr de volta exatamente: os blocos entram logo depois deste lugar */
  lugar: Lugar
}

interface VoltaDoTrecho {
  trecho: TrechoDeTexto
  /** os blocos como foram colados no destino (JSON sem ids): iguais = dá para voltar exato */
  colados: string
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
  /** ação da árvore da barra lateral (criar página, mandar para a Lixeira): continua valendo
   *  para o Ctrl+Z com o foco na árvore mesmo depois de o aviso sumir (só a última) */
  arvore?: boolean
  /** criação de página desfeita: com o aviso na tela, Ctrl+Shift+Z / Ctrl+Y também desfazem
   *  (trazem a página de volta), se não houver o que refazer onde está o foco (ver
   *  instalarAtalhoRefazer) */
  refazer?: boolean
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
  /** aviso "Página recortada — cole para mover": some quando não há mais página recortada */
  recorte?: boolean
  /** aviso "Salvo em …" do botão ⬇: caminho do arquivo salvo (botão "Mostrar na pasta") */
  mostrarSalvo?: string
  /** aviso "✓ Exportado!" do Exportar: caminho do arquivo exportado (botões "Abrir" e
   *  "Mostrar na pasta", que só valem para arquivos exportados nesta sessão) */
  exportado?: string
}

const lojaAviso = criarLoja<AvisoMover | null>(null)
let nAviso = 0
// tempo do aviso: some sozinho no tempo fixo (o mouse em cima não para); só o foco do
// teclado dentro do aviso o pausa (CaixaAviso); trocar de página não reinicia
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

/** a última ação da árvore que ainda pode ser desfeita pelo Ctrl+Z com o foco na árvore (o
 *  histórico do editor é outro: o Ctrl+Z no editor continua desfazendo só o texto) */
let ultimaDaArvore: DesfazerAviso | null = null

export function avisar(a: Omit<AvisoMover, 'n'>, ms: number): void {
  if (a.desfazer?.arvore) ultimaDaArvore = a.desfazer
  pausado = false
  lojaAviso.mudar({ ...a, n: ++nAviso })
  agendarFimDoAviso(ms)
}

export function fecharAviso(): void {
  window.clearTimeout(timerAviso)
  pausado = false
  lojaAviso.mudar(null)
}
/** foco do teclado entrou no aviso: o tempo para */
export function pausarAviso(): void {
  if (pausado || !lojaAviso.ler()) return
  pausado = true
  window.clearTimeout(timerAviso)
  restanteAviso = Math.max(0, restanteAviso - (performance.now() - inicioAviso))
}
/** foco do teclado saiu: o tempo volta a correr de onde parou */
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
async function tirarDaPagina(
  pagina: string,
  ids: string[],
  /** se dado, recebe uma cópia de cada bloco tirado (com os ids que tinha), por id */
  tirados?: Map<string, BlocoDoc>
): Promise<Lugar[]> {
  const conjunto = new Set(ids)
  const guardar = (doc: Doc): void => {
    if (tirados)
      for (const id of ids) {
        const b = acharNoDoc(doc, id)?.bloco
        if (b) tirados.set(id, copiar(b))
      }
  }
  const aberto = editores.get(pagina)
  let lugares: Lugar[]
  if (aberto) {
    const existentes = ids.filter((id) => aberto.getBlock(id))
    if (!existentes.length) return []
    const antes = documento(aberto)
    lugares = lugaresNoDoc(antes, existentes)
    guardar(antes)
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
    guardar(doc)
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
  blocosNoDestino: () => Doc,
  /** os blocos já tinham saído da origem (recorte de texto): o lugar de cada um antes de sair */
  jaSairam?: Lugar[],
  /** trecho recortado com o texto: para o Desfazer pôr de volta exatamente */
  volta?: VoltaDoTrecho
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
  const originais = new Map<string, BlocoDoc>()
  try {
    lugares = jaSairam ?? (await tirarDaPagina(origem, ids, originais))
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
    itens: idsDestino.map((idDestino, i) => ({
      idDestino,
      lugar: porId.get(ids[i]),
      original: originais.get(ids[i])
    })),
    paginas,
    volta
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

/** desfaz uma ação com "Desfazer" fora do aviso (ex.: Ctrl+Z na página recém-criada), uma vez
 *  só: ela sai do Ctrl+Z da árvore e o aviso dela (se ainda estiver na tela) some; o aviso de
 *  outra ação fica. `fazer`: outro jeito de desfazer a mesma ação (padrão: o do aviso) */
export async function desfazerAcao(
  d: DesfazerAviso,
  fazer: () => Promise<boolean> = d.executar
): Promise<boolean> {
  if (desfazendo) return false
  desfazendo = true
  if (ultimaDaArvore === d) ultimaDaArvore = null
  if (lojaAviso.ler()?.desfazer === d) fecharAviso()
  try {
    return await fazer()
  } finally {
    desfazendo = false
  }
}

async function desfazerUmaVez(fazer: () => Promise<boolean>): Promise<boolean> {
  if (desfazendo) return false
  desfazendo = true
  if (ultimaDaArvore?.executar === fazer) ultimaDaArvore = null // não desfaz duas vezes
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
  // um bloco que não foi mexido no destino volta exatamente como era na origem (mesmos ids;
  // ao colar, o BlockNote dá ids novos)
  const comoEra = (
    b: BlocoDoc | undefined,
    original: BlocoDoc | undefined
  ): BlocoDoc | undefined => (b && original && semIdsJ([b]) === semIdsJ([original]) ? original : b)
  const voltando = m.itens
    .map((it) => ({
      ...it,
      bloco: comoEra(
        docDestino ? acharNoDoc(docDestino, it.idDestino)?.bloco : undefined,
        it.original
      )
    }))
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

  // b) grava a ORIGEM com os blocos de volta no lugar guardado (trecho recortado com o texto:
  // exatamente como estava antes do Ctrl+X, se der)
  let voltaram: string[]
  try {
    voltaram = m.volta
      ? await devolverTrecho(m.origem, m.volta, blocos)
      : await devolverNaOrigem(m.origem, blocos)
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
  const postos: string[] = [] // ids com que os blocos entraram na origem
  const aberto = editores.get(origem)

  if (aberto) {
    const existe = (id: string): boolean => !!aberto.getBlock(id)
    let ultimo: string | null = null
    semHistorico(aberto, () => {
      for (const { idDestino, lugar, bloco } of blocos) {
        if (existe(idDestino)) continue // já está na página: não duplica
        const b = semIdsRepetidos(bloco, existe)
        if (b.id && b.id !== idDestino && existe(b.id)) b.id = idDestino
        const idNovo = b.id ?? idDestino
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
        if (lugar) mapa.set(lugar.id, idNovo)
        ultimo = idNovo
        voltaram.push(idDestino)
        postos.push(idNovo)
      }
    })
    const doc = documento(aberto)
    try {
      await gravarPagina(origem, doc)
    } catch (e) {
      // não gravou: tira de novo do editor (os blocos seguem só no destino, como estavam)
      semHistorico(aberto, () => aberto.removeBlocks(postos.filter((id) => existe(id))))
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
      if (b.id && b.id !== idDestino && existe(b.id)) b.id = idDestino
      const idNovo = b.id ?? idDestino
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
      if (lugar) mapa.set(lugar.id, idNovo)
      ultimo = idNovo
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

/** Ctrl+Z com o foco na árvore da barra lateral e sem aviso da árvore na tela: desfaz a última
 *  ação da árvore (criar página, mandar para a Lixeira), se ainda houver */
function desfazerDaArvore(e: KeyboardEvent): void {
  const d = ultimaDaArvore
  const el = document.activeElement
  if (!d || !(el instanceof HTMLElement) || !el.closest('.lateral [role="tree"]')) return
  if (el.closest('.fundo-painel, .fundo-modal, .fundo-paleta, .fundo-confirmar')) return
  e.preventDefault()
  e.stopPropagation()
  void desfazerUmaVez(d.executar)
}

/** essa ação não pode mais ser desfeita (ex.: a página recém-criada deixou de estar vazia): sai
 *  do Ctrl+Z da árvore e, se o aviso dela está na tela, ele continua até o fim do tempo, só sem
 *  o botão "Desfazer" (e sem o Ctrl+Z dele) */
export function tirarDesfazer(d: DesfazerAviso): void {
  if (ultimaDaArvore === d) ultimaDaArvore = null
  const a = lojaAviso.ler()
  if (a?.desfazer === d) lojaAviso.mudar({ ...a, desfazer: undefined })
}

/** a última ação da árvore não vale mais (ex.: a página foi excluída de vez) */
export function esquecerDesfazerDaArvore(ids: string[]): void {
  if (ultimaDaArvore?.lixeira?.some((p) => ids.includes(p))) ultimaDaArvore = null
}

/** enquanto o aviso com "Desfazer" está na tela, Ctrl+Z no editor da página de origem ou de
 *  destino desfaz o mover (ou a ação do aviso). Aviso "global" (Lixeira pela barra lateral):
 *  Ctrl+Z fora de campos de texto também desfaz. Fora disso, Ctrl+Z normal (com o foco na árvore,
 *  sem o desfazer nativo: semNativo). */
export function instalarAtalhoDesfazer(): () => void {
  const teclar = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
    const aviso = lojaAviso.ler()
    if (!aviso || !(e.target instanceof Node)) return desfazerDaArvore(e)
    const alvo = e.target
    const naPagina = paginasDoAviso(aviso).some((p) =>
      editores.get(p)?.prosemirrorView?.dom.contains(alvo)
    )
    const global =
      !!aviso.desfazer?.global && !ehCampoDeTexto(document.activeElement) && !naCaixaDeTexto(alvo)
    if (!naPagina && !global) return desfazerDaArvore(e)
    e.preventDefault()
    e.stopPropagation()
    void desfazerDoAviso(aviso)
  }
  /* Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z que ninguém tratou, com o foco na árvore da barra lateral: sem
     o desfazer/refazer nativo do Chromium, que mexeria no último campo editado (tiraria letras do
     título da página com o foco na árvore). Só na árvore: no corpo da janela e nos controles do
     editor (barra de formatação...), quem trata é o App.tsx. Na bolha: depois dos outros atalhos */
  const semNativo = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey)) return
    const k = e.key.toLowerCase()
    if (k !== 'z' && !(k === 'y' && !e.shiftKey)) return
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || !el.closest('.lateral [role="tree"]')) return
    if (ehCampoDeTexto(el)) return
    e.preventDefault()
  }
  window.addEventListener('keydown', teclar, true)
  window.addEventListener('keydown', semNativo)
  return () => {
    window.removeEventListener('keydown', teclar, true)
    window.removeEventListener('keydown', semNativo)
  }
}

/** com o aviso de criação de página desfeita na tela (desfazer.refazer), Ctrl+Shift+Z e Ctrl+Y
 *  fazem o mesmo que o Desfazer dele, só quando não há o que refazer onde está o foco: no editor
 *  de uma página com algo para refazer (redoDepth, o mesmo do botão ↷), o refazer do texto; num
 *  campo de texto (título, busca, Ctrl+F, painéis), o do campo. Uma vez só (desfazerDoAviso);
 *  sem o aviso na tela, nada. Os outros refazer não mudam. */
export function instalarAtalhoRefazer(): () => void {
  const teclar = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey)) return
    const k = e.key.toLowerCase()
    if (!((k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey))) return
    const aviso = lojaAviso.ler()
    if (!aviso?.desfazer?.refazer) return
    if (document.querySelector(PAINEIS_POR_CIMA)) return
    const el = document.activeElement
    const alvo = e.target instanceof Node ? e.target : null
    const view = [...editores.values()]
      .map((ed) => ed.prosemirrorView)
      .find((v) => v && el && v.dom.contains(el))
    if (view) {
      if (redoDepth(view.state) > 0) return // refaz o texto da página, como sempre
    } else if (ehCampoDeTexto(el) || (alvo && naCaixaDeTexto(alvo))) return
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
  /** subpáginas (filhas da origem) dos blocos "Página" recortados: marcadas na barra lateral */
  paginas?: string[]
}

let recorte: RecorteGlobal | null = null
export const recorteEntrePaginas = (): RecorteGlobal | null => recorte
export function guardarRecorte(r: RecorteGlobal | null): void {
  recorte = r
  atualizarMarcas()
}

/* ---------- subpágina recortada com o TEXTO (Ctrl+X de texto que pega um bloco "Página") ----------
   Como no Explorador do Windows: recortar = marcar. O bloco já saiu do editor (é o recortar do
   navegador), mas a subpágina NÃO vai para a Lixeira: fica marcada na barra lateral até
   - colar na MESMA página (ou Ctrl+Z): o link volta e a marca some (nada muda no índice);
   - colar em OUTRA página: vira filha da página de destino (moverColadoDeTexto, abaixo);
   - Esc: cancela de verdade (como no Explorador): o que foi recortado volta ao mesmo lugar,
     na página de origem (mesmo estando em outra página), e nada vai para a Lixeira;
   - outro Ctrl+C/Ctrl+X, fechar o app, trocar de cofre: vai para a Lixeira, com o aviso
     "Página movida para a Lixeira — Desfazer" (nunca é apagada de vez).
   Quem detecta o recorte e o colar é o vigia dos blocos "Página" (acoesPagina.ts). */

export interface RecorteDeTexto {
  origem: string
  /** subpáginas recortadas que ainda não foram coladas */
  ids: string[]
  /** lugar de cada bloco "Página" na origem (pai e irmão anterior), por id da subpágina */
  lugares: Map<string, Lugar>
  /** manda para a Lixeira, com o aviso "Desfazer" (quem cria o recorte sabe como) */
  paraLixeira: (ids: string[]) => void
  /** devolve o recortado ao lugar de onde saiu (Esc) */
  devolver: (ids: string[]) => void
  /** o trecho recortado e de onde saiu (para colar em outra página e desfazer exatamente) */
  trecho?: TrechoDeTexto
  /** o que o recortar pôs na área de transferência (para reconhecer o colar) */
  dados?: { html: string; texto: string }
}

let recorteTexto: RecorteDeTexto | null = null
export const recorteDeTextoAtual = (): RecorteDeTexto | null => recorteTexto

/** novo recorte de texto (um anterior ainda não colado vai para a Lixeira) */
export function guardarRecorteDeTexto(r: RecorteDeTexto): void {
  cancelarRecorteDeTexto()
  recorteTexto = r
  atualizarMarcas()
}

/** essas subpáginas voltaram a ter o link (coladas ou Ctrl+Z): só tira a marca */
export function tirarDoRecorteDeTexto(ids: string[]): void {
  const r = recorteTexto
  if (!r || !ids.some((id) => r.ids.includes(id))) return
  const sobra = r.ids.filter((id) => !ids.includes(id))
  recorteTexto = sobra.length ? { ...r, ids: sobra } : null
  atualizarMarcas()
}

/** cancela o recorte de texto. 'lixeira' (outro copiar/recortar, fechar o app): as subpáginas
 *  não coladas vão para a Lixeira (com "Desfazer"). 'devolver' (Esc): o recortado volta ao lugar. */
export function cancelarRecorteDeTexto(como: 'lixeira' | 'devolver' = 'lixeira'): void {
  const r = recorteTexto
  if (!r) return
  recorteTexto = null
  atualizarMarcas()
  if (!r.ids.length) return
  if (como === 'devolver') r.devolver(r.ids)
  else r.paraLixeira(r.ids)
}

/** a barra lateral mostra como recortadas as subpáginas dos dois recortes (⠿ e texto); sem
 *  nenhuma, o aviso "… recortada — cole para mover" some */
function atualizarMarcas(): void {
  const ids = [...(recorte?.paginas ?? []), ...(recorteTexto?.ids ?? [])]
  marcarRecortadas(ids)
  if (!ids.length && lojaAviso.ler()?.recorte) fecharAviso()
}

/** aviso "Página recortada — cole para mover" (sem Desfazer; o Esc cancela) */
export function avisarRecorte(quantas: number): void {
  if (!quantas) return
  avisar(
    {
      tipo: 'ok',
      texto:
        quantas === 1
          ? 'Página recortada — cole para mover'
          : `${quantas} páginas recortadas — cole para mover`,
      recorte: true
    },
    TEMPO_MOVIDO
  )
}

/** qualquer outro copiar/recortar (Ctrl+C no texto, no título, botão direito...) troca a área
 *  de transferência: o recorte de texto anterior deixa de valer (vai para a Lixeira). Um novo
 *  recorte de texto é marcado logo depois (o vigia vê o recortar depois deste evento). */
export function instalarCancelarRecorte(): () => void {
  const outraCopia = (): void => cancelarRecorteDeTexto()
  window.addEventListener('copy', outraCopia, true)
  window.addEventListener('cut', outraCopia, true)
  return () => {
    window.removeEventListener('copy', outraCopia, true)
    window.removeEventListener('cut', outraCopia, true)
  }
}

/** colou em OUTRA página subpáginas recortadas com o texto: grava esta página (destino) e as
 *  subpáginas passam a ser filhas dela, com o aviso "Movido para … — Desfazer" (o mesmo fluxo
 *  do "Mover para…"; os blocos já tinham saído da origem no recortar).
 *  `itens`: bloco "Página" colado aqui (id dele) e a subpágina dele. */
export async function moverColadoDeTexto(
  editor: Editor,
  r: RecorteDeTexto,
  itens: { idDestino: string; pagina: string }[]
): Promise<boolean> {
  const destino = paginaDoEditor(editor)
  if (!destino || !itens.length) return false
  const lugares = itens.map((it) => r.lugares.get(it.pagina)).filter((l): l is Lugar => !!l)
  return moverComSeguranca(
    r.origem,
    itens.map((it) => r.lugares.get(it.pagina)?.id ?? it.idDestino),
    destino,
    async () => {
      const doc = documento(editor)
      await gravarPagina(destino, doc)
      atualizarBusca(destino, doc)
      aoTocar(destino)
      return itens.map((it) => it.idDestino)
    },
    () =>
      copiar(
        itens.map((it) => editor.getBlock(it.idDestino)).filter((b): b is Bloco => !!b)
      ) as unknown as Doc,
    lugares
  )
}

/** troca de cofre, restaurar backup, reconstruir índice: esquece o recorte guardado, a
 *  janelinha "Mover para…" e o aviso com o "Desfazer" (nada de colar num cofre blocos
 *  recortados de outro; os anexos cofre://anexo/... nem existiriam lá). Subpágina recortada
 *  com o texto vai antes para a Lixeira (deste cofre), para não ficar sem link. */
export function esquecerMover(): void {
  cancelarRecorteDeTexto()
  guardarRecorte(null)
  lojaPedido.mudar(null)
  fecharAviso()
}

/** páginas excluídas de vez: o recorte guardado de uma delas e o "Desfazer" de um mover
 *  que envolve uma delas deixam de valer */
export function esquecerRecorteDasPaginas(ids: string[]): void {
  if (recorte && ids.includes(recorte.origem)) guardarRecorte(null)
  // a origem foi apagada (e com ela as subpáginas recortadas, filhas dela): nada a fazer
  if (recorteTexto && ids.includes(recorteTexto.origem)) {
    recorteTexto = null
    atualizarMarcas()
  } else tirarDoRecorteDeTexto(ids)
  const a = lojaAviso.ler()
  const m = a?.movimento
  if (m && (ids.includes(m.origem) || ids.includes(m.destino))) fecharAviso()
  else if (a?.desfazer?.paginas.some((p) => ids.includes(p))) fecharAviso()
  else if (a?.desfazer?.lixeira?.some((p) => ids.includes(p))) fecharAviso()
  esquecerDesfazerDaArvore(ids)
}

/** essas páginas saíram da Lixeira por outro caminho (colar o link de volta, Restaurar): o
 *  aviso "movida para a Lixeira — Desfazer" delas some, se todas já saíram */
export function esquecerAvisoDaLixeira(ids: string[]): void {
  esquecerDesfazerDaArvore(ids)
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
  if (recorte === r) guardarRecorte(null) // já usado: um segundo Ctrl+V cola só uma cópia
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

/* ---------- trecho recortado com o TEXTO e colado em OUTRA página ----------
   Colar: os blocos do trecho entram INTEIROS no destino (um parágrafo cortado no meio vira um
   parágrafo com aquele pedaço), numa transação fora do Ctrl+Z; ficam guardados os ids deles.
   Desfazer ("Movido para… — Desfazer" ou Ctrl+Z com o aviso), na ordem segura de sempre:
   1) grava a ORIGEM com o trecho de volta: se os blocos colados não foram mexidos no destino e o
      parágrafo de onde o trecho saiu continua lá, exatamente como antes do Ctrl+X (o texto
      parcial volta para dentro do parágrafo); senão, os blocos como estão no destino entram
      logo depois daquele parágrafo (ou no lugar mais próximo);
   2) só então tira do destino os blocos daquela colagem (os que ainda existirem);
   3) as subpáginas voltam a ser filhas da origem.
   O que foi digitado depois (na origem ou no destino, fora do trecho) fica. */

/** blocos (do arquivo) → documento do ProseMirror do editor */
function docDeBlocos(blocos: Doc, schema: Schema): NoPM {
  const nos = blocos.map((b) =>
    blockToNode(b as unknown as Parameters<typeof blockToNode>[0], schema)
  )
  return schema.nodes['doc'].create(null, schema.nodes['blockGroup'].create(null, nos))
}

/** posição da âncora no documento (null se o lugar não existe mais ou mudou) */
function posicaoDaAncora(doc: NoPM, a: Ancora): number | null {
  const achar = (id: string | null): { no: NoPM; pos: number } | null => {
    if (!id) return null
    let r: { no: NoPM; pos: number } | null = null
    doc.descendants((no, pos) => {
      if (r) return false
      if (no.type.isInGroup('bnBlock') && no.attrs.id === id) r = { no, pos }
      return !r
    })
    return r
  }
  if (a.tipo === 'entre') {
    const antes = achar(a.antes)
    if (antes) return antes.pos + antes.no.nodeSize
    const depois = achar(a.depois)
    return depois ? depois.pos : null
  }
  const bloco = achar(a.id)
  const texto = bloco?.no.firstChild
  if (!bloco || !texto?.isTextblock || a.dentro > texto.content.size) return null
  if (texto.textBetween(0, a.dentro, '', '\ufffc') !== a.prefixo) return null
  return bloco.pos + 2 + a.dentro // entra no bloco e no parágrafo
}

/** blocos do trecho recortado (os de cima, sem ids, sem parágrafo vazio nas pontas), para colar
 *  inteiros em outra página */
export function blocosDoTrecho(editor: Editor, t: TrechoDeTexto): Bloco[] {
  const slice = Slice.fromJSON(editor.pmSchema, t.slice)
  let nivel = slice.content
  while (nivel.childCount === 1 && !nivel.firstChild!.type.isInGroup('bnBlock'))
    nivel = nivel.firstChild!.content
  const tirarIds = (b: Bloco): Bloco => {
    const { id: _id, ...resto } = b // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...resto, children: (b.children ?? []).map(tirarIds) } as Bloco
  }
  const blocos: Bloco[] = []
  nivel.forEach((no) => {
    if (no.type.isInGroup('bnBlock')) blocos.push(tirarIds(nodeToBloco(no)))
  })
  const vazio = (b: Bloco | undefined): boolean =>
    !!b &&
    b.type === 'paragraph' &&
    !(b.children ?? []).length &&
    (!Array.isArray(b.content) || !b.content.length)
  while (blocos.length > 1 && vazio(blocos[0])) blocos.shift()
  while (blocos.length > 1 && vazio(blocos.at(-1))) blocos.pop()
  return blocos
}
const nodeToBloco = (no: NoPM): Bloco =>
  docToBlocks(
    no.type.schema.nodes['doc'].create(null, no.type.schema.nodes['blockGroup'].create(null, [no]))
  )[0] as Bloco

/** JSON dos blocos sem ids (para saber se foram mexidos depois de colar) */
const semIdsJ = (blocos: unknown[]): string =>
  JSON.stringify(
    (blocos as BlocoDoc[]).map(function tira(b): unknown {
      const { id: _id, ...r } = b // eslint-disable-line @typescript-eslint/no-unused-vars
      return { ...r, children: (b.children ?? []).map(tira) }
    })
  )

/** colou aqui (destino) os blocos de um trecho recortado com o texto em outra página: grava esta
 *  página e as subpáginas passam a ser filhas dela, com "Movido para … — Desfazer".
 *  `idsColados`: os blocos que esta colagem pôs aqui (de cima, na ordem). */
export async function moverTrechoColado(
  editor: Editor,
  r: RecorteDeTexto,
  idsColados: string[]
): Promise<boolean> {
  const destino = paginaDoEditor(editor)
  if (!destino || !idsColados.length || !r.trecho) return false
  tirarDoRecorteDeTexto(r.ids)
  const colados = (): Doc =>
    copiar(
      idsColados.map((id) => editor.getBlock(id)).filter((b): b is Bloco => !!b)
    ) as unknown as Doc
  const volta: VoltaDoTrecho = { trecho: r.trecho, colados: semIdsJ(colados()) }
  return moverComSeguranca(
    r.origem,
    [],
    destino,
    async () => {
      const doc = documento(editor)
      await gravarPagina(destino, doc)
      atualizarBusca(destino, doc)
      aoTocar(destino)
      return idsColados
    },
    colados,
    [],
    volta
  )
}

/** Desfazer do trecho: põe de volta na origem (exato, se der; senão os blocos como estão no
 *  destino, perto de onde estavam). Devolve os ids (no destino) que podem sair de lá. */
async function devolverTrecho(
  origem: string,
  v: VoltaDoTrecho,
  blocos: { idDestino: string; lugar?: Lugar; bloco: BlocoDoc }[]
): Promise<string[]> {
  const intactos =
    blocos.length === (JSON.parse(v.colados) as unknown[]).length &&
    semIdsJ(blocos.map((b) => b.bloco)) === v.colados
  if (intactos && (await recolocarTrecho(origem, v.trecho))) return blocos.map((b) => b.idDestino)
  // não deu exato: os blocos (como estão no destino) logo depois de onde o trecho estava
  const [primeiro, ...resto] = blocos
  if (!primeiro) return []
  return devolverNaOrigem(origem, [
    { ...primeiro, lugar: v.trecho.lugar },
    ...resto.map((b) => ({ ...b, lugar: undefined }))
  ])
}

/** põe o trecho recortado de volta na origem, exatamente onde estava (o texto parcial dentro do
 *  parágrafo). Devolve false (sem mudar nada) se o lugar não existe mais ou mudou. Lança o erro
 *  se não gravar. */
async function recolocarTrecho(origem: string, t: TrechoDeTexto): Promise<boolean> {
  const aberto = editores.get(origem)
  const outro = aberto ?? [...editores.values()][0] // o esquema (tipos de bloco) é o mesmo em todos
  if (!outro) return false
  const schema = outro.pmSchema
  let doc: NoPM
  try {
    if (aberto) doc = aberto.prosemirrorView.state.doc
    else {
      const blocos = await lerMaisRecente(origem)
      if (!blocos) return false
      doc = docDeBlocos(blocos, schema)
    }
  } catch {
    return false
  }
  const pos = posicaoDaAncora(doc, t.ancora)
  if (pos === null) return false
  let passo: ReplaceStep
  const tf = new Transform(doc)
  try {
    passo = new ReplaceStep(pos, pos, Slice.fromJSON(schema, t.slice))
    if (tf.maybeStep(passo).failed) return false
  } catch {
    return false
  }
  if (aberto) {
    const view = aberto.prosemirrorView
    view.dispatch(view.state.tr.step(passo).setMeta('addToHistory', false))
    const novo = documento(aberto)
    try {
      await gravarPagina(origem, novo)
    } catch (e) {
      // não gravou: tira de novo (o trecho segue só no destino, como estava)
      const v = aberto.prosemirrorView
      v.dispatch(v.state.tr.step(passo.invert(doc)).setMeta('addToHistory', false))
      throw e
    }
    atualizarBusca(origem, novo)
  } else {
    const novo = docToBlocks(tf.doc) as unknown as Doc
    await gravarPaginaFechada(origem, novo)
    atualizarBusca(origem, novo)
  }
  aoTocar(origem)
  return true
}
