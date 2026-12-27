import { app, BrowserWindow, dialog, protocol, net, shell, nativeTheme, session } from 'electron'
import { join, basename, dirname } from 'path'
import {
  promises as fs,
  accessSync,
  constants as fsConst,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync
} from 'fs'
import { pathToFileURL } from 'url'
import { randomBytes } from 'crypto'
import { gzip } from 'zlib'
import { promisify } from 'util'
// fila por arquivo + fsync + tentativas no renomear; gravação síncrona no desligamento
import {
  aguardarFila,
  bloquearArquivo,
  copiarAtomico,
  gravarAtomico,
  gravarPendentesSincrono,
  liberarArquivo,
  liberarArquivos
} from './gravacao'
import { carimbo, lerConfig, simNaoDoCampo, textoDoCampo } from './configArquivo'
import { registrarImagens } from './imagens'
import { registrarNotion } from './notion'
import { registrarIA } from './ia'
import { registrarExportar } from './exportar'
import { registrarBusca, textoDosBlocos } from './busca'
import { aplicarAtualizacao, dispensadaValida, registrarAtualizacao } from './atualizacao'
import type { ResultadoInstalar } from './atualizacao'
import { DA_LOJA, NA_LOJA_REAL, pastaPortatil } from './loja'
import { iniciarRegistro } from './registro'
import { registrarSuporte } from './suporte'
import { registrarDesempenho } from './desempenho'
import {
  tratar,
  ouvir,
  protegerJanela,
  protegerPermissoes,
  urlDev,
  caminhoIndexHtml
} from './seguranca'
import { configurarCorretor, instalarMenuContexto } from './menuContexto'
import { instalarZoom, zoomValido } from './zoom'
import { compararVersoes, decidirNovidades, versaoDoApp } from './novidades'
import { baixarImagemSegura, ErroDownload, extensaoDoTipo } from './download'
import {
  dataDoBackup,
  ehObjeto,
  idValido,
  lerPacoteDoBackup,
  listarBackups,
  semBOM,
  validarIndice
} from './backupLer'
import { registrarRestaurarPagina } from './restaurarPagina'
import {
  conferirAnexosDoCaderno,
  devolverDaQuarentena,
  esvaziarQuarentena,
  estadoQuarentena,
  moverParaQuarentena,
  NOME_DE_ANEXO,
  nomesValidos,
  procurarSemUso,
  restaurarQuarentena
} from './anexosSemUso'
import {
  abrirAnexo,
  gravarAnexo,
  gravarConvertido,
  mostrarAnexo,
  mostrarSalvo,
  salvarAnexoComo
} from './anexos'

const gzipP = promisify(gzip)

// registro de erros local (registro.ts): o quanto antes, para pegar os erros da abertura
iniciarRegistro()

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
  /** zoom da janela (zoom.ts): um dos passos de 50% a 200%; inválido = 100% */
  zoom: number
  /** última versão em que a janela "Novidades da versão" apareceu (novidades.ts). Sem o campo
   *  numa configuração que já existia = veio de uma versão anterior à 1.2 */
  versaoVista?: string
  /** só na versão portátil: versão cujo aviso de atualização a pessoa dispensou (atualizacao.ts) */
  atualizacaoDispensada?: string
}

const PASTA_PORTATIL = pastaPortatil()
const PORTATIL = !!PASTA_PORTATIL
let config: Config
let arqConfig = ''
let win: BrowserWindow | null = null
let alterado = false // houve mudança desde o último backup?

/* problema que impede abrir o caderno: a interface mostra a tela "TelaCofre" no lugar do app
   - inacessivel: a pasta do cofre não existe ou não dá para ler/gravar (pen drive, rede...)
   - config: o arquivo de configuração existe mas está ilegível (nada é regravado até a pessoa
     escolher a pasta do cofre) */
type ProblemaCofre =
  | { tipo: 'inacessivel'; cofre: string; motivo: string }
  | { tipo: 'config'; arquivo: string; copia: string | null; cofreRecuperado: string | null }
let problemaCofre: ProblemaCofre | null = null
/** config ilegível ainda não resolvida: salvarConfig() não grava (não passa por cima do arquivo) */
let configTravada = false
/** o que deu para recuperar do texto da config ilegível (aplicado quando a pessoa escolhe) */
let recuperado: { backupPasta?: string; backupAtivo?: boolean; atualizacao?: boolean } = {}
let configPadrao: Config
/** desde que versão mostrar as novidades nesta abertura (null = não mostrar): ver carregarConfig */
let novidadesDesde: string | null = null

