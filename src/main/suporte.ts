import { app, clipboard, shell } from 'electron'
import { existsSync, promises as fs, statSync } from 'fs'
import { arch } from 'os'
import { isAbsolute, join, relative } from 'path'
import { modoIA } from './ia'
import { DA_LOJA, pastasPrivadasDoPacote } from './loja'
import { origemDoApp, pastaRegistros, ultimasLinhas, versaoWindows } from './registro'
import { tratar } from './seguranca'

/* =========================================================
   SOBRE E SUPORTE (Configurações › Sobre e suporte)
   - "Copiar informações para suporte": monta um texto com versão, origem, Windows, Electron,
     idioma, QUANTIDADE de páginas, backup ligado ou não, modo do Assistente (nunca a chave) e
     as últimas 50 linhas do registro (já limpas, registro.ts). A interface mostra o texto
     antes; a área de transferência só é usada quando a pessoa clica em "Copiar", e o que vai
     é exatamente o texto mostrado (o último montado aqui)
   - "Abrir a pasta dos registros": só essa pasta, no Explorador. Na versão da Store o Windows
     pode ter gravado o registro na pasta privada do pacote (%LOCALAPPDATA%\Packages\
     MateusCourel.MeuCaderno_<código>\LocalCache\Roaming\meu-caderno\registros), que o
     Explorador (fora do pacote) não vê no lugar de %APPDATA%: abre a pasta onde o
     meu-caderno.log está de verdade (pastaParaAbrir, abaixo)
   - "Licenças de terceiros": o AVISOS-DE-TERCEIROS.md que vai junto com o app (extraResources),
     mostrado num painel só de leitura (sem empacotar: o da raiz do projeto)
   ========================================================= */

/** SÓ PARA OS TESTES (fora do app empacotado): com MEU_CADERNO_TESTE_COPIA=1 o texto que seria
 *  copiado fica em globalThis.__copiaSuporte e a área de transferência do Windows não é tocada.
 *  No app empacotado nunca vale. */
const COPIA_TESTE = !app.isPackaged && process.env.MEU_CADERNO_TESTE_COPIA === '1'

/** SÓ PARA OS TESTES (fora do app empacotado): com MEU_CADERNO_TESTE_ABRIR_PASTA=1 o
 *  "Abrir a pasta dos registros" não abre o Explorador: só anota o caminho em
 *  globalThis.__pastasAbertas. No app empacotado nunca vale. */
const ABRIR_TESTE = !app.isPackaged && process.env.MEU_CADERNO_TESTE_ABRIR_PASTA === '1'

const temLog = (pasta: string): boolean => existsSync(join(pasta, 'meu-caderno.log'))
const ehPasta = (pasta: string): boolean => {
  try {
    return statSync(pasta).isDirectory()
  } catch {
    return false
  }
}

/** a pasta dos registros que o Explorador deve abrir. Fora da Store: a de sempre (criada se
 *  faltar). Na Store (o Explorador roda fora do pacote e vê o %APPDATA% real):
 *  1. a pasta privada do pacote, se o meu-caderno.log estiver lá (o app lê primeiro a cópia
 *     privada, então é nela que ele grava);
 *  2. senão, a pasta real, se o log estiver lá (PC que já tinha a versão do GitHub);
 *  3. senão, cria a pasta pelo caminho normal (na Store o Windows a cria na pasta privada) e abre
 *     a privada, se ela passou a existir, ou a real. */
async function pastaParaAbrir(): Promise<string | null> {
  const real = pastaRegistros()
  if (!real) return null
  if (!DA_LOJA) {
    await fs.mkdir(real, { recursive: true })
    return real
  }
  let dentro = relative(app.getPath('appData'), real)
  if (!dentro || dentro.startsWith('..') || isAbsolute(dentro))
    dentro = join('meu-caderno', 'registros')
  const privadas = pastasPrivadasDoPacote(dentro)
  const privadaComLog = privadas.find(temLog)
  if (privadaComLog) return privadaComLog
  if (temLog(real)) return real
  await fs.mkdir(real, { recursive: true })
  return privadas.find(ehPasta) ?? real
}

export interface DadosDoCaderno {
  /** número de páginas (fora e dentro da Lixeira); null se o índice não pôde ser lido */
  paginas: () => { total: number; lixeira: number } | null
  backupAtivo: () => boolean
}

let ultimoTexto = ''

function montarTexto(dados: DadosDoCaderno): string {
  const p = dados.paginas()
  const linhas = ultimasLinhas(50)
  return [
    'Meu Caderno — informações para suporte',
    `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
    '',
    `Versão: ${app.getVersion()}`,
    `Origem: ${origemDoApp()}${app.isPackaged ? '' : ' (sem empacotar)'}`,
    `Windows: ${versaoWindows()} · arquitetura ${arch()} (app ${process.arch})`,
    `Electron: ${process.versions.electron} · Chromium: ${process.versions.chrome}`,
    `Idioma: ${app.getLocale()}`,
    `Páginas: ${p ? `${p.total} (${p.lixeira} na Lixeira)` : 'não deu para contar'}`,
    `Backup automático: ${dados.backupAtivo() ? 'ligado' : 'desligado'}`,
    `Assistente de IA: ${modoIA() === 'gemini' ? 'Gemini' : 'modo manual'}`,
    '',
    linhas.length === 0
      ? 'Registro de erros:'
      : linhas.length === 1
        ? 'Última linha do registro de erros:'
        : `Últimas ${linhas.length} linhas do registro de erros:`,
    ...(linhas.length ? linhas : ['(registro vazio)'])
  ].join('\n')
}

export function registrarSuporte(dados: DadosDoCaderno): void {
  tratar('suporte:info', () => ({ versao: app.getVersion(), origem: origemDoApp() }))

  tratar('suporte:texto', () => {
    ultimoTexto = montarTexto(dados)
    return ultimoTexto
  })

  // copia o texto que a pessoa acabou de ver (nunca um texto mandado pela página)
  tratar('suporte:copiar', () => {
    if (!ultimoTexto) return false
    if (COPIA_TESTE) (globalThis as { __copiaSuporte?: string }).__copiaSuporte = ultimoTexto
    else clipboard.writeText(ultimoTexto)
    return true
  })

  tratar('suporte:abrirRegistros', async () => {
    const pasta = await pastaParaAbrir()
    if (!pasta) return 'pasta dos registros indisponível'
    if (ABRIR_TESTE) {
      const g = globalThis as { __pastasAbertas?: string[] }
      ;(g.__pastasAbertas ??= []).push(pasta)
      return ''
    }
    return shell.openPath(pasta)
  })

  tratar('sobre:licencas', async () => {
    const arq = app.isPackaged
      ? join(process.resourcesPath, 'AVISOS-DE-TERCEIROS.md')
      : join(app.getAppPath(), 'AVISOS-DE-TERCEIROS.md')
    try {
      const texto = await fs.readFile(arq, 'utf8')
      return texto.slice(0, 2_000_000)
    } catch {
      return 'Não foi possível ler o arquivo de licenças de terceiros (AVISOS-DE-TERCEIROS.md).'
    }
  })
}
