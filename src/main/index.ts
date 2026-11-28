import { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, nativeTheme } from 'electron'
import { join, basename, dirname } from 'path'
import { promises as fs, existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { pathToFileURL } from 'url'
import { createHash, randomBytes } from 'crypto'
import { gzip, gunzip } from 'zlib'
import { promisify } from 'util'
import { registrarImagens } from './imagens'
import { registrarNotion } from './notion'
import { registrarIA } from './ia'
import { registrarExportar } from './exportar'
import { registrarBusca } from './busca'

const gzipP = promisify(gzip)
const gunzipP = promisify(gunzip)

/* =========================================================
   CONFIGURAÇÃO (onde fica o cofre e o backup)
   - Versão portátil: tudo ao lado do .exe
   - Versão instalada: Documentos\Meu Caderno
   ========================================================= */
interface Config {
  cofre: string
  backup: { pasta: string; ativo: boolean; ultimo?: number; erro?: string }
}

const PORTATIL = !!process.env.PORTABLE_EXECUTABLE_DIR
let config: Config
let arqConfig = ''
let win: BrowserWindow | null = null
let alterado = false // houve mudança desde o último backup?

function carregarConfig(): void {
  const base = PORTATIL ? process.env.PORTABLE_EXECUTABLE_DIR! : app.getPath('userData')
  arqConfig = join(base, PORTATIL ? 'meu-caderno-config.json' : 'config.json')
  const docs = app.getPath('documents')
  const oneDrive = process.env.OneDrive || process.env.OneDriveConsumer
  const padrao: Config = {
    cofre: PORTATIL ? join(base, 'Cofre') : join(docs, 'Meu Caderno'),
    backup: {
      pasta: join(oneDrive || docs, 'Backup Meu Caderno'),
      ativo: true
    }
  }
  try {
    const lido = JSON.parse(readFileSync(arqConfig, 'utf8')) as Partial<Config>
    config = { ...padrao, ...lido, backup: { ...padrao.backup, ...(lido.backup || {}) } }
  } catch {
    config = padrao
  }
  salvarConfig()
  prepararCofre()
}

function salvarConfig(): void {
  try {
    mkdirSync(dirname(arqConfig), { recursive: true })
    writeFileSync(arqConfig, JSON.stringify(config, null, 2))
  } catch (e) {
    console.error('Não consegui salvar a configuração', e)
  }
}

const cofre = (): string => config.cofre
const dirPaginas = (): string => join(cofre(), 'paginas')
const dirAnexos = (): string => join(cofre(), 'anexos')
const arqIndice = (): string => join(cofre(), 'indice.json')

function prepararCofre(): void {
  mkdirSync(dirPaginas(), { recursive: true })
  mkdirSync(dirAnexos(), { recursive: true })
}

/* grava num arquivo temporário e depois renomeia: se faltar luz no meio, o arquivo antigo continua inteiro */
async function gravarAtomico(arq: string, dados: string | Buffer): Promise<void> {
  const tmp = arq + '.' + randomBytes(4).toString('hex') + '.tmp'
  await fs.writeFile(tmp, dados)
  try {
    await fs.rename(tmp, arq)
  } catch {
    await fs.writeFile(arq, dados)
    await fs.unlink(tmp).catch(() => undefined)
  }
}

const idValido = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(id)

/* =========================================================
   BACKUP
   - Textos: um único .json.gz por backup (texto comprime muito, fica pequeno)
   - Anexos/imagens: copiados só uma vez (o nome é o "hash" do conteúdo, então nunca mudam)
   - Rotação: últimos 10 + 1 por dia (30 dias) + 1 por mês (12 meses)
   ========================================================= */
function carimbo(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
}

interface ResultadoBackup {
  arquivo: string
  tamanho: number
  novosAnexos: number
}

let backupRodando: Promise<ResultadoBackup> | null = null

function fazerBackup(): Promise<ResultadoBackup> {
  if (!backupRodando) {
    backupRodando = executarBackup().finally(() => {
      backupRodando = null
    })
  }
  return backupRodando
}

async function executarBackup(): Promise<ResultadoBackup> {
  const destino = config.backup.pasta
  try {
    const dirVersoes = join(destino, 'versoes')
    const dirAnexosBk = join(destino, 'anexos')
    await fs.mkdir(dirVersoes, { recursive: true })
    await fs.mkdir(dirAnexosBk, { recursive: true })

    const indice = existsSync(arqIndice())
      ? JSON.parse(await fs.readFile(arqIndice(), 'utf8'))
      : null
    const paginas: Record<string, unknown> = {}
    for (const f of await fs.readdir(dirPaginas())) {
      if (!f.endsWith('.json')) continue
      try {
        paginas[f.slice(0, -5)] = JSON.parse(await fs.readFile(join(dirPaginas(), f), 'utf8'))
      } catch {
        /* página corrompida: ignora */
      }
    }
    const pacote = { formato: 'meu-caderno-backup', versao: 1, criado: Date.now(), indice, paginas }
    const gz = await gzipP(Buffer.from(JSON.stringify(pacote)), { level: 9 })
    const nome = 'caderno-' + carimbo() + '.json.gz'
    await gravarAtomico(join(dirVersoes, nome), gz)

    let novosAnexos = 0
    for (const f of await fs.readdir(dirAnexos())) {
      const d = join(dirAnexosBk, f)
      if (!existsSync(d)) {
        await fs.copyFile(join(dirAnexos(), f), d)
        novosAnexos++
      }
    }

    await rotacionar(dirVersoes)
    config.backup.ultimo = Date.now()
    delete config.backup.erro
    salvarConfig()
    alterado = false
    return { arquivo: nome, tamanho: gz.length, novosAnexos }
  } catch (e) {
    config.backup.erro = (e as Error).message
    salvarConfig()
    throw e
  }
}

async function rotacionar(pasta: string): Promise<void> {
  const arqs = (await fs.readdir(pasta))
    .filter((f) => /^caderno-\d{4}-\d{2}-\d{2}_.+\.json\.gz$/.test(f))
    .sort()
    .reverse()
  const manter = new Set(arqs.slice(0, 10))
  const dias = new Set<string>()
  const meses = new Set<string>()
  for (const f of arqs) {
    const dia = f.slice(8, 18)
    const mes = f.slice(8, 15)
    if (!dias.has(dia) && dias.size < 30) {
      dias.add(dia)
      manter.add(f)
    }
    if (!meses.has(mes) && meses.size < 12) {
      meses.add(mes)
      manter.add(f)
    }
  }
  for (const f of arqs) if (!manter.has(f)) await fs.unlink(join(pasta, f)).catch(() => undefined)
}

async function restaurarBackup(arquivo: string): Promise<void> {
  const pacote = JSON.parse((await gunzipP(await fs.readFile(arquivo))).toString('utf8'))
  if (pacote?.formato !== 'meu-caderno-backup' || !pacote.indice)
    throw new Error('Esse arquivo não é um backup do Meu Caderno.')

  // segurança: antes de restaurar, guarda o estado atual como um backup novo
  if (existsSync(arqIndice())) await fazerBackup()

  for (const f of await fs.readdir(dirPaginas()))
    await fs.unlink(join(dirPaginas(), f)).catch(() => undefined)
  for (const [id, conteudo] of Object.entries(pacote.paginas as Record<string, unknown>)) {
    if (idValido(id))
      await gravarAtomico(join(dirPaginas(), id + '.json'), JSON.stringify(conteudo))
  }
  await gravarAtomico(arqIndice(), JSON.stringify(pacote.indice))

  // traz de volta anexos que estiverem faltando (pasta "anexos" ao lado da pasta "versoes")
  const anexosBk = join(dirname(dirname(arquivo)), 'anexos')
  if (existsSync(anexosBk)) {
    for (const f of await fs.readdir(anexosBk)) {
      const d = join(dirAnexos(), f)
      if (!existsSync(d)) await fs.copyFile(join(anexosBk, f), d)
    }
  }
  alterado = true
}

/* =========================================================
   PROTOCOLO cofre://anexo/<arquivo>  (mostra imagens do cofre no editor)
   ========================================================= */
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cofre',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }
])

