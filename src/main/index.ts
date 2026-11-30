import { app, BrowserWindow, dialog, protocol, net, shell, nativeTheme } from 'electron'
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
import { tratar, ouvir, protegerJanela, urlDev, caminhoIndexHtml } from './seguranca'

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

const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

interface BackupValidado {
  indice: Record<string, unknown>
  paginas: [string, string][] // [id, conteúdo já em JSON]
}

/* lê, descompacta e confere o backup inteiro. Não mexe em nada do cofre:
   se algo estiver errado, lança um erro com mensagem clara. */
async function lerBackupValidado(arquivo: string): Promise<BackupValidado> {
  const invalido = (motivo: string): Error =>
    new Error('Backup inválido: ' + motivo + ' Nada foi alterado no seu caderno.')

  let pacote: unknown
  try {
    const gz = await fs.readFile(arquivo)
    // limite para um arquivo malicioso não "explodir" na memória ao descompactar
    const texto = (await gunzipP(gz, { maxOutputLength: 512 * 1024 * 1024 })).toString('utf8')
    pacote = JSON.parse(texto)
  } catch {
    throw invalido('o arquivo está corrompido, não é um .gz do Meu Caderno ou é grande demais.')
  }

  if (!ehObjeto(pacote) || pacote.formato !== 'meu-caderno-backup')
    throw new Error('Esse arquivo não é um backup do Meu Caderno. Nada foi alterado no seu caderno.')

  // índice: { raiz: string[], paginas: { [id]: { id, pai, filhos, ... } } }
  const indice = pacote.indice
  if (!ehObjeto(indice)) throw invalido('o índice das páginas está ausente.')
  if (!Array.isArray(indice.raiz) || !indice.raiz.every(idValido))
    throw invalido('a lista de páginas principais do índice está com formato errado.')
  if (!ehObjeto(indice.paginas)) throw invalido('a lista de páginas do índice está com formato errado.')
  for (const [id, meta] of Object.entries(indice.paginas)) {
    if (!idValido(id)) throw invalido(`o índice tem uma página com id inválido ("${String(id).slice(0, 40)}").`)
    if (
      !ehObjeto(meta) ||
      meta.id !== id ||
      !(meta.pai === null || meta.pai === undefined || idValido(meta.pai)) ||
      !Array.isArray(meta.filhos) ||
      !meta.filhos.every(idValido)
    )
      throw invalido(`os dados da página "${id}" no índice estão com formato errado.`)
  }

  // conteúdo das páginas: { [id]: { blocos: [...] } }
  if (!ehObjeto(pacote.paginas)) throw invalido('o conteúdo das páginas está ausente.')
  const paginas: [string, string][] = []
  for (const [id, conteudo] of Object.entries(pacote.paginas)) {
    if (!idValido(id)) throw invalido(`há uma página com id inválido ("${String(id).slice(0, 40)}").`)
    if (!ehObjeto(conteudo) || !Array.isArray(conteudo.blocos))
      throw invalido(`o conteúdo da página "${id}" está com formato errado.`)
    paginas.push([id, JSON.stringify(conteudo)])
  }

  return { indice, paginas }
}

