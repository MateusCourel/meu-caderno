import { app, BrowserWindow, dialog, shell } from 'electron'
import { promises as fs, existsSync } from 'fs'
import { basename, dirname, extname, join, resolve } from 'path'
import { randomBytes } from 'crypto'
import { tratar } from './seguranca'

/* =========================================================
   EXPORTAÇÃO (PDF, Word, Markdown, HTML, TXT)
   A interface monta o conteúdo; aqui só escolhemos onde salvar,
   embutimos/copiamos as imagens do cofre e geramos o PDF.
   ========================================================= */
const FILTROS: Record<string, { name: string; extensions: string[] }> = {
  pdf: { name: 'PDF', extensions: ['pdf'] },
  docx: { name: 'Documento do Word', extensions: ['docx'] },
  md: { name: 'Markdown', extensions: ['md'] },
  html: { name: 'Página HTML', extensions: ['html'] },
  txt: { name: 'Texto simples', extensions: ['txt'] }
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml'
}

const RE_ANEXO = /cofre:\/\/anexo\/([A-Za-z0-9._-]+)/g
let pastaAnexos = ''

/* arquivos que o app exportou nesta sessão: só esses podem ser abertos/mostrados
   (assim a interface não consegue pedir para abrir um caminho qualquer, como um .exe) */
const exportados = new Set<string>()
const chaveCaminho = (c: string): string =>
  process.platform === 'win32' ? resolve(c).toLowerCase() : resolve(c)

function caminhoExportado(caminho: unknown): string {
  if (typeof caminho !== 'string' || !exportados.has(chaveCaminho(caminho)))
    throw new Error('Esse arquivo não foi exportado pelo app nesta sessão.')
  return caminho
}

const nomeSeguro = (n: string): string =>
  n
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'Sem título'

async function escolherDestino(
  janela: BrowserWindow | null,
  nome: string,
  ext: string
): Promise<string | null> {
  const r = await dialog.showSaveDialog(janela!, {
    title: 'Exportar página',
    defaultPath: join(app.getPath('documents'), nomeSeguro(nome) + '.' + ext),
    filters: [FILTROS[ext]]
  })
  return r.canceled || !r.filePath ? null : r.filePath
}

/* troca cofre://anexo/imagem por data:...base64 (arquivo único, abre em qualquer lugar).
   Só imagens: um anexo (planilha, vídeo...) não é embutido, o HTML/PDF ficaria enorme */
async function embutirImagens(html: string): Promise<string> {
  const nomes = [...new Set([...html.matchAll(RE_ANEXO)].map((m) => m[1]))].filter(
    (n) => MIME[extname(n).slice(1).toLowerCase()]
  )
  const dados = new Map<string, string>()
  for (const nome of nomes) {
    try {
      const b = await fs.readFile(join(pastaAnexos, basename(nome)))
      const tipo = MIME[extname(nome).slice(1).toLowerCase()]
      dados.set(nome, `data:${tipo};base64,${b.toString('base64')}`)
    } catch {
      /* anexo sumiu: deixa como está */
    }
  }
  return html.replace(RE_ANEXO, (m, nome: string) => dados.get(nome) ?? m)
}

/* Markdown: copia as imagens para uma pasta ao lado do arquivo e ajusta os links */
async function copiarImagensMarkdown(md: string, destino: string): Promise<string> {
  const nomes = [...new Set([...md.matchAll(RE_ANEXO)].map((m) => m[1]))]
  if (!nomes.length) return md
  const base = basename(destino, extname(destino))
  const pasta = join(dirname(destino), base + '-imagens')
  await fs.mkdir(pasta, { recursive: true })
  for (const nome of nomes) {
    const origem = join(pastaAnexos, basename(nome))
    if (existsSync(origem)) await fs.copyFile(origem, join(pasta, basename(nome)))
  }
  return md.replace(
    RE_ANEXO,
    (_m, nome: string) => `./${encodeURIComponent(base + '-imagens')}/${nome}`
  )
}

async function gerarPdf(html: string, destino: string): Promise<void> {
  const tmp = join(app.getPath('temp'), 'meu-caderno-' + randomBytes(6).toString('hex') + '.html')
  await fs.writeFile(tmp, html, 'utf8')
  // janela invisível só para imprimir: sem Node, sem preload, sem JavaScript (o HTML também
  // traz a política de segurança do exportado: nenhum script)
  const janela = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false
    }
  })
  try {
    await janela.loadFile(tmp)
    const pdf = await janela.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0.6, bottom: 0.6, left: 0.7, right: 0.7 }
    })
    await fs.writeFile(destino, pdf)
  } finally {
    janela.destroy()
    await fs.unlink(tmp).catch(() => undefined)
  }
}

export function registrarExportar(dirAnexos: () => string): void {
  tratar(
    'exportar:salvar',
    async (e, nome: string, formato: string, conteudo: string | Uint8Array) => {
      if (!FILTROS[formato]) throw new Error('Formato desconhecido: ' + formato)
      pastaAnexos = dirAnexos()
      const destino = await escolherDestino(
        BrowserWindow.fromWebContents(e.sender),
        String(nome),
        formato
      )
      if (!destino) return null

      if (formato === 'docx') {
        await fs.writeFile(destino, Buffer.from(conteudo as Uint8Array))
      } else if (formato === 'pdf') {
        await gerarPdf(await embutirImagens(String(conteudo)), destino)
      } else if (formato === 'html') {
        await fs.writeFile(destino, await embutirImagens(String(conteudo)), 'utf8')
      } else if (formato === 'md') {
        await fs.writeFile(destino, await copiarImagensMarkdown(String(conteudo), destino), 'utf8')
      } else {
        await fs.writeFile(destino, String(conteudo), 'utf8')
      }
      exportados.add(chaveCaminho(destino)) // só depois de gravar com sucesso
      return destino
    }
  )

  // lê uma imagem do cofre (usado para colocar imagens no Word)
  tratar('anexo:ler', async (_e, url: unknown) => {
    const m = typeof url === 'string' ? /^cofre:\/\/anexo\/([A-Za-z0-9._-]+)$/.exec(url) : null
    if (!m) return null
    try {
      const dados = new Uint8Array(await fs.readFile(join(dirAnexos(), basename(m[1]))))
      return {
        dados,
        tipo: MIME[extname(m[1]).slice(1).toLowerCase()] || 'application/octet-stream'
      }
    } catch {
      return null
    }
  })

  tratar('exportar:abrir', (_e, caminho: unknown) => shell.openPath(caminhoExportado(caminho)))
  tratar('exportar:mostrar', (_e, caminho: unknown) =>
    shell.showItemInFolder(caminhoExportado(caminho))
  )
}