function padraoDaConfig(): Config {
  const base = PASTA_PORTATIL ?? app.getPath('userData')
  const docs = app.getPath('documents')
  const oneDrive = process.env.OneDrive || process.env.OneDriveConsumer
  return {
    cofre: PORTATIL ? join(base, 'Cofre') : join(docs, 'Meu Caderno'),
    backup: {
      pasta: join(oneDrive || docs, 'Backup Meu Caderno'),
      ativo: true
    },
    atualizacaoAutomatica: true,
    zoom: 1
  }
}

/** lê a configuração. Ilegível: guarda uma cópia, não regrava e mostra a tela de escolha.
 *  Cofre inacessível: mostra a tela "a pasta do seu caderno não está acessível" (nunca cria a
 *  pasta padrão nem troca a configuração sem a pessoa escolher). */
function carregarConfig(): void {
  const base = PASTA_PORTATIL ?? app.getPath('userData')
  arqConfig = join(base, PORTATIL ? 'meu-caderno-config.json' : 'config.json')
  configPadrao = padraoDaConfig()
  const padrao = configPadrao
  const lido = lerConfig(arqConfig)
  if (lido.estado === 'ilegivel') {
    const t = lido.texto
    recuperado = {
      backupPasta: textoDoCampo(t, 'pasta') ?? undefined,
      backupAtivo: simNaoDoCampo(t, 'ativo') ?? undefined,
      atualizacao: simNaoDoCampo(t, 'atualizacaoAutomatica') ?? undefined
    }
    // enquanto a pessoa não escolhe: nada de backup (a pasta e o cofre podem não ser os dela)
    config = { ...padrao, backup: { ...padrao.backup, ativo: false } }
    configTravada = true
    problemaCofre = {
      tipo: 'config',
      arquivo: arqConfig,
      copia: lido.copia,
      cofreRecuperado: textoDoCampo(t, 'cofre')
    }
    return
  }
  configTravada = false
  if (lido.estado === 'ok') {
    const l = lido.dados as Partial<Config>
    const backup = ehObjeto(l.backup) ? (l.backup as Partial<Config['backup']>) : {}
    config = { ...padrao, ...l, backup: { ...padrao.backup, ...backup } }
    if (typeof config.cofre !== 'string' || !config.cofre.trim()) config.cofre = padrao.cofre
    if (typeof config.atualizacaoAutomatica !== 'boolean') config.atualizacaoAutomatica = true
    config.zoom = zoomValido(config.zoom)
    // novidades: versão do app maior que a última vista (regras em versoes.ts)
    const n = decidirNovidades(l, versaoDoApp())
    novidadesDesde = n.desde
    if (n.gravar) config.versaoVista = n.gravar
  } else {
    // primeira vez (sem configuração): não mostra as novidades, só guarda a versão
    config = { ...padrao, versaoVista: decidirNovidades(null, versaoDoApp()).gravar }
  }
  void salvarConfig()
  // primeira vez (sem config): cria a pasta padrão. Com config: a pasta tem que existir
  verificarCofre(lido.estado === 'ausente')
}

function salvarConfig(): Promise<void> {
  if (configTravada) {
    console.warn('Configuração ilegível: não foi regravada (esperando a escolha da pasta do cofre)')
    return Promise.resolve()
  }
  try {
    mkdirSync(dirname(arqConfig), { recursive: true })
  } catch {
    /* a gravação abaixo mostra o erro */
  }
  return gravarAtomico(arqConfig, JSON.stringify(config, null, 2)).catch((e) =>
    console.error('Não consegui salvar a configuração', (e as Error)?.message ?? e)
  )
}

const cofre = (): string => config.cofre
const dirPaginas = (): string => join(cofre(), 'paginas')
const dirAnexos = (): string => join(cofre(), 'anexos')
const arqIndice = (): string => join(cofre(), 'indice.json')

/** motivo curto, em português, para a tela de cofre inacessível */
function motivoDoCofre(e: unknown): string {
  const codigo = (e as NodeJS.ErrnoException)?.code ?? ''
  if (codigo === 'ENOENT' || codigo === 'ENODEV')
    return 'a pasta não foi encontrada (pen drive ou unidade de rede desconectados, letra de unidade que mudou, ou a pasta foi movida ou apagada).'
  if (codigo === 'EACCES' || codigo === 'EPERM')
    return 'o Windows não deixou ler ou gravar nessa pasta (sem permissão ou bloqueada por outro programa).'
  if (codigo === 'EROFS') return 'a unidade está protegida contra gravação.'
  if (codigo === 'ENOTDIR') return 'o caminho aponta para um arquivo, não para uma pasta.'
  return (e as Error)?.message || 'erro desconhecido.'
}

