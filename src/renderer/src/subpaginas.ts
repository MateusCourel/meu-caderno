import { useSyncExternalStore } from 'react'
import { criarMeta, desligarDoPai, naLixeira, subarvore, tirarDaLixeira } from './util'

/* =========================================================
   SUBPÁGINAS (bloco "Página") — o lado do ÍNDICE
   O índice (indice.json) continua sendo alterado SÓ pelo "alterar" do App.tsx; aqui ficam
   uma cópia somente leitura dele (para os blocos "Página" mostrarem ícone e título na hora)
   e as operações que o bloco precisa (criar subpágina, Lixeira, mudar de pai), todas feitas
   por esse mesmo "alterar".
   O bloco guarda só o id da página: título e ícone vêm sempre do índice.
   ========================================================= */

/** o mesmo "alterar" do App: muda o índice da memória e agenda a gravação */
type Alterar = (fn: (i: Indice) => void) => void

interface OpcoesApp {
  alterar: Alterar
  /** grava o índice agora (lança o erro se não gravar) */
  salvarIndice: () => Promise<void>
  /** abre a página */
  abrir: (id: string) => void
  /** abre a página na barra lateral (mostra os filhos dela) */
  expandir: (id: string) => void
}

let app: OpcoesApp | null = null

/** o App passa as funções dele ao abrir */
export function configurarSubpaginas(op: OpcoesApp): void {
  app = op
}

/* ---------- cópia do índice (somente leitura) ---------- */

let indiceAtual: Indice | null = null
const ouvintes = new Set<() => void>()

/** o App avisa a cada mudança do índice */
export function publicarIndice(i: Indice): void {
  if (i === indiceAtual) return
  indiceAtual = i
  for (const o of ouvintes) o()
}

/** índice atual (null antes de carregar) */
export const lerIndice = (): Indice | null => indiceAtual

/** para o React acompanhar o índice (os blocos "Página" se redesenham quando ele muda) */
export function useIndice(): Indice | null {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o)
      return () => ouvintes.delete(o)
    },
    () => indiceAtual
  )
}

/* ---------- subpáginas recortadas (Ctrl+X): marca só visual na barra lateral ----------
   Nunca vai para o índice: é só para a barra lateral mostrar o tracejado e a dica. */

let recortadas: ReadonlySet<string> = new Set()
const ouvintesRecorte = new Set<() => void>()

/** troca o conjunto das páginas recortadas (moverBlocos.ts junta o recorte dos ⠿ e o de texto) */
export function marcarRecortadas(ids: string[]): void {
  const novo = new Set(ids)
  if (novo.size === recortadas.size && [...novo].every((id) => recortadas.has(id))) return
  recortadas = novo
  for (const o of ouvintesRecorte) o()
}

/** para a barra lateral acompanhar as páginas recortadas */
export function useRecortadas(): ReadonlySet<string> {
  return useSyncExternalStore(
    (o) => {
      ouvintesRecorte.add(o)
      return () => ouvintesRecorte.delete(o)
    },
    () => recortadas
  )
}

/** situação da página de um bloco "Página" */
export type SituacaoPagina =
  | { estado: 'ok'; meta: PaginaMeta }
  | { estado: 'lixeira'; meta: PaginaMeta }
  | { estado: 'excluida' }

export function situacaoDaPagina(indice: Indice | null, id: string): SituacaoPagina {
  const meta = id ? indice?.paginas[id] : undefined
  if (!indice || !meta) return { estado: 'excluida' }
  return naLixeira(indice, id) ? { estado: 'lixeira', meta } : { estado: 'ok', meta }
}

/** o mesmo nome de arquivo que a exportação usa (src/main/exportar.ts, nomeSeguro) */
export const nomeDeArquivo = (titulo: string): string =>
  titulo
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'Sem título'

/** endereço do link no Markdown: "Meu Título.md" (espaços e parênteses codificados) */
export const linkDoArquivo = (titulo: string, ext = 'md'): string =>
  `${nomeDeArquivo(titulo)}.${ext}`.replace(/[ ()%]/g, (c) => encodeURIComponent(c))

/* ---------- operações (sempre pelo "alterar" do App) ---------- */

/** abre a página (clique no bloco) */
export function abrirPagina(id: string): void {
  app?.abrir(id)
}

/** grava o índice agora (lança o erro se não gravar; aí ele tenta de novo sozinho) */
export function salvarIndice(): Promise<void> {
  return app ? app.salvarIndice() : Promise.reject(new Error('o índice ainda não abriu'))
}

