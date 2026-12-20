import { app, shell } from 'electron'
import type { BrowserWindow } from 'electron'
import { join } from 'path'
import type { AppUpdater, Logger } from 'electron-updater'
import { tratar } from './seguranca'
import { DA_LOJA } from './loja'

/* =========================================================
   ATUALIZAÇÃO AUTOMÁTICA (electron-updater + GitHub Releases)
   - Instalador (NSIS): verifica ~10 s depois de abrir e a cada ~4 h, baixa em segundo plano e
     avisa "Versão X pronta para instalar". "Depois" = instala sozinho quando o app fechar.
   - Portátil: o electron-updater não troca o .exe portátil; só verifica e oferece a página
     de download (URL fixa abaixo).
   - Só consulta as Releases PUBLICADAS de github.com/MateusCourel/meu-caderno (app-update.yml,
     gerado pelo electron-builder a partir de electron-builder.yml). Nada do cofre é enviado.
   - Versão da Microsoft Store (loja.ts): DESLIGADO por completo (a Store atualiza o app). O
     electron-updater nem é carregado, nada é agendado e nenhum pedido é feito ao GitHub; vale
     também com a variável de teste da atualização.
   - Fora do app empacotado não faz NADA (nem carrega o electron-updater), a não ser com a
     variável de teste MEU_CADERNO_TESTE_ATUALIZACAO (ver configTeste).
   - O arquivo baixado é sempre conferido pelo sha512 do latest.yml (padrão do electron-updater;
     não desligar).
   ========================================================= */

export type ModoAtualizacao = 'instalador' | 'portatil'

/* mesmo formato de EstadoAtualizacao / InfoAtualizacao em preload/index.d.ts */
type Estado =
  | { fase: 'ocioso' }
  | { fase: 'verificando' }
  | { fase: 'atualizado' }
  | { fase: 'baixando'; versao: string; porcentagem: number }
  | { fase: 'pronta'; versao: string }
  | { fase: 'disponivel'; versao: string; dispensada?: boolean }
  | { fase: 'erro'; motivo: string }

interface Info {
  versaoAtual: string
  modo: ModoAtualizacao | null
  /** versão da Microsoft Store: quem atualiza é a Store (modo é sempre null) */
  loja: boolean
  automatica: boolean
  estado: Estado
}

/* página das versões (portátil): fixa aqui no main; nada vindo da interface vira URL */
const PAGINA_DOWNLOAD = 'https://github.com/MateusCourel/meu-caderno/releases/latest'

const ESPERA_PRIMEIRA = 10_000 // depois de abrir: não pesa na abertura do app
const INTERVALO = 4 * 60 * 60 * 1000 // ~4 horas

/* ---------- o que vem do index.ts ---------- */
interface Ligacoes {
  janela: () => BrowserWindow | null
  automatica: () => boolean
  definirAutomatica: (ligada: boolean) => void
  /** salva tudo pelo mesmo caminho do fechar e, se deu certo, chama aplicarAtualizacao() */
  instalarComSalvamento: () => Promise<ResultadoInstalar>
  /** portátil: versão cujo aviso a pessoa dispensou ("Depois" ou ×), guardada na configuração */
  dispensada: () => string | undefined
  definirDispensada: (versao: string) => void
}

export type ResultadoInstalar = 'instalando' | 'cancelado' | 'indisponivel' | 'falhou' | 'teste'

let ligacoes: Ligacoes
let estado: Estado = { fase: 'ocioso' }
let atualizador: AppUpdater | null = null
let carregando: Promise<AppUpdater | null> | null = null
let verificacao: Promise<void> | null = null
let cicloManual = false // a verificação em andamento foi pedida pelo botão? (aí o erro aparece)
let timerPrimeira: NodeJS.Timeout | undefined
let timerIntervalo: NodeJS.Timeout | undefined

/* ---------- variável de teste ---------- */
/* SÓ PARA OS TESTES AUTOMÁTICOS (no mesmo espírito da MEU_CADERNO_TESTE_LIBERAR, download.ts):
   fora do app empacotado e com MEU_CADERNO_TESTE_ATUALIZACAO="<instalador|portatil> http://127.0.0.1:<porta>/",
   o atualizador usa um provedor "generic" nesse servidor local em vez do GitHub, e o modo
   (instalador ou portátil) vem da variável (o ambiente de teste roda como portátil).
   No modo de teste: o cache do download fica dentro do --user-data-dir (nunca o %LOCALAPPDATA%
   real), nada é instalado ao sair e o "Reiniciar e atualizar" para antes do instalador.
   No app empacotado isso nunca vale, nem com a variável. */