async function restaurarBackup(arquivo: string): Promise<void> {
  // 1) valida TUDO antes de tocar no cofre
  const { indice, paginas } = await lerBackupValidado(arquivo)

  // 2) segurança: guarda o estado atual como um backup novo
  if (existsSync(arqIndice())) await fazerBackup()

  // 3) grava as páginas restauradas numa pasta temporária dentro do cofre
  //    (mesmo disco, para a troca no fim ser um simples "renomear")
  const sufixo = randomBytes(4).toString('hex')
  const dirNovo = join(cofre(), 'paginas.restaurando-' + sufixo)
  const dirAntigo = join(cofre(), 'paginas.antigo-' + sufixo)
  try {
    await fs.mkdir(dirNovo)
    for (const [id, json] of paginas) await fs.writeFile(join(dirNovo, id + '.json'), json)
  } catch (e) {
    await fs.rm(dirNovo, { recursive: true, force: true }).catch(() => undefined)
    throw new Error(
      'Não consegui preparar a restauração (' + (e as Error).message + '). Nada foi alterado no seu caderno.',
      { cause: e }
    )
  }

  // 4) troca as pastas: paginas -> paginas.antigo, paginas.restaurando -> paginas
  try {
    await fs.rename(dirPaginas(), dirAntigo)
  } catch (e) {
    await fs.rm(dirNovo, { recursive: true, force: true }).catch(() => undefined)
    throw new Error(
      'Não consegui substituir as páginas (' +
        (e as Error).message +
        '). Feche programas que possam estar usando a pasta do cofre (OneDrive, antivírus, Explorer) e tente de novo. Nada foi alterado no seu caderno.',
      { cause: e }
    )
  }
  try {
    await fs.rename(dirNovo, dirPaginas())
    await gravarAtomico(arqIndice(), JSON.stringify(indice))
  } catch (e) {
    // desfaz: devolve a pasta antiga para o lugar (o índice antigo não foi trocado)
    await fs.rm(dirPaginas(), { recursive: true, force: true }).catch(() => undefined)
    await fs.rename(dirAntigo, dirPaginas()).catch(() => undefined)
    await fs.rm(dirNovo, { recursive: true, force: true }).catch(() => undefined)
    throw new Error(
      'A restauração falhou no meio (' + (e as Error).message + ') e foi desfeita. Suas páginas atuais continuam como estavam.',
      { cause: e }
    )
  }
  // deu certo: descarta as páginas antigas (elas estão no backup feito no passo 2)
  await fs.rm(dirAntigo, { recursive: true, force: true }).catch(() => undefined)
  alterado = true

  // 5) traz de volta anexos que estiverem faltando (pasta "anexos" ao lado da pasta "versoes").
  //    As páginas já foram restauradas: um anexo com problema não desfaz a restauração.
  const anexosBk = join(dirname(dirname(arquivo)), 'anexos')
  if (existsSync(anexosBk)) {
    for (const f of await fs.readdir(anexosBk).catch(() => [] as string[])) {
      const d = join(dirAnexos(), basename(f))
      if (!existsSync(d))
        await fs.copyFile(join(anexosBk, f), d).catch((e) => console.error('Anexo não restaurado', f, e))
    }
  }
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
  tratar('cofre:info', () => ({
    cofre: cofre(),
    portatil: PORTATIL,
    backup: config.backup
  }))

  tratar('indice:ler', async () => {
    if (!existsSync(arqIndice())) return null
    return JSON.parse(await fs.readFile(arqIndice(), 'utf8'))
  })
  tratar('indice:salvar', async (_e, indice: unknown) => {
    await gravarAtomico(arqIndice(), JSON.stringify(indice))
    alterado = true
  })

  tratar('pagina:ler', async (_e, id: unknown) => {
    if (!idValido(id)) return null
    const arq = join(dirPaginas(), id + '.json')
    if (!existsSync(arq)) return null
    return JSON.parse(await fs.readFile(arq, 'utf8')).blocos ?? null
  })
  tratar('pagina:salvar', async (_e, id: unknown, blocos: unknown) => {
    if (!idValido(id)) throw new Error('id inválido')
    await gravarAtomico(join(dirPaginas(), id + '.json'), JSON.stringify({ blocos }))
    alterado = true
  })
  tratar('pagina:apagar', async (_e, id: unknown) => {
    if (!idValido(id)) return
    await fs.unlink(join(dirPaginas(), id + '.json')).catch(() => undefined)
    alterado = true
  })

  tratar('anexo:salvar', async (_e, dados: Uint8Array, ext: string) => {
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

  tratar('cofre:escolher', async () => {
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
  tratar('cofre:abrir', () => shell.openPath(cofre()))

  tratar('backup:agora', () => fazerBackup())
  tratar('backup:ativo', (_e, ativo: boolean) => {
    config.backup.ativo = !!ativo
    salvarConfig()
  })
  tratar('backup:escolherPasta', async () => {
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
  tratar('backup:abrirPasta', async () => {
    await fs.mkdir(config.backup.pasta, { recursive: true })
    return shell.openPath(config.backup.pasta)
  })
  tratar('backup:restaurar', async () => {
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

  tratar('tema:definir', (_e, tema: string) => {
    nativeTheme.themeSource = tema === 'escuro' ? 'dark' : tema === 'claro' ? 'light' : 'system'
  })  
  // ===== imagens da internet (capas) =====
  tratar('web:baixarImagem', async (_e, url: unknown) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Use um link que comece com https://')
    const r = await net.fetch(url)
    if (!r.ok) throw new Error('Não consegui baixar a imagem (erro ' + r.status + ')')
    const tipo = (r.headers.get('content-type') || '').split(';')[0].trim()
    if (!tipo.startsWith('image/')) throw new Error('Esse link não aponta para uma imagem')
    const dados = new Uint8Array(await r.arrayBuffer())
    if (dados.length > 25 * 1024 * 1024) throw new Error('Imagem muito grande (máximo 25 MB)')
    return { dados, tipo }
  })

  tratar('galeria:listar', async (_e, pagina: unknown) => {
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
let fechando = false // já pediu para salvar (ou o diálogo está aberto): ignora novos cliques no X
let pedidoSalvar = 0 // número do último pedido, para ignorar respostas atrasadas
let timerSalvar: NodeJS.Timeout | undefined
const ESPERA_SALVAR = 10_000

/* pede para a interface gravar tudo; a resposta chega em 'app:resultado-salvar' */
function pedirSalvarAntesDeFechar(): void {
  const n = ++pedidoSalvar
  clearTimeout(timerSalvar)
  timerSalvar = setTimeout(() => {
    void respostaSalvar(n, { ok: false, motivo: 'o app não respondeu a tempo ao pedido de salvar.' })
  }, ESPERA_SALVAR)
  win?.webContents.send('app:salvar-tudo', n)
}

function fecharDeVez(): void {
  podeFechar = true
  win?.close()
}

async function respostaSalvar(n: number, r: { ok: boolean; motivo?: string }): Promise<void> {
  if (n !== pedidoSalvar || !fechando || !win) return // resposta velha ou janela já fechada
  clearTimeout(timerSalvar)
  pedidoSalvar++ // invalida o timer/resposta que ainda possam chegar deste pedido
  if (r.ok) return fecharDeVez()

  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Meu Caderno',
    message: 'Não foi possível salvar suas últimas alterações.',
    detail: `Motivo: ${r.motivo || 'erro desconhecido'}\n\nSe fechar agora, o que não foi gravado será perdido.`,
    buttons: ['Tentar de novo', 'Fechar mesmo assim', 'Cancelar'],
    defaultId: 0, // Enter = tentar de novo
    cancelId: 2, // Esc / X do diálogo = cancelar
    noLink: true
  })
  if (response === 0) pedirSalvarAntesDeFechar()
  else if (response === 1) fecharDeVez()
  else fechando = false // cancelar: volta ao app
}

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

  // a janela nunca sai da interface do app; links https abrem no navegador
  protegerJanela(win)

  // antes de fechar, pede para a interface salvar o que estiver pendente;
  // se falhar, pergunta ao usuário em vez de fechar em silêncio
  win.on('close', (e) => {
    if (podeFechar) return
    e.preventDefault()
    if (fechando) return
    fechando = true
    pedirSalvarAntesDeFechar()
  })
  win.on('closed', () => {
    win = null
  })

  const dev = urlDev()
  if (dev) {
    win.loadURL(dev)
  } else {
    win.loadFile(caminhoIndexHtml)
  }
}

ouvir('app:resultado-salvar', (_e, n, ok, motivo) => {
  if (typeof n !== 'number') return
  void respostaSalvar(n, { ok: ok === true, motivo: typeof motivo === 'string' ? motivo.slice(0, 500) : undefined })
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
