import type { PartialBlock } from '@blocknote/core'

export const novoId = (): string => crypto.randomUUID()

export function criarMeta(id: string, pai: string | null, titulo = '', icone = '📄'): PaginaMeta {
  const agora = Date.now()
  return { id, titulo, icone, pai, filhos: [], favorito: false, criado: agora, atualizado: agora }
}

export const indiceVazio = (): Indice => ({ versao: 1, raiz: [], paginas: {}, tema: 'sistema' })

/** a página (ou algum "pai" dela) está na lixeira? */
export function naLixeira(i: Indice, id: string): boolean {
  return caminhoAte(i, id).some((p) => p.lixeira)
}

/** id + todos os descendentes */
export function subarvore(i: Indice, id: string): string[] {
  const p = i.paginas[id]
  if (!p) return []
  return [id, ...p.filhos.flatMap((f) => subarvore(i, f))]
}

/** caminho da raiz até a página (para a "trilha" no topo) */
export function caminhoAte(i: Indice, id: string): PaginaMeta[] {
  const c: PaginaMeta[] = []
  let p: PaginaMeta | undefined = i.paginas[id]
  while (p && c.length < 100) {
    c.unshift(p)
    p = p.pai ? i.paginas[p.pai] : undefined
  }
  return c
}

export function primeiraVisivel(i: Indice, ignorar: string[] = []): string | null {
  return (
    i.raiz.find((id) => i.paginas[id] && !i.paginas[id].lixeira && !ignorar.includes(id)) ?? null
  )
}

/** tira a página da lista de filhos do pai (ou da raiz) */
export function desligarDoPai(i: Indice, id: string): void {
  const p = i.paginas[id]
  const lista = p?.pai && i.paginas[p.pai] ? i.paginas[p.pai].filhos : i.raiz
  const pos = lista.indexOf(id)
  if (pos >= 0) lista.splice(pos, 1)
}

/** tira a página da Lixeira: volta ao mesmo lugar; se o pai sumiu ou está na Lixeira, vai
 *  para o nível principal */
export function tirarDaLixeira(i: Indice, id: string): void {
  const p = i.paginas[id]
  if (!p) return
  delete p.lixeira
  if (p.pai && (!i.paginas[p.pai] || naLixeira(i, p.pai))) {
    desligarDoPai(i, id)
    p.pai = null
    i.raiz.push(id)
  }
}

export const tamanhoLegivel = (b: number): string =>
  b < 1024
    ? b + ' B'
    : b < 1024 ** 2
      ? (b / 1024).toFixed(1) + ' KB'
      : (b / 1024 ** 2).toFixed(1) + ' MB'

export const BOAS_VINDAS: PartialBlock[] = [
  {
    type: 'paragraph',
    content:
      'Este é o seu caderno. Tudo fica salvo em arquivos no seu computador — sem nuvem e sem limite de texto.'
  },
  { type: 'heading', props: { level: 2 }, content: 'Primeiros passos' },
  {
    type: 'bulletListItem',
    content:
      "Digite '/' para escolher o tipo de bloco (títulos, listas, tarefas, código, tabela, imagem...)"
  },
  {
    type: 'bulletListItem',
    content: 'Arraste os blocos pela alça ⋮⋮ que aparece à esquerda quando você passa o mouse'
  },
  { type: 'bulletListItem', content: 'Selecione um texto para formatar (negrito, cores, link...)' },
  {
    type: 'bulletListItem',
    content: 'Cole imagens com Ctrl+V — elas são comprimidas automaticamente'
  },
  { type: 'bulletListItem', content: 'Ctrl+N cria uma página nova • Ctrl+, abre as configurações' },
  {
    type: 'bulletListItem',
    content: 'Ctrl+K busca em todas as páginas • Ctrl+F procura um texto só nesta página'
  },
  {
    type: 'bulletListItem',
    content:
      'Clique com o botão direito para recortar, copiar, colar e corrigir as palavras sublinhadas em vermelho'
  },
  { type: 'heading', props: { level: 2 }, content: 'Seus dados' },
  {
    type: 'paragraph',
    content:
      'Em ⚙ Configurações você vê a pasta do cofre e os backups automáticos (a cada 30 minutos e ao fechar o app).'
  },
  { type: 'checkListItem', content: 'Abrir as Configurações e conferir a pasta de backup' }
]
