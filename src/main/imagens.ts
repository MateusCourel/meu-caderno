import { app, net } from 'electron'
import { tratar } from './seguranca'
import { join } from 'path'
import { readFileSync, writeFileSync } from 'fs'

/* =========================================================
   BUSCA DE IMAGENS PARA CAPAS
   - Pixabay (fotos boas, busca em português) → chave grátis
   - Openverse (Creative Commons) → funciona sem chave, qualidade variada
   - Picsum (fotos aleatórias) → quando não há termo de busca
   ========================================================= */
interface FotoBusca {
  id: string
  miniatura: string
  grande: string
  autor: string
  link: string
}
interface ResultadoBusca {
  fotos: FotoBusca[]
  temMais: boolean
  fonte: 'pixabay' | 'openverse' | 'picsum'
}

let chavePixabay = ''
const arqConfig = (): string =>
  join(process.env.PORTABLE_EXECUTABLE_DIR || app.getPath('userData'), 'meu-caderno-imagens.json')

function carregar(): void {
  try {
    chavePixabay = JSON.parse(readFileSync(arqConfig(), 'utf8')).pixabay || ''
  } catch {
    chavePixabay = ''
  }
}
function gravar(): void {
  try {
    writeFileSync(arqConfig(), JSON.stringify({ pixabay: chavePixabay }, null, 2))
  } catch (e) {
    console.error('Não consegui salvar a chave do Pixabay', e)
  }
}

/* o Pixabay pede que a mesma busca fique guardada por 24h (não repetir a consulta) */
const cache = new Map<string, { quando: number; resultado: ResultadoBusca }>()
const UM_DIA = 24 * 60 * 60 * 1000

async function buscarPixabay(
  termo: string,
  pagina: number,
  chave: string,
  porPagina = 24
): Promise<ResultadoBusca> {
  const u =
    'https://pixabay.com/api/?key=' +
    encodeURIComponent(chave) +
    '&q=' +
    encodeURIComponent(termo) +
    `&lang=pt&image_type=photo&orientation=horizontal&safesearch=true&per_page=${porPagina}&page=${pagina}`
  const r = await net.fetch(u)
  if (r.status === 400 || r.status === 401 || r.status === 403) {
    const texto = await r.text()
    if (/key/i.test(texto))
      throw new Error('A chave do Pixabay não foi aceita. Confira se copiou inteira.')
    throw new Error('O Pixabay recusou a busca (' + texto.slice(0, 80) + ').')
  }
  if (r.status === 429) throw new Error('Muitas buscas seguidas. Espere um minuto.')
  if (!r.ok) throw new Error('Pixabay indisponível (erro ' + r.status + ').')
  const j = (await r.json()) as {
    totalHits: number
    hits: {
      id: number
      user: string
      pageURL: string
      webformatURL: string
      largeImageURL: string
    }[]
  }
  return {
    fonte: 'pixabay',
    temMais: pagina * porPagina < j.totalHits,
    fotos: j.hits.map((h) => ({
      id: 'pb' + h.id,
      miniatura: h.webformatURL,
      grande: h.largeImageURL,
      autor: h.user,
      link: h.pageURL
    }))
  }
}

async function buscarOpenverse(termo: string, pagina: number): Promise<ResultadoBusca> {
  const u =
    'https://api.openverse.org/v1/images/?q=' +
    encodeURIComponent(termo) +
    `&page=${pagina}&page_size=20&aspect_ratio=wide`
  const r = await net.fetch(u, { headers: { 'User-Agent': 'MeuCaderno/1.0 (app pessoal)' } })
  if (r.status === 429)
    throw new Error('Muitas buscas seguidas. Espere um pouco ou conecte o Pixabay.')
  if (!r.ok) throw new Error('Busca indisponível (erro ' + r.status + ').')
  const j = (await r.json()) as {
    page_count?: number
    results: {
      id: string
      url: string
      thumbnail?: string
      creator?: string
      foreign_landing_url?: string
    }[]
  }
  return {
    fonte: 'openverse',
    temMais: pagina < Math.min(j.page_count ?? 1, 10),
    fotos: j.results.map((x) => ({
      id: 'ov' + x.id,
      miniatura: x.thumbnail || x.url,
      grande: x.url,
      autor: x.creator || 'autor desconhecido',
      link: x.foreign_landing_url || ''
    }))
  }
}

async function buscarPicsum(pagina: number): Promise<ResultadoBusca> {
  const r = await net.fetch(`https://picsum.photos/v2/list?page=${pagina}&limit=24`)
  if (!r.ok) throw new Error('Galeria indisponível.')
  const lista = (await r.json()) as { id: string; author: string }[]
  return {
    fonte: 'picsum',
    temMais: lista.length > 0,
    fotos: lista.map((x) => ({
      id: 'ps' + x.id,
      miniatura: `https://picsum.photos/id/${x.id}/320/180`,
      grande: `https://picsum.photos/id/${x.id}/1920/1080`,
      autor: String(x.author),
      link: ''
    }))
  }
}

export function registrarImagens(): void {
  carregar()

  tratar('imagens:buscar', async (_e, termo: unknown, pagina: unknown) => {
    const t = typeof termo === 'string' ? termo.trim().slice(0, 100) : ''
    const p = Math.max(1, Math.min(20, Number(pagina) || 1))
    const chaveCache = (chavePixabay ? 'pb' : 'ov') + '|' + t.toLowerCase() + '|' + p
    const guardado = cache.get(chaveCache)
    if (guardado && Date.now() - guardado.quando < UM_DIA) return guardado.resultado
    try {
      let resultado: ResultadoBusca
      if (!t) resultado = await buscarPicsum(p)
      else if (chavePixabay) resultado = await buscarPixabay(t, p, chavePixabay)
      else resultado = await buscarOpenverse(t, p)
      cache.set(chaveCache, { quando: Date.now(), resultado })
      return resultado
    } catch (e) {
      if (e instanceof Error && /chave|Pixabay|Muitas|\(erro/.test(e.message)) throw e
      throw new Error('Não consegui buscar imagens. Confira sua internet.', { cause: e })
    }
  })

  tratar('banco:status', () => !!chavePixabay)

  tratar('banco:salvarChave', async (_e, chave: unknown) => {
    const c = typeof chave === 'string' ? chave.trim() : ''
    if (c) await buscarPixabay('natureza', 1, c, 3) // testa a chave antes de salvar
    chavePixabay = c
    cache.clear()
    gravar()
    return !!c
  })
}