/** subpáginas novas no FIM dos filhos de `pai`, na ordem, e grava o índice (se `gravar`).
 *  Lança o erro se o pai não existe ou se o índice não gravar. */
export async function criarSubpaginas(
  pai: string,
  novas: { id: string; titulo: string }[],
  gravar = true
): Promise<void> {
  if (!app || !indiceAtual?.paginas[pai]) throw new Error('a página atual não está no índice')
  app.alterar((i) => {
    if (!i.paginas[pai]) return
    for (const n of novas) {
      i.paginas[n.id] = criarMeta(n.id, pai, n.titulo)
      i.paginas[pai].filhos.push(n.id)
    }
  })
  app.expandir(pai)
  if (gravar) await app.salvarIndice()
}

/** manda as páginas para a Lixeira (as subpáginas delas vão junto, como na barra lateral) */
export function mandarParaLixeira(ids: string[]): void {
  if (!ids.length) return
  const agora = Date.now()
  app?.alterar((i) => {
    for (const id of ids) if (i.paginas[id] && !i.paginas[id].lixeira) i.paginas[id].lixeira = agora
  })
}

/** tira as páginas da Lixeira (voltam ao mesmo lugar; se o pai sumiu, vão para o nível principal) */
export function restaurarDaLixeira(ids: string[]): void {
  if (!ids.length) return
  app?.alterar((i) => {
    for (const id of ids) tirarDaLixeira(i, id)
  })
}

/* ---------- mover blocos "Página" entre páginas: a subpágina muda de pai ---------- */

/** subpágina que mudou de pai (para o Desfazer devolver) */
export interface PaiAnterior {
  id: string
  pai: string | null
  /** posição entre os filhos do pai antigo (ou na raiz) */
  pos: number
}

/** ids das páginas dos blocos "Página" (com os filhos dos blocos), sem repetir */
export function paginasDosBlocos(blocos: unknown[]): string[] {
  const ids: string[] = []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const visitar = (bs: any[]): void => {
    for (const b of bs ?? []) {
      const id = b?.type === 'pagina' ? b.props?.pagina : undefined
      if (typeof id === 'string' && id && !ids.includes(id)) ids.push(id)
      visitar(b?.children)
    }
  }
  visitar(blocos as any[]) // eslint-disable-line @typescript-eslint/no-explicit-any
  return ids
}

/** os blocos "Página" que saíram de `origem` e foram para `destino`: a subpágina que era filha
 *  da origem passa a ser filha do destino (no fim). Página que já tinha mudado de lugar na barra
 *  lateral, ou que conteria o destino (ciclo), fica onde está: o bloco é só um link.
 *  Devolve o que mudou (para o Desfazer). */
export function mudarPaiDasSubpaginas(
  origem: string,
  destino: string,
  blocos: unknown[]
): PaiAnterior[] {
  const i = indiceAtual
  if (!app || !i || !i.paginas[destino]) return []
  const mudar = paginasDosBlocos(blocos).filter(
    (id) => i.paginas[id]?.pai === origem && !subarvore(i, id).includes(destino)
  )
  if (!mudar.length) return []
  const antes: PaiAnterior[] = mudar.map((id) => ({
    id,
    pai: origem,
    pos: i.paginas[origem]?.filhos.indexOf(id) ?? -1
  }))
  app.alterar((novo) => {
    for (const id of mudar) {
      const p = novo.paginas[id]
      if (!p || !novo.paginas[destino]) continue
      desligarDoPai(novo, id)
      p.pai = destino
      novo.paginas[destino].filhos.push(id)
    }
  })
  return antes
}

/** Desfazer do mover: as subpáginas que ainda estão no destino voltam ao pai e à posição
 *  de antes (se o pai antigo não existe mais, ficam onde estão) */
export function devolverPaiDasSubpaginas(destino: string, antes: PaiAnterior[]): void {
  if (!app || !antes.length) return
  app.alterar((i) => {
    // da menor posição para a maior: cada uma volta exatamente onde estava
    for (const a of [...antes].sort((x, y) => x.pos - y.pos)) {
      const p = i.paginas[a.id]
      if (!p || p.pai !== destino || !a.pai || !i.paginas[a.pai]) continue
      desligarDoPai(i, a.id)
      p.pai = a.pai
      const lista = i.paginas[a.pai].filhos
      lista.splice(a.pos >= 0 ? Math.min(a.pos, lista.length) : lista.length, 0, a.id)
    }
  })
}