/* =========================================================
   IPC (a "ponte" entre a interface e os arquivos)
   ========================================================= */
function registrarIPC(): void {
  ipcMain.handle('cofre:info', () => ({
    cofre: cofre(),
    portatil: PORTATIL,
    backup: config.backup
  }))

  ipcMain.handle('indice:ler', async () => {
    if (!existsSync(arqIndice())) return null
    return JSON.parse(await fs.readFile(arqIndice(), 'utf8'))
  })
  ipcMain.handle('indice:salvar', async (_e, indice: unknown) => {
    await gravarAtomico(arqIndice(), JSON.stringify(indice))
    alterado = true
  })

  ipcMain.handle('pagina:ler', async (_e, id: unknown) => {
    if (!idValido(id)) return null
    const arq = join(dirPaginas(), id + '.json')
    if (!existsSync(arq)) return null
    return JSON.parse(await fs.readFile(arq, 'utf8')).blocos ?? null
  })
  ipcMain.handle('pagina:salvar', async (_e, id: unknown, blocos: unknown) => {
    if (!idValido(id)) throw new Error('id inválido')
    await gravarAtomico(join(dirPaginas(), id + '.json'), JSON.stringify({ blocos }))
    alterado = true
  })
  ipcMain.handle('pagina:apagar', async (_e, id: unknown) => {
    if (!idValido(id)) return
    await fs.unlink(join(dirPaginas(), id + '.json')).catch(() => undefined)
    alterado = true
  })

  ipcMain.handle('anexo:salvar', async (_e, dados: Uint8Array, ext: string) => {
    const buf = Buffer.from(dados)
    const hash = createHash('sha256').update(buf).digest('hex').slice(0, 32)
    const nome =
      hash +
      '.' +
      (String(ext)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 8) || 'bin')
    const arq = join(dirAnexos(), nome)
    if (!existsSync(arq)) await fs.writeFile(arq, buf) // mesmo conteúdo = mesmo arquivo (não duplica)
    alterado = true
    return 'cofre://anexo/' + nome
  })

  ipcMain.handle('cofre:escolher', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Escolha a pasta do cofre',
      defaultPath: cofre(),
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths[0]) return false
    config.cofre = r.filePaths[0]
    prepararCofre()
    salvarConfig()
    return true
  })
  ipcMain.handle('cofre:abrir', () => shell.openPath(cofre()))

  ipcMain.handle('backup:agora', () => fazerBackup())
  ipcMain.handle('backup:ativo', (_e, ativo: boolean) => {
    config.backup.ativo = !!ativo
    salvarConfig()
  })
  ipcMain.handle('backup:escolherPasta', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Escolha onde guardar os backups',
      defaultPath: config.backup.pasta,
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths[0]) return false
    config.backup.pasta = r.filePaths[0]
    salvarConfig()
    return true
  })
  ipcMain.handle('backup:abrirPasta', async () => {
    await fs.mkdir(config.backup.pasta, { recursive: true })
    return shell.openPath(config.backup.pasta)
  })
  ipcMain.handle('backup:restaurar', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Escolha o backup para restaurar',
      defaultPath: join(config.backup.pasta, 'versoes'),
      filters: [{ name: 'Backup do Meu Caderno', extensions: ['gz'] }],
      properties: ['openFile']
    })
    if (r.canceled || !r.filePaths[0]) return false
    await restaurarBackup(r.filePaths[0])
    return true
  })

  ipcMain.handle('tema:definir', (_e, tema: string) => {
    nativeTheme.themeSource = tema === 'escuro' ? 'dark' : tema === 'claro' ? 'light' : 'system'
  })  
  // ===== imagens da internet (capas) =====
  ipcMain.handle('web:baixarImagem', async (_e, url: unknown) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Use um link que comece com https://')
    const r = await net.fetch(url)
    if (!r.ok) throw new Error('Não consegui baixar a imagem (erro ' + r.status + ')')
    const tipo = (r.headers.get('content-type') || '').split(';')[0].trim()
    if (!tipo.startsWith('image/')) throw new Error('Esse link não aponta para uma imagem')
    const dados = new Uint8Array(await r.arrayBuffer())
    if (dados.length > 25 * 1024 * 1024) throw new Error('Imagem muito grande (máximo 25 MB)')
    return { dados, tipo }
  })

  ipcMain.handle('galeria:listar', async (_e, pagina: unknown) => {
    const p = Math.max(1, Math.min(60, Number(pagina) || 1))
    const r = await net.fetch(`https://picsum.photos/v2/list?page=${p}&limit=24`)
    if (!r.ok) throw new Error('Galeria indisponível')
    const lista = (await r.json()) as { id: string; author: string }[]
    return lista.map((x) => ({ id: String(x.id), autor: String(x.author) }))
  })
}

