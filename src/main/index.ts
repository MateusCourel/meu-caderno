import { app, BrowserWindow, dialog, protocol, net, shell, nativeTheme, session } from 'electron'
import { join, basename, dirname } from 'path'
import { promises as fs, existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { pathToFileURL } from 'url'
import { randomBytes } from 'crypto'
import { gzip, gunzip } from 'zlib'
import { promisify } from 'util'
import { aguardarFila, gravarAtomico } from './gravacao' // fila por arquivo + fsync + tentativas no renomear
import { registrarImagens } from './imagens'
import { registrarNotion } from './notion'
import { registrarIA } from './ia'
import { registrarExportar } from './exportar'
import { registrarBusca, textoDosBlocos } from './busca'
import { aplicarAtualizacao, registrarAtualizacao } from './atualizacao'
import type { ResultadoInstalar } from './atualizacao'
import { DA_LOJA, NA_LOJA_REAL, pastaPortatil } from './loja'
import {
  tratar,
  ouvir,
  protegerJanela,
  protegerPermissoes,
  urlDev,
  caminhoIndexHtml
} from './seguranca'
import { baixarImagemSegura, ErroDownload, extensaoDoTipo } from './download'
import { LIMITE_BACKUP_DESCOMPACTADO } from './limites'
import {
  abrirAnexo,
  gravarAnexo,
  gravarConvertido,
  mostrarAnexo,
  mostrarSalvo,
  salvarAnexoComo
} from './anexos'

const gzipP = promisify(gzip)
const gunzipP = promisify(gunzip)

/* =========================================================
   CONFIGURAÇÃO (onde fica o cofre e o backup)
   - Versão portátil: tudo ao lado do .exe
   - Versão instalada (GitHub ou Microsoft Store): Documentos\Meu Caderno
   - Na Store não existe versão portátil (loja.ts)
   ========================================================= */
interface Config {
  cofre: string
  backup: { pasta: string; ativo: boolean; ultimo?: number; erro?: string }
  /** verificar atualizações sozinho (~10 s depois de abrir e a cada ~4 h): atualizacao.ts */
  atualizacaoAutomatica: boolean
}

const PASTA_PORTATIL = pastaPortatil()
const PORTATIL = !!PASTA_PORTATIL
let config: Config
let arqConfig = ''
let win: BrowserWindow | null = null
let alterado = false // houve mudança desde o último backup?

function carregarConfig(): void {
  const base = PASTA_PORTATIL ?? app.getPath('userData')
  arqConfig = join(base, PORTATIL ? 'meu-caderno-config.json' : 'config.json')
  const docs = app.getPath('documents')
  const oneDrive = process.env.OneDrive || process.env.OneDriveConsumer
  const padrao: Config = {
    cofre: PORTATIL ? join(base, 'Cofre') : join(docs, 'Meu Caderno'),
    backup: {
      pasta: join(oneDrive || docs, 'Backup Meu Caderno'),
      ativo: true
    },
    atualizacaoAutomatica: true
  }
  try {
    const lido = JSON.parse(readFileSync(arqConfig, 'utf8')) as Partial<Config>
    config = { ...padrao, ...lido, backup: { ...padrao.backup, ...(lido.backup || {}) } }
    if (typeof config.atualizacaoAutomatica !== 'boolean') config.atualizacaoAutomatica = true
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

const idValido = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(id)

/* tira a marca BOM do começo (o Bloco de Notas às vezes coloca, e o JSON.parse não aceita) */
const semBOM = (t: string): string => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t)

/* resultado de 'indice:ler' (o mesmo tipo EstadoIndice de preload/index.d.ts) */
type EstadoIndiceMain =
  | { estado: 'ok'; indice: unknown }
  | { estado: 'novo' }
  | { estado: 'problema'; motivo: string; copia?: string; paginas: number; ultimoBackup?: number }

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

    // um backup sem índice válido não serve para restaurar e, pela rotação, poderia
    // empurrar backups bons para fora: nesse caso não faz o backup
    let indice: unknown = null
    try {
      indice = JSON.parse(semBOM(await fs.readFile(arqIndice(), 'utf8')))
    } catch {
      /* ausente ou ilegível: cai na checagem abaixo */
    }
    const motivoIndice = validarIndice(indice)
    if (motivoIndice)
      throw new Error(
        'Backup não foi feito: o indice.json do cofre está ausente ou inválido (' +
          motivoIndice +
          ')'
      )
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

/* confere o formato do índice: { raiz: id[], paginas: { [id]: { id, pai, filhos, ... } } }.
   Devolve null se estiver tudo certo, ou o motivo (frase curta) se estiver errado. */
function validarIndice(indice: unknown): string | null {
  if (!ehObjeto(indice)) return 'o índice não é um objeto.'
  if (!Array.isArray(indice.raiz) || !indice.raiz.every(idValido))
    return 'a lista de páginas principais do índice está com formato errado.'
  if (!ehObjeto(indice.paginas)) return 'a lista de páginas do índice está com formato errado.'
  for (const [id, meta] of Object.entries(indice.paginas)) {
    if (!idValido(id))
      return `o índice tem uma página com id inválido ("${String(id).slice(0, 40)}").`
    if (
      !ehObjeto(meta) ||
      meta.id !== id ||
      !(meta.pai === null || meta.pai === undefined || idValido(meta.pai)) ||
      !Array.isArray(meta.filhos) ||
      !meta.filhos.every(idValido)
    )
      return `os dados da página "${id}" no índice estão com formato errado.`
  }
  return null
}

/* backups da pasta "versoes", do mais novo para o mais velho */
async function listarBackups(): Promise<string[]> {
  const dir = join(config.backup.pasta, 'versoes')
  const arqs = await fs.readdir(dir).catch(() => [] as string[])
  return arqs
    .filter((f) => /^caderno-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json\.gz$/.test(f))
    .sort()
    .reverse()
    .map((f) => join(dir, f))
}

/* "caderno-2026-11-29_10-20-30.json.gz" -> data em milissegundos */
function dataDoBackup(arquivo: string): number | undefined {
  const m = /caderno-(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(basename(arquivo))
  if (!m) return undefined
  const [, a, me, d, h, mi, s] = m.map(Number)
  return new Date(a, me - 1, d, h, mi, s).getTime()
}

/* arquivos paginas/<id>.json com nome de id válido */
async function listarArquivosPaginas(): Promise<string[]> {
  const arqs = await fs.readdir(dirPaginas()).catch(() => [] as string[])
  return arqs.filter((f) => f.endsWith('.json') && idValido(f.slice(0, -5)))
}

/* título para uma página recuperada: o primeiro título (heading) com texto; se não tiver,
   a primeira linha com texto; se não tiver nada, "Página recuperada" */
function tituloDaPagina(blocos: unknown): string {
  const todos: Record<string, unknown>[] = []
  const achatar = (bs: unknown): void => {
    if (!Array.isArray(bs)) return
    for (const b of bs) {
      if (!ehObjeto(b)) continue
      todos.push(b)
      achatar(b.children)
    }
  }
  achatar(blocos)
  const texto = (b: Record<string, unknown>): string => {
    try {
      const linhas = textoDosBlocos([{ ...b, children: [] }]).split('\n')
      return (linhas.find((l) => l.trim()) ?? '').trim()
    } catch {
      return ''
    }
  }
  const titulo =
    todos
      .filter((b) => b.type === 'heading')
      .map(texto)
      .find(Boolean) ?? todos.map(texto).find(Boolean)
  return titulo ? titulo.slice(0, 120) : 'Página recuperada'
}

/* cria um índice novo com uma entrada (no nível principal) para cada paginas/*.json.
   Só roda se NÃO existir indice.json — nunca sobrescreve um índice. */
async function reconstruirIndice(): Promise<void> {
  if (existsSync(arqIndice()))
    throw new Error('Já existe um indice.json no cofre, então nada foi alterado. Reabra o app.')
  const itens: { id: string; titulo: string; criado: number; atualizado: number }[] = []
  for (const f of await listarArquivosPaginas()) {
    const id = f.slice(0, -5)
    const arq = join(dirPaginas(), f)
    let titulo = 'Página recuperada'
    try {
      titulo = tituloDaPagina(JSON.parse(await fs.readFile(arq, 'utf8'))?.blocos)
    } catch {
      /* página ilegível: entra com o título padrão */
    }
    const st = await fs.stat(arq).catch(() => null)
    const atualizado = st?.mtimeMs ? Math.round(st.mtimeMs) : Date.now()
    const criado = st?.birthtimeMs ? Math.round(Math.min(st.birthtimeMs, atualizado)) : atualizado
    itens.push({ id, titulo, criado, atualizado })
  }
  itens.sort((a, b) => a.criado - b.criado)
  const paginas: Record<string, unknown> = {}
  for (const p of itens)
    paginas[p.id] = { ...p, icone: '📄', pai: null, filhos: [], favorito: false }
  const indice = { versao: 1, raiz: itens.map((p) => p.id), paginas, tema: 'sistema' }
  const motivo = validarIndice(indice)
  if (motivo) throw new Error('Não consegui reconstruir o índice: ' + motivo)
  // grava sem trocar nada que tenha aparecido nesse meio-tempo ('wx' falha se o arquivo já existir)
  await fs.writeFile(arqIndice(), JSON.stringify(indice), { flag: 'wx' })
  alterado = true
}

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
    const texto = (await gunzipP(gz, { maxOutputLength: LIMITE_BACKUP_DESCOMPACTADO })).toString(
      'utf8'
    )
    pacote = JSON.parse(texto)
  } catch {
    throw invalido('o arquivo está corrompido, não é um .gz do Meu Caderno ou é grande demais.')
  }

  if (!ehObjeto(pacote) || pacote.formato !== 'meu-caderno-backup')
    throw new Error(
      'Esse arquivo não é um backup do Meu Caderno. Nada foi alterado no seu caderno.'
    )

  // índice: { raiz: string[], paginas: { [id]: { id, pai, filhos, ... } } }
  const indice = pacote.indice
  if (!ehObjeto(indice)) throw invalido('o índice das páginas está ausente.')
  const motivoIndice = validarIndice(indice)
  if (motivoIndice) throw invalido(motivoIndice)

  // conteúdo das páginas: { [id]: { blocos: [...] } }
  if (!ehObjeto(pacote.paginas)) throw invalido('o conteúdo das páginas está ausente.')
  const paginas: [string, string][] = []
  for (const [id, conteudo] of Object.entries(pacote.paginas)) {
    if (!idValido(id))
      throw invalido(`há uma página com id inválido ("${String(id).slice(0, 40)}").`)
    if (!ehObjeto(conteudo) || !Array.isArray(conteudo.blocos))
      throw invalido(`o conteúdo da página "${id}" está com formato errado.`)
    paginas.push([id, JSON.stringify(conteudo)])
  }

  return { indice, paginas }
}

async function restaurarBackup(arquivo: string): Promise<void> {
  // 1) valida TUDO antes de tocar no cofre
  const { indice, paginas } = await lerBackupValidado(arquivo)

  // 2) segurança: guarda o estado atual como um backup novo.
  //    Sem índice (ex.: estava corrompido) não dá para fazer esse backup: nesse caso as páginas
  //    atuais são guardadas numa pasta "paginas.antes-da-restauracao-..." no fim, em vez de apagadas.
  const fezBackupSeguranca = existsSync(arqIndice())
  if (fezBackupSeguranca) await fazerBackup()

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
      'Não consegui preparar a restauração (' +
        (e as Error).message +
        '). Nada foi alterado no seu caderno.',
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
      'A restauração falhou no meio (' +
        (e as Error).message +
        ') e foi desfeita. Suas páginas atuais continuam como estavam.',
      { cause: e }
    )
  }
  // deu certo: descarta as páginas antigas (elas estão no backup feito no passo 2);
  // se não houve backup de segurança, guarda a pasta antiga com um nome legível
  if (fezBackupSeguranca)
    await fs.rm(dirAntigo, { recursive: true, force: true }).catch(() => undefined)
  else
    await fs
      .rename(dirAntigo, join(cofre(), 'paginas.antes-da-restauracao-' + carimbo()))
      .catch(() => undefined) // se não der para renomear, ela fica como "paginas.antigo-..."
  alterado = true

  // 5) traz de volta anexos que estiverem faltando (pasta "anexos" ao lado da pasta "versoes").
  //    As páginas já foram restauradas: um anexo com problema não desfaz a restauração.
  const anexosBk = join(dirname(dirname(arquivo)), 'anexos')
  if (existsSync(anexosBk)) {
    for (const f of await fs.readdir(anexosBk).catch(() => [] as string[])) {
      const d = join(dirAnexos(), basename(f))
      if (!existsSync(d))
        await fs
          .copyFile(join(anexosBk, f), d)
          .catch((e) => console.error('Anexo não restaurado', f, e))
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
/* grava um anexo no cofre (nome = hash do conteúdo); usado ao colar/arrastar e na importação do Notion */
async function salvarAnexo(dados: Uint8Array, ext: string): Promise<string> {
  const url = await gravarAnexo(dirAnexos(), dados, ext)
  alterado = true
  return url
}

/* imagem da internet colada/arrastada/inserida por link (ou o ⬇ numa imagem que ainda é link):
   baixa com o download seguro (download.ts) e grava no cofre como anexo (nome = hash, como no
   Notion). Nunca rejeita: o erro vira { ok: false, motivo } (motivo curto, em português).
   O mesmo link pedido de novo enquanto baixa (colou duas vezes, ⬇ durante o download) espera
   o mesmo download, sem acessar o site outra vez. */
type ResultadoGuardar = { ok: true; url: string } | { ok: false; motivo: string }
const guardandoDaWeb = new Map<string, Promise<ResultadoGuardar>>()

function guardarImagemDaWeb(url: unknown): Promise<ResultadoGuardar> {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 8192)
    return Promise.resolve({ ok: false, motivo: 'só links http:// e https://' })
  let p = guardandoDaWeb.get(url)
  if (!p) {
    p = (async (): Promise<ResultadoGuardar> => {
      let baixada: { dados: Buffer; tipo: string }
      try {
        baixada = await baixarImagemSegura(url)
      } catch (e) {
        return { ok: false, motivo: e instanceof ErroDownload ? e.message : 'falha no download' }
      }
      try {
        return { ok: true, url: await salvarAnexo(baixada.dados, extensaoDoTipo(baixada.tipo)) }
      } catch (e) {
        console.error('Imagem da internet não gravada no cofre', e)
        return { ok: false, motivo: 'não deu para gravar no cofre' }
      }
    })().finally(() => guardandoDaWeb.delete(url))
    guardandoDaWeb.set(url, p)
  }
  return p
}

function registrarIPC(): void {
  tratar('cofre:info', () => ({
    cofre: cofre(),
    portatil: PORTATIL,
    loja: DA_LOJA,
    backup: config.backup
  }))

  /* lê o índice. Se estiver inválido, NÃO sobrescreve: renomeia para indice.corrompido-<data>.json
     e avisa a interface, que mostra a tela de recuperação. */
  tratar('indice:ler', async () => {
    const problema = async (motivo: string, copia?: string): Promise<EstadoIndiceMain> => {
      const backups = await listarBackups()
      return {
        estado: 'problema',
        motivo,
        copia,
        paginas: (await listarArquivosPaginas()).length,
        ultimoBackup: backups[0] ? dataDoBackup(backups[0]) : undefined
      }
    }

    let texto: string
    try {
      texto = await fs.readFile(arqIndice(), 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
        throw new Error('Não consegui ler o indice.json (' + (e as Error).message + ')', {
          cause: e
        })
      // sem índice: cofre novo... ou um índice que sumiu/foi renomeado e ainda há páginas na pasta
      if ((await listarArquivosPaginas()).length === 0)
        return { estado: 'novo' } satisfies EstadoIndiceMain
      return problema('o arquivo indice.json não existe, mas a pasta do cofre tem páginas.')
    }

    let motivo: string | null
    let dados: unknown
    try {
      dados = JSON.parse(semBOM(texto))
      motivo = validarIndice(dados)
    } catch {
      motivo = 'o arquivo indice.json não é um JSON válido (está quebrado ou incompleto).'
    }
    if (!motivo) return { estado: 'ok', indice: dados } satisfies EstadoIndiceMain

    const copia = 'indice.corrompido-' + carimbo() + '.json'
    try {
      await fs.rename(arqIndice(), join(cofre(), copia))
    } catch (e) {
      throw new Error(
        'O indice.json está inválido (' +
          motivo +
          ') e não consegui renomeá-lo (' +
          (e as Error).message +
          ').',
        { cause: e }
      )
    }
    return problema(motivo, copia)
  })
  tratar('indice:salvar', async (_e, indice: unknown) => {
    const motivo = validarIndice(indice)
    if (motivo) throw new Error('Índice inválido, não foi gravado: ' + motivo)
    await gravarAtomico(arqIndice(), JSON.stringify(indice))
    alterado = true
  })
  tratar('indice:reconstruir', () => reconstruirIndice())

  tratar('pagina:ler', async (_e, id: unknown) => {
    if (!idValido(id)) return null
    const arq = join(dirPaginas(), id + '.json')
    await aguardarFila(arq) // uma gravação já pedida termina antes: lê sempre a versão mais nova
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

  tratar('anexo:salvar', (_e, dados: Uint8Array, ext: string) => salvarAnexo(dados, ext))
  // bloco de arquivo: abre só tipos seguros (pdf, txt, xlsx...); o resto só aparece na pasta
  tratar('anexo:abrir', (_e, url: unknown) => abrirAnexo(dirAnexos(), url))
  tratar('anexo:mostrar', (_e, url: unknown) => mostrarAnexo(dirAnexos(), url))
  // botão ⬇ da imagem e do bloco de arquivo: copia para onde a pessoa escolher (nunca abre)
  tratar('anexo:salvarComo', (_e, url: unknown, nome: unknown, formato?: unknown) =>
    salvarAnexoComo(dirAnexos(), url, nome, win, formato)
  )
  // imagem salva em outro formato: a interface converte e manda os bytes (o caminho fica aqui)
  tratar('anexo:gravarConvertido', (_e, pedido: unknown, dados: unknown) =>
    gravarConvertido(pedido, dados)
  )
  tratar('anexo:mostrarSalvo', (_e, caminho: unknown) => mostrarSalvo(caminho))
  // imagem da internet (http/https) colada, arrastada, inserida por link ou no ⬇: vai para o cofre
  tratar('anexo:guardarDaWeb', (_e, url: unknown) => guardarImagemDaWeb(url))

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
  /* restaura o backup mais recente que estiver válido (usado na tela de recuperação) */
  tratar('backup:restaurarUltimo', async () => {
    const backups = await listarBackups()
    if (backups.length === 0)
      throw new Error('Nenhum backup encontrado em "' + join(config.backup.pasta, 'versoes') + '".')
    for (const arq of backups) {
      try {
        await lerBackupValidado(arq)
      } catch {
        continue // backup inválido: tenta o anterior
      }
      await restaurarBackup(arq)
      return { arquivo: basename(arq), data: dataDoBackup(arq) }
    }
    throw new Error(
      'Nenhum dos ' + backups.length + ' backups encontrados está válido. Nada foi alterado.'
    )
  })

  tratar('tema:definir', (_e, tema: string) => {
    nativeTheme.themeSource = tema === 'escuro' ? 'dark' : tema === 'claro' ? 'light' : 'system'
  })
  // ===== imagens da internet (capas) =====
  // timeout, tamanho, endereços internos, assinatura dos bytes e SVG: ver download.ts
  tratar('web:baixarImagem', async (_e, url: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url))
      throw new Error('Use um link que comece com https:// ou http://')
    try {
      const { dados, tipo } = await baixarImagemSegura(url)
      return { dados: new Uint8Array(dados), tipo }
    } catch (e) {
      throw new Error('Não consegui baixar a imagem: ' + (e as Error).message + '.', { cause: e })
    }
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
let saindo = false // o backup de saída já foi feito (ou começou): o before-quit não repete
/* o que fazer depois de salvar tudo: fechar (X) ou instalar a atualização ("Reiniciar e atualizar").
   Os dois usam o MESMO caminho: pedir para a interface salvar, esperar a resposta e, se falhar,
   perguntar ao usuário. */
let depoisDeSalvar: 'fechar' | 'instalar' = 'fechar'
let instalarAoFechar = false // a janela fechou para instalar: window-all-closed roda o instalador
let fimInstalar: ((r: ResultadoInstalar) => void) | null = null
let pedidoSalvar = 0 // número do último pedido, para ignorar respostas atrasadas
let timerSalvar: NodeJS.Timeout | undefined
const ESPERA_SALVAR = 10_000

/* pede para a interface gravar tudo; a resposta chega em 'app:resultado-salvar' */
function pedirSalvarAntesDeFechar(): void {
  const n = ++pedidoSalvar
  clearTimeout(timerSalvar)
  timerSalvar = setTimeout(() => {
    void respostaSalvar(n, {
      ok: false,
      motivo: 'o app não respondeu a tempo ao pedido de salvar.'
    })
  }, ESPERA_SALVAR)
  win?.webContents.send('app:salvar-tudo', n)
}

function fecharDeVez(): void {
  podeFechar = true
  win?.close()
}

/* "Reiniciar e atualizar": salva tudo pelo caminho do fechar; deu certo = a janela fecha e,
   já sem janela (nada mais pode ser digitado), window-all-closed faz o backup e roda o instalador */
function instalarComSalvamento(): Promise<ResultadoInstalar> {
  if (fechando || !win) return Promise.resolve('cancelado') // já está fechando
  fechando = true
  depoisDeSalvar = 'instalar'
  return new Promise((resolver) => {
    fimInstalar = resolver
    pedirSalvarAntesDeFechar()
  })
}

function terminarInstalar(r: ResultadoInstalar): void {
  const f = fimInstalar
  fimInstalar = null
  depoisDeSalvar = 'fechar'
  f?.(r)
}

async function instalarDeVez(): Promise<void> {
  // o mesmo backup de saída do before-quit, antes de o instalador começar
  saindo = true
  if (alterado && config.backup.ativo)
    await fazerBackup().catch((err) => console.error('Backup antes de atualizar falhou', err))
  // 'instalando': o electron-updater fecha o app. Senão (teste, falha), fecha normalmente.
  if (aplicarAtualizacao() !== 'instalando') app.quit()
}

async function respostaSalvar(n: number, r: { ok: boolean; motivo?: string }): Promise<void> {
  if (n !== pedidoSalvar || !fechando || !win) return // resposta velha ou janela já fechada
  clearTimeout(timerSalvar)
  pedidoSalvar++ // invalida o timer/resposta que ainda possam chegar deste pedido
  if (r.ok) {
    if (depoisDeSalvar === 'instalar') {
      instalarAoFechar = true
      terminarInstalar('instalando')
    }
    return fecharDeVez()
  }

  if (depoisDeSalvar === 'instalar') {
    // nunca instala com alteração não salva: tenta de novo ou desiste da instalação agora
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: 'Meu Caderno',
      message: 'A atualização não foi instalada: não foi possível salvar suas últimas alterações.',
      detail: `Motivo: ${r.motivo || 'erro desconhecido'}

O app continua aberto. A atualização também é instalada quando você fechar o app.`,
      buttons: ['Tentar de novo', 'Cancelar'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (response === 0) pedirSalvarAntesDeFechar()
    else {
      fechando = false
      terminarInstalar('cancelado')
    }
    return
  }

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
      // a página não tem Node (nem require/process); o preload só usa contextBridge e ipcRenderer
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win?.show())

  // a janela nunca sai da interface do app; links https abrem no navegador
  protegerJanela(win, (url) => void abrirAnexo(dirAnexos(), url))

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
  void respostaSalvar(n, {
    ok: ok === true,
    motivo: typeof motivo === 'string' ? motivo.slice(0, 500) : undefined
  })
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
    // na Store o ID do app (AUMID) vem do pacote; trocar por outro quebraria o atalho fixado
    // na barra de tarefas e o agrupamento das janelas
    if (!NA_LOJA_REAL) app.setAppUserModelId('com.mateus.meucaderno')
    // câmera, microfone, notificações, localização...: negados (só copiar e tela cheia do vídeo)
    protegerPermissoes(session.defaultSession)
    carregarConfig()

    protocol.handle('cofre', (req) => {
      const nome = basename(decodeURIComponent(new URL(req.url).pathname))
      return net.fetch(pathToFileURL(join(dirAnexos(), nome)).toString())
    })

    registrarIPC()
    registrarImagens()
    registrarNotion(salvarAnexo)
    registrarIA()
    registrarExportar(dirAnexos)
    registrarBusca(dirPaginas)
    registrarAtualizacao({
      janela: () => win,
      automatica: () => config.atualizacaoAutomatica,
      definirAutomatica: (ligada) => {
        config.atualizacaoAutomatica = ligada
        salvarConfig()
      },
      instalarComSalvamento
    })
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

  app.on('before-quit', (e) => {
    if (saindo || !alterado || !config.backup.ativo) return
    e.preventDefault()
    saindo = true
    fazerBackup()
      .catch((err) => console.error('Backup ao sair falhou', err))
      .finally(() => app.quit())
  })

  app.on('window-all-closed', () => {
    if (instalarAoFechar) void instalarDeVez()
    else app.quit()
  })
}
