import { dialog, BrowserWindow } from 'electron'
import { tratar } from './seguranca'
import { readFile } from 'fs/promises'
import { posix } from 'path'
import { unzipSync } from 'fflate'

/* =========================================================
   IMPORTAÇÃO DO NOTION (exportação "Markdown & CSV" em .zip)
   - .md  → páginas (a pasta com o mesmo nome guarda as subpáginas e imagens)
   - .csv → bancos de dados (viram uma página com tabela; cada linha vira subpágina)
   ========================================================= */
export const PREFIXO_IMG = 'https://importacao-notion.local/img/'
/* tem que ser igual à MARCA_DESTAQUE de src/renderer/src/importarNotion.ts */
const MARCA_DESTAQUE = ['⟦destaque:', '⟧'] as const
/* tem que ser igual à MARCA_PAGINA de src/renderer/src/importarNotion.ts: uma linha que é só
   um link para outra página (.md) da mesma exportação vira "⟦pagina:<chave em hex>⟧📄 Título",
   e a interface troca esse parágrafo pelo bloco "Página" apontando para a página importada */
const MARCA_PAGINA = ['⟦pagina:', '⟧'] as const
/* emoji no começo do callout (com variações: ❤️, 👍🏽, 👨‍💻...) e os espaços depois dele */
const RE_EMOJI_INICIAL =
  /^(\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|‍\p{Extended_Pictographic})*)\s*/u

interface PaginaImport {
  chave: string
  titulo: string
  pai: string | null
  md: string
}

let arquivos: Map<string, Uint8Array> | null = null
let imagens: string[] = []

const EXT_IMAGEM: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml'
}
const extDe = (nome: string): string => (nome.split('.').pop() || '').toLowerCase()
const ehImagem = (nome: string): boolean => extDe(nome) in EXT_IMAGEM

/* abre o zip (e zips dentro do zip, que o Notion às vezes gera) */
function abrirZip(buf: Uint8Array, mapa = new Map<string, Uint8Array>()): Map<string, Uint8Array> {
  const entradas = unzipSync(buf)
  for (const [nome, dados] of Object.entries(entradas)) {
    if (nome.endsWith('/') || nome.startsWith('__MACOSX')) continue
    if (nome.toLowerCase().endsWith('.zip')) abrirZip(dados, mapa)
    else mapa.set(nome.replace(/\\/g, '/'), dados)
  }
  return mapa
}

const decodificar = (u8: Uint8Array): string => new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '')

/* "Minha Página 1a2b3c...(32 caracteres)" → "Minha Página" */
const semId = (nome: string): string => nome.replace(/\s+[0-9a-f]{32}$/i, '').trim() || 'Sem título'

function decodificarUrl(u: string): string {
  try {
    return decodeURIComponent(u)
  } catch {
    return u
  }
}

/* registra uma imagem do zip e devolve um endereço provisório (trocado depois pelo do cofre) */
function registrarImagem(caminho: string): string {
  let i = imagens.indexOf(caminho)
  if (i < 0) {
    imagens.push(caminho)
    i = imagens.length - 1
  }
  return PREFIXO_IMG + i
}

function ajustarMarkdown(md: string, pastaDoArquivo: string): { titulo: string | null; md: string } {
  let titulo: string | null = null
  const linhas = md.replace(/\r\n/g, '\n').split('\n')
  if (linhas[0]?.startsWith('# ')) {
    titulo = linhas.shift()!.slice(2).trim()
    while (linhas.length && !linhas[0].trim()) linhas.shift()
  }
  let texto = linhas.join('\n')

  // callouts do Notion (<aside>💡 texto</aside>) viram citação com uma marca do emoji na
  // 1ª linha; a interface (importarNotion.ts) troca essa citação pelo bloco Destaque
  texto = texto.replace(/<aside>\s*([\s\S]*?)\s*<\/aside>/g, (_m, dentro: string) => {
    const emoji = RE_EMOJI_INICIAL.exec(dentro)
    const corpo = emoji ? dentro.slice(emoji[0].length) : dentro
    const linhas = corpo.split('\n')
    linhas[0] = `${MARCA_DESTAQUE[0]}${emoji?.[1] ?? ''}${MARCA_DESTAQUE[1]}` + linhas[0]
    return linhas.map((l) => '> ' + l).join('\n')
  })

  // imagens: ![alt](pasta/imagem.png)
  texto = texto.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt: string, url: string) => {
    if (/^https?:\/\//i.test(url)) return m
    const caminho = posix.normalize(posix.join(pastaDoArquivo, decodificarUrl(url)))
    if (arquivos?.has(caminho) && ehImagem(caminho)) return `![${alt}](${registrarImagem(caminho)})`
    return alt ? `*${alt}*` : ''
  })

  // linha que é SÓ um link para outra página (.md) desta exportação = subpágina do Notion:
  // marca para a interface trocar pelo bloco "Página" (a página de destino ainda nem tem id)
  texto = texto.replace(
    /^[ \t]*\[([^\]\n]+)\]\(([^)\n]+)\)[ \t]*$/gm,
    (m, rotulo: string, url: string) => {
      if (/^(https?:|mailto:)/i.test(url)) return m
      const caminho = posix.normalize(posix.join(pastaDoArquivo, decodificarUrl(url)))
      if (!caminho.toLowerCase().endsWith('.md') || !arquivos?.has(caminho)) return m
      const chave = Buffer.from(caminho.slice(0, -3), 'utf8').toString('hex')
      return `${MARCA_PAGINA[0]}${chave}${MARCA_PAGINA[1]}📄 ${rotulo}`
    }
  )

  // links para outras páginas/arquivos do export viram só texto
  texto = texto.replace(/(?<!!)\[([^\]]+)\]\(([^)]+)\)/g, (m, rotulo: string, url: string) => {
    if (/^(https?:|mailto:)/i.test(url)) return m
    const u = decodificarUrl(url).toLowerCase()
    if (u.endsWith('.md') || u.endsWith('.csv')) return '📄 ' + rotulo
    return rotulo
  })

  return { titulo, md: texto }
}