interface ConfigTeste {
  modo: ModoAtualizacao
  url: string
}

function configTeste(): ConfigTeste | null {
  if (app.isPackaged) return null
  const v = process.env.MEU_CADERNO_TESTE_ATUALIZACAO
  const m = v
    ? /^(instalador|portatil) (http:\/\/127\.0\.0\.1:\d{2,5}\/[A-Za-z0-9/_-]*)$/.exec(v)
    : null
  return m ? { modo: m[1] as ModoAtualizacao, url: m[2] } : null
}
const TESTE = DA_LOJA ? null : configTeste()

/** modo de teste: quando o "Reiniciar e atualizar" foi interceptado (Date.now()). Os testes leem
 *  globalThis.__testeAtualizacao pelo inspetor do processo principal; fora do teste não existe. */
const registroTeste: { interceptado: number[] } = { interceptado: [] }
if (TESTE) Object.assign(globalThis, { __testeAtualizacao: registroTeste })

/* ---------- modo ---------- */
function modo(): ModoAtualizacao | null {
  if (DA_LOJA) return null // a Store atualiza; antes até da variável de teste
  if (TESTE) return TESTE.modo
  if (!app.isPackaged || process.platform !== 'win32') return null
  return process.env.PORTABLE_EXECUTABLE_DIR ? 'portatil' : 'instalador'
}

function info(): Info {
  return {
    versaoAtual: app.getVersion(),
    modo: modo(),
    loja: DA_LOJA,
    automatica: ligacoes.automatica(),
    estado
  }
}

function definir(novo: Estado): void {
  estado = novo
  const w = ligacoes.janela()
  if (w && !w.isDestroyed()) w.webContents.send('atualizacao:mudou', info())
}

/* ---------- log discreto (só o essencial; nunca chaves nem conteúdo de nota) ---------- */
const PREFIXO = '[atualização]'
const logDiscreto: Logger = {
  info: (m?: unknown) => console.log(PREFIXO, String(m ?? '').slice(0, 300)),
  warn: (m?: unknown) => console.warn(PREFIXO, String(m ?? '').slice(0, 300)),
  error: (m?: unknown) =>
    console.warn(
      PREFIXO,
      String(m ?? '')
        .split('\n')[0]
        .slice(0, 300)
    )
}

/** a primeira linha do erro (sem a pilha), para o log */
const resumo = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).split('\n')[0].slice(0, 300)

/** mensagem amigável para quem clicou em "Verificar agora" */
function motivoAmigavel(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  const codigo = (e as { code?: string })?.code ?? ''
  if (/sha512 checksum mismatch|ERR_CHECKSUM_MISMATCH/i.test(msg + codigo))
    return 'O arquivo baixado não passou na verificação de segurança e foi descartado. Tente de novo mais tarde.'
  if (codigo === 'ERR_UPDATER_INVALID_SIGNATURE')
    return 'O arquivo baixado não tem a assinatura do Meu Caderno e foi descartado.'
  if (
    /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|net::ERR_|socket hang up|timeout/i.test(
      msg + ' ' + codigo
    )
  )
    return 'Não foi possível falar com o GitHub. Confira a internet e tente de novo.'
  if (
    /\b404\b|ERR_UPDATER_LATEST_VERSION_NOT_FOUND|ERR_UPDATER_CHANNEL_FILE_NOT_FOUND/.test(
      msg + codigo
    )
  )
    return 'Não encontrei as informações da versão nova no GitHub. Tente de novo mais tarde.'
  return 'Não foi possível verificar atualizações agora. Tente de novo mais tarde.'
}

/** só versões no formato X.Y.Z (com sufixo opcional) aparecem na tela */
const versaoValida = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 40 && /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/.test(v)

/** portátil (1.2, rodada 2): a versão encontrada é maior que a dispensada? (sem dispensada: sim).
 *  Compara só o X.Y.Z (pré-lançamentos não chegam aqui: allowPrerelease desligado) */