/** confere se o cofre pode ser usado (e cria paginas/anexos dentro dele). `podeCriar`: a própria
 *  pasta do cofre pode ser criada (primeira vez, pasta padrão ou escolhida pela pessoa).
 *  Problema = problemaCofre "inacessivel"; nunca lança erro. */
function verificarCofre(podeCriar: boolean): boolean {
  const c = cofre()
  try {
    if (!podeCriar && !existsSync(c)) {
      const e = new Error('ENOENT') as NodeJS.ErrnoException
      e.code = 'ENOENT'
      throw e
    }
    mkdirSync(dirPaginas(), { recursive: true })
    mkdirSync(dirAnexos(), { recursive: true })
    accessSync(dirPaginas(), fsConst.R_OK | fsConst.W_OK)
    readdirSync(dirPaginas())
    problemaCofre = null
    return true
  } catch (e) {
    problemaCofre = { tipo: 'inacessivel', cofre: c, motivo: motivoDoCofre(e) }
    console.warn('Cofre inacessível:', c, '-', (e as NodeJS.ErrnoException)?.code ?? '')
    return false
  }
}

/** a pessoa escolheu a pasta do cofre (na tela de problema ou nas Configurações).
 *  Deu certo: grava a config (resolvendo também uma config ilegível). Não deu: volta tudo como
 *  estava e lança o erro com o motivo (a tela mostra). */
function usarCofre(caminho: string, podeCriar: boolean): void {
  const antes = { cofre: config.cofre, problema: problemaCofre }
  config.cofre = caminho
  if (!verificarCofre(podeCriar)) {
    const p = problemaCofre as Extract<ProblemaCofre, { tipo: 'inacessivel' }>
    config.cofre = antes.cofre
    problemaCofre = antes.problema
    throw new Error(`Não deu para usar a pasta "${caminho}": ${p.motivo}`)
  }
  if (configTravada) {
    // config ilegível resolvida: o que deu para recuperar do texto volta; o resto fica no padrão
    config.backup = {
      pasta: recuperado.backupPasta ?? configPadrao.backup.pasta,
      ativo: recuperado.backupAtivo ?? configPadrao.backup.ativo
    }
    config.atualizacaoAutomatica = recuperado.atualizacao ?? true
    configTravada = false
  }
  liberarArquivos()
  void salvarConfig()
}

/** SÓ PARA OS TESTES (fora do app empacotado): a pasta "escolhida" sem abrir a janela do Windows */
const PASTA_TESTE = app.isPackaged ? '' : process.env.MEU_CADERNO_TESTE_PASTA_COFRE || ''

