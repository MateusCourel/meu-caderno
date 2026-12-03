import { caminhoAte, naLixeira } from './util'

/* =========================================================
   BUSCA NO CONTEÚDO DE TODAS AS PÁGINAS
   - o texto de cada página fica guardado em memória (rápido)
   - ignora acentos e maiúsculas ("configuracao" acha "Configuração")
   ========================================================= */
/* eslint-disable @typescript-eslint/no-explicit-any */
const textos = new Map<string, string>()
let carregando: Promise<void> | null = null

export function carregarBusca(): Promise<void> {
  if (!carregando) {
    carregando = window.api.buscaTextos().then((r) => {
      for (const [id, t] of Object.entries(r)) if (!textos.has(id)) textos.set(id, t)
    })
  }
  return carregando
}

export function textoDosBlocos(blocos: any[]): string {
  const partes: string[] = []
  const inline = (c: any): void => {
    if (!c) return
    if (typeof c === 'string') partes.push(c)
    else if (Array.isArray(c)) {
      for (const x of c) {
        if (x?.type === 'link') inline(x.content)
        else if (typeof x?.text === 'string') partes.push(x.text)
      }
    } else if (c.type === 'tableContent') {
      for (const r of c.rows ?? []) for (const cel of r.cells ?? []) inline(cel?.type === 'tableCell' ? cel.content : cel)
    }
  }
  const percorrer = (bs: any[]): void => {
    for (const b of bs ?? []) {
      inline(b?.content)
      if (b?.props?.caption) partes.push(String(b.props.caption))
      if (b?.type === 'file' && b?.props?.name) partes.push(String(b.props.name)) // nome do arquivo anexado
      percorrer(b?.children)
      partes.push('\n')
    }
  }
  percorrer(blocos)
  return partes.join(' ').replace(/[ \t]+/g, ' ').trim()
}

/** chamado sempre que uma página é salva, para a busca ficar em dia */
export function atualizarBusca(id: string, blocos: unknown[]): void {
  textos.set(id, textoDosBlocos(blocos as any[]))
}

/* tira acentos e põe em minúsculas, mantendo o MESMO tamanho do texto (para achar a posição do trecho) */
function normalizar(s: string): string {
  let r = ''
  for (const ch of s) {
    const n = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const um = n.length === 1 ? n : (ch.toLowerCase()[0] ?? ch)
    r += ch.length === 2 ? um + um : um // emojis ocupam 2 posições
  }
  return r
}

export interface ResultadoBusca {
  id: string
  caminho: string
  trecho: [string, string, string] | null // antes, encontrado, depois
}

export function buscar(indice: Indice, consulta: string, limite = 40): ResultadoBusca[] {
  const termos = normalizar(consulta.trim()).split(/[\s\-_/]+/).filter(Boolean)
  const paginas = Object.values(indice.paginas).filter((p) => !naLixeira(indice, p.id))
  const caminho = (id: string): string =>
    caminhoAte(indice, id)
      .slice(0, -1)
      .map((p) => p.titulo || 'Sem título')
      .join(' / ')

  // sem nada digitado: páginas editadas por último
  if (!termos.length) {
    return paginas
      .sort((a, b) => b.atualizado - a.atualizado)
      .slice(0, 8)
      .map((p) => ({ id: p.id, caminho: caminho(p.id), trecho: null }))
  }

  const achados: (ResultadoBusca & { pontos: number })[] = []
  for (const p of paginas) {
    const titulo = normalizar(p.titulo || 'sem titulo')
    const original = textos.get(p.id) ?? ''
    const texto = normalizar(original)
    if (!termos.every((t) => titulo.includes(t) || texto.includes(t))) continue

    let pontos = 0
    for (const t of termos) {
      if (titulo.includes(t)) pontos += titulo.startsWith(t) ? 30 : 20
      pontos += Math.min(10, texto.split(t).length - 1)
    }
    pontos += Math.max(0, 5 - (Date.now() - p.atualizado) / (7 * 86_400_000)) // um pouco de peso para recentes

    let trecho: ResultadoBusca['trecho'] = null
    const termoNoTexto = termos.find((t) => texto.includes(t))
    if (termoNoTexto) {
      const k = texto.indexOf(termoNoTexto)
      const ini = Math.max(0, k - 50)
      const fim = Math.min(original.length, k + termoNoTexto.length + 90)
      trecho = [
        (ini > 0 ? '…' : '') + original.slice(ini, k).replace(/\s+/g, ' '),
        original.slice(k, k + termoNoTexto.length),
        original.slice(k + termoNoTexto.length, fim).replace(/\s+/g, ' ') + (fim < original.length ? '…' : '')
      ]
    }
    achados.push({ id: p.id, caminho: caminho(p.id), trecho, pontos })
  }
  return achados.sort((a, b) => b.pontos - a.pontos).slice(0, limite)
}