export function avisarDeNovo(versao: string, dispensada: string | undefined): boolean {
  if (!dispensada) return true
  const partes = (v: string): number[] => v.split(/[-+]/)[0].split('.').map(Number)
  const a = partes(versao)
  const b = partes(dispensada)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

/** versão dispensada lida da configuração: só uma versão válida vale */
export const dispensadaValida = (v: unknown): string | undefined =>
  versaoValida(v) ? v : undefined

/* ---------- carregar o electron-updater (só quando for verificar) ---------- */
type ModuloAtualizador = Partial<typeof import('electron-updater')> & {
  default?: Partial<typeof import('electron-updater')>
}

function carregar(): Promise<AppUpdater | null> {
  const m = modo()
  if (!m) return Promise.resolve(null)
  if (!carregando) {
    carregando = import('electron-updater')
      .then((modulo: ModuloAtualizador) => {
        // o electron-updater é CommonJS: no import() o autoUpdater pode vir só dentro de "default"
        const autoUpdater = modulo.autoUpdater ?? modulo.default?.autoUpdater
        if (!autoUpdater) throw new Error('autoUpdater ausente no electron-updater')
        autoUpdater.logger = logDiscreto
        autoUpdater.autoDownload = false // o download é pedido daqui (instalador) ou nunca (portátil)
        autoUpdater.allowPrerelease = false
        autoUpdater.allowDowngrade = false
        autoUpdater.disableWebInstaller = true // não usamos instalador web
        // "Depois" = instala ao fechar o app (o fechar normal já salva tudo antes de sair).
        // Portátil: nada a instalar. Teste: NUNCA roda o "instalador" falso ao sair.
        autoUpdater.autoInstallOnAppQuit = m === 'instalador' && !TESTE
        // Assinatura de código: o electron-builder põe o publisherName no app-update.yml quando o
        // app for assinado, e o NsisUpdater confere o publicador do instalador baixado antes de
        // aceitá-lo (ERR_UPDATER_INVALID_SIGNATURE).
        // TODO(assinatura): quando houver certificado, conferir que o app-update.yml do pacote tem
        // o publisherName (win.signtoolOptions.publisherName ou o calculado do certificado) e
        // testar a recusa de um instalador com outro publicador. Não desligar a verificação.
        if (TESTE) {
          autoUpdater.forceDevUpdateConfig = true // lê dev-app-update.yml (sem publisherName)
          // o cache do download (AppAdapter.getAppCacheDir) fica no --user-data-dir do teste
          process.env.LOCALAPPDATA = join(app.getPath('userData'), 'teste-atualizacao-cache')
          autoUpdater.setFeedURL({ provider: 'generic', url: TESTE.url })
          console.log(PREFIXO, 'modo de teste:', TESTE.modo, TESTE.url)
          // registra o que o app instalado faria ao sair com uma versão baixada ("Depois")
          app.once('quit', () => {
            if (estado.fase === 'pronta' && registroTeste.interceptado.length === 0)
              console.log(
                PREFIXO,
                `TESTE: ao sair, o app instalado instalaria a ${estado.versao} (nada instalado no teste)`
              )
          })
        }
        autoUpdater.on('download-progress', (p: { percent?: number }) => {
          if (estado.fase !== 'baixando') return
          const porcentagem = Math.max(0, Math.min(100, Math.floor(Number(p?.percent) || 0)))
          if (porcentagem !== estado.porcentagem) definir({ ...estado, porcentagem })
        })
        atualizador = autoUpdater
        return autoUpdater
      })
      .catch((e) => {
        console.warn(PREFIXO, 'não consegui carregar o atualizador:', resumo(e))
        carregando = null
        return null
      })
  }
  return carregando
}

/* ---------- verificar (e baixar, no instalador) ---------- */
function verificar(manual: boolean): Promise<void> {
  if (manual) cicloManual = true
  if (verificacao) return verificacao
  // já baixada: nada a verificar de novo até instalar (o aviso já foi mostrado)
  if (estado.fase === 'pronta') {
    if (manual) definir(estado) // reenvia para a tela mostrar "Pronta para instalar"
    cicloManual = false
    return Promise.resolve()
  }
  const anterior = estado
  verificacao = (async () => {
    const au = await carregar()
    if (!au) {
      if (cicloManual)
        definir({ fase: 'erro', motivo: 'O atualizador não está disponível nesta versão.' })
      return
    }
    definir({ fase: 'verificando' })
    try {
      const r = await au.checkForUpdates()
      const versao = r?.updateInfo?.version
      if (!r || !r.isUpdateAvailable || !versaoValida(versao)) {
        definir({ fase: 'atualizado' })
        return
      }
      if (modo() === 'portatil') {
        // o aviso volta só quando sair uma versão MAIOR que a dispensada (o status nas
        // Configurações mostra a versão disponível de qualquer jeito)
        const dispensada = !avisarDeNovo(versao, ligacoes.dispensada())
        definir({ fase: 'disponivel', versao, ...(dispensada ? { dispensada } : {}) })
        return
      }
      definir({ fase: 'baixando', versao, porcentagem: 0 })
      await au.downloadUpdate() // confere o sha512 do latest.yml; arquivo errado = erro
      definir({ fase: 'pronta', versao })
    } catch (e) {
      console.warn(PREFIXO, 'verificação/download falhou:', resumo(e))
      if (cicloManual) definir({ fase: 'erro', motivo: motivoAmigavel(e) })
      // automática: só o log; a tela volta ao que mostrava antes (sem aviso)
      else
        definir(
          anterior.fase === 'verificando' || anterior.fase === 'baixando'
            ? { fase: 'ocioso' }
            : anterior
        )
    }
  })().finally(() => {
    verificacao = null
    cicloManual = false
  })
  return verificacao
}

/* ---------- agenda: ~10 s depois de abrir e a cada ~4 h ---------- */
function agendar(): void {
  clearTimeout(timerPrimeira)
  clearInterval(timerIntervalo)
  timerPrimeira = timerIntervalo = undefined
  if (!modo() || !ligacoes.automatica()) return
  timerPrimeira = setTimeout(() => void verificar(false), ESPERA_PRIMEIRA)
  timerIntervalo = setInterval(() => void verificar(false), INTERVALO)
}

/* ---------- instalar ("Reiniciar e atualizar") ---------- */
/** chamado pelo index.ts DEPOIS que tudo foi salvo e a janela fechou (mesmo caminho do X).
 *  'instalando' = o instalador foi iniciado e o app vai sair; 'teste' = interceptado (testes);
 *  nos outros casos quem chamou fecha o app normalmente. */
export function aplicarAtualizacao(): ResultadoInstalar {
  if (estado.fase !== 'pronta' || !atualizador) return 'indisponivel'
  if (TESTE) {
    // para ANTES do instalador: o "instalador" do teste é um arquivo falso e nada pode ser
    // instalado no Windows durante os testes
    const agora = Date.now()
    registroTeste.interceptado.push(agora)
    console.log(PREFIXO, `TESTE: quitAndInstall interceptado em ${agora} (depois de salvar)`)
    return 'teste'
  }
  let falhou = false
  const aoErro = (): void => {
    falhou = true
  }
  atualizador.once('error', aoErro)
  // silencioso (usa a pasta da instalação atual) e abre o app de novo no fim
  atualizador.quitAndInstall(true, true)
  atualizador.removeListener('error', aoErro)
  if (falhou) {
    definir({
      fase: 'erro',
      motivo: 'Não consegui iniciar a instalação. Ela será feita quando o app for fechado.'
    })
    return 'falhou'
  }
  return 'instalando'
}

/* ---------- IPC ---------- */
export function registrarAtualizacao(l: Ligacoes): void {
  ligacoes = l
  if (DA_LOJA) console.log(PREFIXO, 'desligada: a Microsoft Store atualiza esta versão')

  tratar('atualizacao:estado', () => info())

  tratar('atualizacao:verificar', async () => {
    if (!modo()) return info()
    await verificar(true)
    return info()
  })

  tratar('atualizacao:automatica', (_e, ligada: unknown) => {
    if (typeof ligada !== 'boolean') throw new Error('valor inválido')
    if (DA_LOJA) return info() // na Store não há opção de atualização no app
    ligacoes.definirAutomatica(ligada)
    agendar()
    definir(estado) // avisa a tela (a caixa nas Configurações segue o valor gravado)
    return info()
  })

  tratar('atualizacao:instalar', () => {
    if (estado.fase !== 'pronta' || modo() !== 'instalador') return 'indisponivel'
    return ligacoes.instalarComSalvamento()
  })

  // portátil: "Depois" ou × no aviso "Versão X disponível" guarda a versão na configuração do
  // app (nunca no cofre). A versão vem do estado do main, não da tela. Instalador: só na sessão
  tratar('atualizacao:dispensar', () => {
    if (modo() !== 'portatil' || estado.fase !== 'disponivel') return false
    ligacoes.definirDispensada(estado.versao)
    definir({ ...estado, dispensada: true })
    return true
  })

  tratar('atualizacao:abrirPagina', async () => {
    if (modo() !== 'portatil') return false
    const url = new URL(PAGINA_DOWNLOAD) // fixa; a conferência é só por garantia
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') return false
    await shell.openExternal(url.toString())
    return true
  })

  agendar()
}