async function escolherPastaCofre(): Promise<string | null> {
  if (PASTA_TESTE) {
    console.log('[teste] pasta do cofre escolhida pela variável de teste')
    return PASTA_TESTE
  }
  const opcoes: Electron.OpenDialogOptions = {
    title: 'Escolha a pasta do cofre',
    defaultPath: problemaCofre ? app.getPath('documents') : cofre(),
    properties: ['openDirectory', 'createDirectory']
  }
  const r = await (win ? dialog.showOpenDialog(win, opcoes) : dialog.showOpenDialog(opcoes))
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
}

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

    // anexos: copiados uma vez (o nome é o hash do conteúdo). Uma cópia com tamanho diferente
    // do original (cópia interrompida) é refeita; a cópia é atômica (temporário + renomear)
    let novosAnexos = 0
    for (const f of await fs.readdir(dirAnexos())) {
      if (f.endsWith('.tmp')) continue // sobra de uma gravação interrompida no cofre
      const origem = join(dirAnexos(), f)
      const d = join(dirAnexosBk, f)
      const tamOrigem = (await fs.stat(origem).catch(() => null))?.size
      if (tamOrigem === undefined) continue
      const tamCopia = (await fs.stat(d).catch(() => null))?.size
      if (tamCopia === tamOrigem) continue
      await copiarAtomico(origem, d)
      novosAnexos++
    }

    await rotacionar(dirVersoes)
    config.backup.ultimo = Date.now()
    delete config.backup.erro
    await salvarConfig()
    alterado = false
    return { arquivo: nome, tamanho: gz.length, novosAnexos }
  } catch (e) {
    config.backup.erro = (e as Error).message
    await salvarConfig()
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

/* houve mudança no cofre desde o último backup? (o índice é regravado a cada edição). Assim uma
   sessão encerrada sem o backup de saída (desligar o Windows, travamento) ganha o backup na
   próxima abertura: no intervalo de 30 min ou ao fechar. */
function alteradoDesdeOUltimoBackup(): boolean {
  try {
    return statSync(arqIndice()).mtimeMs > (config.backup.ultimo ?? 0)
  } catch {
    return false
  }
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

/* lê, descompacta e confere o backup inteiro (lerPacoteDoBackup, de backupLer.ts, e o conteúdo
   de todas as páginas). Não mexe em nada do cofre: se algo estiver errado, lança um erro com
   mensagem clara. */
async function lerBackupValidado(arquivo: string): Promise<BackupValidado> {
  const invalido = (motivo: string): Error =>
    new Error('Backup inválido: ' + motivo + ' Nada foi alterado no seu caderno.')
  const pacote = await lerPacoteDoBackup(arquivo)
  const paginas: [string, string][] = []
  for (const [id, conteudo] of Object.entries(pacote.paginas)) {
    if (!idValido(id))
      throw invalido(`há uma página com id inválido ("${String(id).slice(0, 40)}").`)
    if (!ehObjeto(conteudo) || !Array.isArray(conteudo.blocos))
      throw invalido(`o conteúdo da página "${id}" está com formato errado.`)
    paginas.push([id, JSON.stringify(conteudo)])
  }
  return { indice: pacote.indice, paginas }
}

async function restaurarBackup(arquivo: string): Promise<{ anexosFaltando: number }> {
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
  liberarArquivos() // páginas excluídas de vez que voltaram com o backup podem ser gravadas de novo

  // 5) traz de volta anexos que estiverem faltando (pasta "anexos" ao lado da pasta "versoes").
  //    As páginas já foram restauradas: um anexo com problema não desfaz a restauração.
  const anexosBk = join(dirname(dirname(arquivo)), 'anexos')
  if (existsSync(anexosBk)) {
    for (const f of await fs.readdir(anexosBk).catch(() => [] as string[])) {
      if (f.endsWith('.tmp')) continue
      const d = join(dirAnexos(), basename(f))
      if (!existsSync(d))
        await copiarAtomico(join(anexosBk, f), d).catch((e) =>
          console.error('Anexo não restaurado', f, e)
        )
    }
  }
  // 6) anexos citados pelas páginas restauradas que ainda faltam: voltam da quarentena de
  //    anexos sem uso, se estiverem lá (anexosSemUso.ts). Os que faltarem mesmo, a tela avisa
  const r = await conferirAnexosDoCaderno(cofre())
  return { anexosFaltando: r.faltando }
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

  /* ---------- cofre inacessível / config ilegível (tela TelaCofre) ---------- */
  const estadoCofre = (): { problema: ProblemaCofre | null; padrao: string } => ({
    problema: problemaCofre,
    padrao: configPadrao.cofre
  })
  tratar('cofre:estado', () => estadoCofre())
  // "Tentar de novo": pen drive de volta, rede reconectada, ou config consertada à mão
  tratar('cofre:tentarDeNovo', () => {
    if (problemaCofre?.tipo === 'config') carregarConfig()
    else if (problemaCofre?.tipo === 'inacessivel') verificarCofre(false)
    if (!problemaCofre) alterado = alteradoDesdeOUltimoBackup()
    return estadoCofre()
  })
  tratar('cofre:usarPadrao', () => {
    usarCofre(configPadrao.cofre, true)
    alterado = alteradoDesdeOUltimoBackup()
    return estadoCofre()
  })
  // a pasta que estava na config ilegível (recuperada do texto): tem que existir
  tratar('cofre:usarRecuperado', () => {
    const c = problemaCofre?.tipo === 'config' ? problemaCofre.cofreRecuperado : null
    if (!c) throw new Error('Não há pasta recuperada da configuração.')
    usarCofre(c, false)
    alterado = alteradoDesdeOUltimoBackup()
    return estadoCofre()
  })

  /* lê o índice. Se estiver inválido, NÃO sobrescreve: renomeia para indice.corrompido-<data>.json
     e avisa a interface, que mostra a tela de recuperação. */
  tratar('indice:ler', async () => {
    const problema = async (motivo: string, copia?: string): Promise<EstadoIndiceMain> => {
      const backups = await listarBackups(config.backup.pasta)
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
  // excluir de vez: bloqueia o arquivo (gravação na fila ou que chegue depois não o recria),
  // espera a fila daquele arquivo terminar e só então apaga
  tratar('pagina:apagar', async (_e, id: unknown) => {
    if (!idValido(id)) return
    const arq = join(dirPaginas(), id + '.json')
    bloquearArquivo(arq)
    await aguardarFila(arq)
    await fs.unlink(arq).catch(() => undefined)
    alterado = true
  })
  // Desfazer de uma página vazia apagada de vez pela barra lateral: espera o apagar terminar,
  // libera o arquivo (o apagar o bloqueou) e grava de novo
  tratar('pagina:recriar', async (_e, id: unknown, blocos: unknown) => {
    if (!idValido(id)) throw new Error('id inválido')
    const arq = join(dirPaginas(), id + '.json')
    await aguardarFila(arq)
    liberarArquivo(arq)
    await gravarAtomico(arq, JSON.stringify({ blocos }))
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

  // Configurações › Cofre e a tela de cofre inacessível / config ilegível
  tratar('cofre:escolher', async () => {
    const pasta = await escolherPastaCofre()
    if (!pasta) return false
    usarCofre(pasta, true) // não deu: lança o erro com o motivo e nada muda
    alterado = alteradoDesdeOUltimoBackup()
    return true
  })
  tratar('cofre:abrir', () => shell.openPath(cofre()))

  // "Novidades da versão": o que mostrar ao abrir e "já vi" (gravado na configuração do app)
  tratar('novidades:estado', () => ({ versao: versaoDoApp(), desde: novidadesDesde }))
  tratar('novidades:vistas', () => {
    novidadesDesde = null
    if (compararVersoes(versaoDoApp(), config.versaoVista) > 0) {
      config.versaoVista = versaoDoApp()
      void salvarConfig()
    }
  })
  tratar('backup:agora', () => fazerBackup())
  tratar('backup:ativo', (_e, ativo: boolean) => {
    config.backup.ativo = !!ativo
    void salvarConfig()
  })
  tratar('backup:escolherPasta', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Escolha onde guardar os backups',
      defaultPath: config.backup.pasta,
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths[0]) return false
    config.backup.pasta = r.filePaths[0]
    void salvarConfig()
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
    return restaurarBackup(r.filePaths[0]) // { anexosFaltando }
  })
  /* restaura o backup mais recente que estiver válido (usado na tela de recuperação) */
  tratar('backup:restaurarUltimo', async () => {
    const backups = await listarBackups(config.backup.pasta)
    if (backups.length === 0)
      throw new Error('Nenhum backup encontrado em "' + join(config.backup.pasta, 'versoes') + '".')
    for (const arq of backups) {
      try {
        await lerBackupValidado(arq)
      } catch {
        continue // backup inválido: tenta o anterior
      }
      const { anexosFaltando } = await restaurarBackup(arq)
      return { arquivo: basename(arq), data: dataDoBackup(arq), anexosFaltando }
    }
    throw new Error(
      'Nenhum dos ' + backups.length + ' backups encontrados está válido. Nada foi alterado.'
    )
  })

  // restaurar UMA página de um backup, como cópia nova (restaurarPagina.ts): a tela manda só o
  // nome do backup e o id da página; o backup é só lido
  registrarRestaurarPagina({
    pastaBackup: () => config.backup.pasta,
    dirPaginas,
    dirAnexos,
    arqIndice,
    marcarAlterado: () => {
      alterado = true
    },
    // anexo que não está no backup, mas está na quarentena de anexos sem uso: volta de lá
    daQuarentena: async (nome) => (await devolverDaQuarentena(cofre(), [nome])).has(nome)
  })

  /* ---------- anexos sem uso (anexosSemUso.ts): procurar, quarentena, devolver, esvaziar ----------
     A tela manda os anexos que ela usa e ainda não gravou (página aberta, rascunhos): esses
     nunca entram. Tudo é conferido de novo aqui antes de mover ou apagar */
  tratar('anexosSemUso:procurar', (_e, emUso: unknown) =>
    procurarSemUso(cofre(), nomesValidos(emUso))
  )
  tratar('anexosSemUso:mover', async (_e, nomes: unknown, emUso: unknown) => {
    const r = await moverParaQuarentena(cofre(), nomesValidos(nomes), nomesValidos(emUso))
    if (r.movidos) alterado = true
    return r
  })
  tratar('anexosSemUso:quarentena', () => estadoQuarentena(cofre()))
  tratar('anexosSemUso:devolver', async () => {
    const r = await restaurarQuarentena(cofre())
    if (r.devolvidos) alterado = true
    return r
  })
  tratar('anexosSemUso:esvaziar', (_e, emUso: unknown) =>
    esvaziarQuarentena(cofre(), nomesValidos(emUso))
  )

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

/* =========================================================
   TELA TRAVADA OU MORTA (render-process-gone / unresponsive)
   - o processo da interface morreu: diálogo nativo com "Recarregar" e "Fechar"
   - a interface não responde: diálogo com "Esperar", "Recarregar" e "Fechar"
   - X com a tela travada/morta: pergunta na hora (não espera os 10 s do pedido de salvar,
     que nunca seria respondido)
   ========================================================= */
let telaMorta: 'parou' | 'travou' | null = null
let dialogoTela = false // um diálogo desses por vez

/** SÓ PARA OS TESTES (fora do app empacotado): respostas automáticas dos diálogos da tela
 *  travada, na ordem ("esperar,cancelar,recarregar,fechar"), porque o diálogo nativo não dá
 *  para clicar pelo teste. No app empacotado nunca vale. */
const RESPOSTAS_TELA_TESTE =
  !app.isPackaged && process.env.MEU_CADERNO_TESTE_RESPOSTAS_TELA
    ? process.env.MEU_CADERNO_TESTE_RESPOSTAS_TELA.split(',').map((r) => r.trim().toLowerCase())
    : null

type RespostaTela = 'recarregar' | 'fechar' | 'esperar' | 'cancelar'
const ROTULOS: Record<RespostaTela, string> = {
  recarregar: 'Recarregar',
  fechar: 'Fechar',
  esperar: 'Esperar',
  cancelar: 'Cancelar'
}

async function perguntarTela(
  mensagem: string,
  detalhe: string,
  botoes: RespostaTela[],
  cancelar: RespostaTela
): Promise<RespostaTela> {
  console.log('[tela] diálogo: ' + mensagem)
  if (RESPOSTAS_TELA_TESTE) {
    const r = (RESPOSTAS_TELA_TESTE.shift() as RespostaTela | undefined) ?? cancelar
    const resposta = botoes.includes(r) ? r : cancelar
    console.log('[tela] resposta automática (teste): ' + resposta)
    return resposta
  }
  const opcoes: Electron.MessageBoxOptions = {
    type: 'warning',
    title: 'Meu Caderno',
    message: mensagem,
    detail: detalhe,
    buttons: botoes.map((b) => ROTULOS[b]),
    defaultId: 0,
    cancelId: botoes.indexOf(cancelar),
    noLink: true
  }
  const { response } = await (win
    ? dialog.showMessageBox(win, opcoes)
    : dialog.showMessageBox(opcoes))
  return botoes[response] ?? cancelar
}

function recarregarTela(): void {
  if (!win) return
  fechando = false
  console.log('[tela] recarregando a interface')
  win.webContents.reload()
}

function agirTela(r: RespostaTela): void {
  if (r === 'recarregar') recarregarTela()
  else if (r === 'fechar') fecharDeVez()
}

/** a interface parou ou travou: explica e pergunta o que fazer */
async function avisarTelaMorta(tipo: 'parou' | 'travou', motivo = ''): Promise<void> {
  if (dialogoTela || podeFechar) return
  dialogoTela = true
  try {
    const r =
      tipo === 'parou'
        ? await perguntarTela(
            'A tela do Meu Caderno parou de funcionar.',
            `Motivo: ${motivo || 'desconhecido'}.\n\nO que já tinha sido salvo está no disco; o que foi digitado nos últimos segundos pode não ter sido gravado.\n\nRecarregar abre a tela de novo. Fechar encerra o app.`,
            ['recarregar', 'fechar'],
            'recarregar'
          )
        : await perguntarTela(
            'A tela do Meu Caderno não está respondendo.',
            'Você pode esperar mais um pouco, recarregar a tela ou fechar o app. Recarregando ou fechando agora, o que foi digitado nos últimos segundos pode não ter sido gravado.',
            ['esperar', 'recarregar', 'fechar'],
            'esperar'
          )
    // voltou a responder enquanto o diálogo estava aberto: "Esperar" não precisa de nada
    agirTela(r)
  } finally {
    dialogoTela = false
  }
}

/** X com a tela travada/morta: pergunta na hora */
async function fecharComTelaMorta(): Promise<void> {
  if (dialogoTela) return
  dialogoTela = true
  try {
    agirTela(
      await perguntarTela(
        'A tela do Meu Caderno não está respondendo.',
        'Não dá para conferir se tudo foi salvo. O que foi digitado nos últimos segundos pode não ter sido gravado.\n\nFechar encerra o app agora; Recarregar tenta abrir a tela de novo.',
        ['fechar', 'recarregar', 'cancelar'],
        'cancelar'
      )
    )
  } finally {
    dialogoTela = false
  }
}

/* =========================================================
   DESLIGAR / REINICIAR / SAIR DO WINDOWS
   - query-session-end: o Windows pergunta se pode encerrar. Não cancela (nunca chama
     preventDefault) nem pergunta nada: só pede para a interface gravar na hora o que estiver
     pendente (páginas e índice), sem esperar os temporizadores de 0,6 s / 0,4 s
   - session-end: o Windows vai encerrar o processo. Grava de forma síncrona, na hora, a versão
     mais nova de tudo o que ainda está na fila de gravação, e libera a janela para fechar
   - o backup completo NÃO roda nesse momento (pode demorar e atrasar o desligamento): fica para
     a próxima abertura (alteradoDesdeOUltimoBackup)
   ========================================================= */
let encerrandoSessao = false

function aoPerguntarEncerrar(): void {
  console.log('[sessao] query-session-end: gravando o que estiver pendente')
  win?.webContents.send('app:salvar-agora')
}

function aoEncerrarSessao(): void {
  encerrandoSessao = true
  saindo = true // sem backup de saída agora
  podeFechar = true // a janela fecha sem pedir para salvar de novo
  const n = gravarPendentesSincrono()
  console.log('[sessao] session-end: ' + n + ' arquivo(s) gravado(s) na hora')
}

/* "Reiniciar e atualizar": salva tudo pelo caminho do fechar; deu certo = a janela fecha e,
   já sem janela (nada mais pode ser digitado), window-all-closed faz o backup e roda o instalador */
function instalarComSalvamento(): Promise<ResultadoInstalar> {
  if (fechando || !win || telaMorta) return Promise.resolve('cancelado') // já está fechando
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
  if (alterado && config.backup.ativo && !problemaCofre)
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
      zoomFactor: zoomValido(config.zoom),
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

  // botão direito: corretor, recortar/copiar/colar, link e imagem (menuContexto.ts)
  instalarMenuContexto(win)

  // zoom: Ctrl + roda, Ctrl + =/+/-/0 (zoom.ts); o valor fica na configuração do app
  instalarZoom(win, config.zoom, (z) => {
    config.zoom = z
    void salvarConfig()
  })

  // antes de fechar, pede para a interface salvar o que estiver pendente;
  // se falhar, pergunta ao usuário em vez de fechar em silêncio
  win.on('close', (e) => {
    if (podeFechar) return
    e.preventDefault()
    // tela travada ou morta: o pedido de salvar nunca seria respondido, então pergunta na hora
    if (telaMorta || win?.webContents.isCrashed()) return void fecharComTelaMorta()
    if (fechando) return
    fechando = true
    pedirSalvarAntesDeFechar()
  })
  win.on('closed', () => {
    win = null
  })

  // desligar/reiniciar o Windows (ver "DESLIGAR / REINICIAR" acima). Nunca chama preventDefault
  win.on('query-session-end', () => aoPerguntarEncerrar())
  win.on('session-end', () => aoEncerrarSessao())

  // o processo da interface morreu (travou de vez, faltou memória, foi encerrado...)
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error(`[tela] o processo da interface parou: ${d.reason} (código ${d.exitCode})`)
    if (podeFechar || encerrandoSessao || d.reason === 'clean-exit') return
    telaMorta = 'parou'
    // um pedido de salvar em andamento nunca terá resposta: cancela (o diálogo abaixo decide)
    if (fechando) {
      clearTimeout(timerSalvar)
      pedidoSalvar++
      fechando = false
      if (depoisDeSalvar === 'instalar') terminarInstalar('cancelado')
    }
    void avisarTelaMorta('parou', d.reason)
  })
  win.on('unresponsive', () => {
    console.warn('[tela] a interface não está respondendo')
    if (podeFechar || encerrandoSessao) return
    telaMorta = 'travou'
    void avisarTelaMorta('travou')
  })
  win.on('responsive', () => {
    if (telaMorta === 'travou') telaMorta = null
    console.log('[tela] a interface voltou a responder')
  })
  // recarregou (ou carregou pela primeira vez): a tela está viva de novo
  win.webContents.on('did-finish-load', () => {
    telaMorta = null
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

  app
    .whenReady()
    .then(() => {
      // na Store o ID do app (AUMID) vem do pacote; trocar por outro quebraria o atalho fixado
      // na barra de tarefas e o agrupamento das janelas
      if (!NA_LOJA_REAL) app.setAppUserModelId('com.mateus.meucaderno')
      // câmera, microfone, notificações, localização...: negados (só copiar e tela cheia do vídeo)
      protegerPermissoes(session.defaultSession)
      // corretor do Windows em português do Brasil; nunca baixa dicionários
      configurarCorretor(session.defaultSession)
      try {
        carregarConfig()
      } catch (e) {
        // nada aqui deveria lançar erro; se lançar, a janela abre mesmo assim, com a tela do cofre
        console.error('Erro ao preparar o cofre', e)
        problemaCofre = {
          tipo: 'inacessivel',
          cofre: config?.cofre ?? '',
          motivo: motivoDoCofre(e)
        }
        config ??= { ...padraoDaConfig(), backup: { ...padraoDaConfig().backup, ativo: false } }
      }
      if (!problemaCofre) alterado = alteradoDesdeOUltimoBackup()

      protocol.handle('cofre', (req) => {
        // endereço com "%" mal formado (ex.: cofre://anexo/%E0): o decodeURIComponent lançaria
        // erro; vira 404 e a imagem mostra o cartão "Imagem indisponível"
        let nome: string
        let soMiniatura: boolean // a lista de anexos sem uso: só mostra, não traz da quarentena
        try {
          const u = new URL(req.url)
          nome = basename(decodeURIComponent(u.pathname))
          soMiniatura = u.searchParams.has('miniatura')
        } catch {
          return new Response('Endereço inválido', { status: 404 })
        }
        if (!nome) return new Response('Endereço inválido', { status: 404 })
        const arq = join(dirAnexos(), nome)
        // na quarentena de anexos sem uso (anexosSemUso.ts) e pedido de novo (Desfazer, colar
        // de novo, restaurar): volta para a pasta "anexos" e aparece normalmente
        if (!soMiniatura && !existsSync(arq) && NOME_DE_ANEXO.test(nome))
          return devolverDaQuarentena(cofre(), [nome]).then(() =>
            net.fetch(pathToFileURL(arq).toString())
          )
        return net.fetch(pathToFileURL(arq).toString())
      })

      registrarIPC()
      registrarImagens()
      registrarNotion(salvarAnexo)
      registrarIA()
      registrarExportar(dirAnexos)
      registrarBusca(dirPaginas)
      // Configurações › Sobre e suporte: só a QUANTIDADE de páginas e se o backup está ligado
      registrarSuporte({
        paginas: () => {
          try {
            const i = JSON.parse(semBOM(readFileSync(arqIndice(), 'utf8'))) as {
              paginas?: Record<string, { lixeira?: number }>
            }
            const lista = Object.values(i.paginas ?? {})
            return { total: lista.length, lixeira: lista.filter((p) => p?.lixeira).length }
          } catch {
            return null
          }
        },
        backupAtivo: () => !!config.backup.ativo
      })
      // "Medir desempenho": só números, só quando a pessoa pede; nada gravado nem enviado
      registrarDesempenho(() => win)
      registrarAtualizacao({
        janela: () => win,
        automatica: () => config.atualizacaoAutomatica,
        definirAutomatica: (ligada) => {
          config.atualizacaoAutomatica = ligada
          void salvarConfig()
        },
        instalarComSalvamento,
        dispensada: () => dispensadaValida(config.atualizacaoDispensada),
        definirDispensada: (versao) => {
          config.atualizacaoDispensada = versao
          void salvarConfig()
        }
      })
      criarJanela()

      // backup automático a cada 30 min (só se algo mudou e o cofre está acessível)
      setInterval(
        () => {
          if (alterado && config.backup.ativo && !problemaCofre)
            fazerBackup().catch((e) => console.error('Backup falhou', e))
        },
        30 * 60 * 1000
      )
    })
    .catch((e) => {
      // o processo nunca pode ficar aberto sem janela (e segurando o bloqueio de instância única)
      console.error('Erro ao abrir o app', e)
      dialog.showErrorBox(
        'Meu Caderno',
        'O app não conseguiu abrir: ' + ((e as Error)?.message || 'erro desconhecido')
      )
      app.exit(1)
    })

  app.on('before-quit', (e) => {
    if (saindo) return
    const comBackup = alterado && config.backup.ativo && !problemaCofre
    e.preventDefault()
    saindo = true
    // backup de saída (se precisar) e a última gravação da configuração, depois sai
    ;(comBackup ? fazerBackup() : Promise.resolve())
      .catch((err) => console.error('Backup ao sair falhou', err))
      .then(() => aguardarFila(arqConfig))
      .finally(() => app.quit())
  })

  app.on('window-all-closed', () => {
    if (instalarAoFechar) void instalarDeVez()
    else app.quit()
  })
}