/* CSV simples (com aspas) → linhas e colunas */
function lerCsv(texto: string): string[][] {
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"'
        i++
      } else if (c === '"') aspas = false
      else campo += c
    } else if (c === '"') aspas = true
    else if (c === ',') {
      linha.push(campo)
      campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else campo += c
  }
  if (campo || linha.length) {
    linha.push(campo)
    linhas.push(linha)
  }
  return linhas.filter((l) => l.some((x) => x.trim()))
}

function csvParaTabela(texto: string): string {
  const linhas = lerCsv(texto)
  if (!linhas.length) return ''
  const colunas = Math.min(12, Math.max(...linhas.map((l) => l.length)))
  const celula = (s: string | undefined): string => (s || ' ').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ').trim() || ' '
  const fmt = (l: string[]): string => '| ' + Array.from({ length: colunas }, (_, i) => celula(l[i])).join(' | ') + ' |'
  return [fmt(linhas[0]), '| ' + Array(colunas).fill('---').join(' | ') + ' |', ...linhas.slice(1).map(fmt)].join('\n')
}

function montarPaginas(): PaginaImport[] {
  if (!arquivos) return []
  const nomes = [...arquivos.keys()]
  const temAll = new Set(nomes.filter((n) => n.endsWith('_all.csv')).map((n) => n.slice(0, -8)))
  const paginas = new Map<string, PaginaImport>()

  for (const nome of nomes) {
    const lower = nome.toLowerCase()
    if (lower.endsWith('.md')) {
      const chave = nome.slice(0, -3)
      const { titulo, md } = ajustarMarkdown(decodificar(arquivos.get(nome)!), posix.dirname(nome))
      paginas.set(chave, { chave, titulo: titulo || semId(posix.basename(chave)), pai: null, md })
    } else if (lower.endsWith('.csv')) {
      const ehAll = nome.endsWith('_all.csv')
      const chave = ehAll ? nome.slice(0, -8) : nome.slice(0, -4)
      if (!ehAll && temAll.has(chave)) continue // prefere a versão "_all" (tem todas as linhas)
      if (paginas.has(chave)) continue
      paginas.set(chave, {
        chave,
        titulo: semId(posix.basename(chave)),
        pai: null,
        md: csvParaTabela(decodificar(arquivos.get(nome)!))
      })
    }
  }

  // o "pai" é a página cujo nome é igual ao da pasta onde o arquivo está
  for (const p of paginas.values()) {
    const pasta = posix.dirname(p.chave)
    if (paginas.has(pasta)) p.pai = pasta
  }

  // pais antes dos filhos
  const profundidade = (p: PaginaImport): number => {
    let n = 0
    for (let atual = p; atual.pai && n < 50; atual = paginas.get(atual.pai)!) n++
    return n
  }
  return [...paginas.values()].sort((a, b) => profundidade(a) - profundidade(b) || a.chave.localeCompare(b.chave))
}

export function registrarNotion(): void {
  tratar('notion:abrir', async (e) => {
    const janela = BrowserWindow.fromWebContents(e.sender)
    const r = await dialog.showOpenDialog(janela!, {
      title: 'Escolha o .zip exportado do Notion',
      filters: [{ name: 'Exportação do Notion', extensions: ['zip'] }],
      properties: ['openFile']
    })
    if (r.canceled || !r.filePaths[0]) return null
    imagens = []
    arquivos = abrirZip(new Uint8Array(await readFile(r.filePaths[0])))
    const paginas = montarPaginas()
    if (!paginas.length) {
      arquivos = null
      throw new Error('Não achei páginas nesse .zip. Exporte do Notion no formato "Markdown & CSV".')
    }
    return { paginas, totalImagens: imagens.length }
  })

  tratar('notion:imagem', (_e, indice: unknown) => {
    const caminho = imagens[Number(indice)]
    const dados = caminho ? arquivos?.get(caminho) : undefined
    if (!caminho || !dados) return null
    return { dados, tipo: EXT_IMAGEM[extDe(caminho)] || 'application/octet-stream', nome: posix.basename(caminho) }
  })

  tratar('notion:fechar', () => {
    arquivos = null
    imagens = []
  })
}