/* =========================================================
   JANELA
   ========================================================= */
let podeFechar = false

function criarJanela(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    title: 'Meu Caderno',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#191919' : '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  win.on('ready-to-show', () => win?.show())

  // links externos abrem no navegador, nunca dentro do app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  // antes de fechar, pede para a interface salvar o que estiver pendente
  win.on('close', (e) => {
    if (podeFechar) return
    e.preventDefault()
    win?.webContents.send('app:salvar-tudo')
    setTimeout(() => {
      podeFechar = true
      win?.close()
    }, 3000)
  })
  win.on('closed', () => {
    win = null
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

ipcMain.on('app:pode-fechar', () => {
  podeFechar = true
  win?.close()
})

/* =========================================================
   INÍCIO
   ========================================================= */
if (!app.requestSingleInstanceLock()) {
  app.quit() // já tem um aberto: não deixa dois gravando no mesmo cofre
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.mateus.meucaderno')
    carregarConfig()

    protocol.handle('cofre', (req) => {
      const nome = basename(decodeURIComponent(new URL(req.url).pathname))
      return net.fetch(pathToFileURL(join(dirAnexos(), nome)).toString())
    })

    registrarIPC()
    registrarImagens()
    registrarNotion()
    registrarIA()
    registrarExportar(dirAnexos)
    registrarBusca(dirPaginas)
    criarJanela()

    // backup automático a cada 30 min (só se algo mudou)
    setInterval(
      () => {
        if (alterado && config.backup.ativo)
          fazerBackup().catch((e) => console.error('Backup falhou', e))
      },
      30 * 60 * 1000
    )
  })

  let saindo = false
  app.on('before-quit', (e) => {
    if (saindo || !alterado || !config.backup.ativo) return
    e.preventDefault()
    saindo = true
    fazerBackup()
      .catch((err) => console.error('Backup ao sair falhou', err))
      .finally(() => app.quit())
  })

  app.on('window-all-closed', () => app.quit())
}
