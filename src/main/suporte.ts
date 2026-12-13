import { app, clipboard, shell } from 'electron'
import { promises as fs } from 'fs'
import { arch } from 'os'
import { join } from 'path'
import { modoIA } from './ia'
import { origemDoApp, pastaRegistros, ultimasLinhas, versaoWindows } from './registro'
import { tratar } from './seguranca'

/* =========================================================
   SOBRE E SUPORTE (Configurações › Sobre e suporte)
   - "Copiar informações para suporte": monta um texto com versão, origem, Windows, Electron,
     idioma, QUANTIDADE de páginas, backup ligado ou não, modo do Assistente (nunca a chave) e
     as últimas 50 linhas do registro (já limpas, registro.ts). A interface mostra o texto
     antes; a área de transferência só é usada quando a pessoa clica em "Copiar", e o que vai
     é exatamente o texto mostrado (o último montado aqui)
   - "Abrir a pasta dos registros": só essa pasta, no Explorador
   - "Licenças de terceiros": o AVISOS-DE-TERCEIROS.md que vai junto com o app (extraResources),
     mostrado num painel só de leitura (sem empacotar: o da raiz do projeto)
   ========================================================= */

/** SÓ PARA OS TESTES (fora do app empacotado): com MEU_CADERNO_TESTE_COPIA=1 o texto que seria
 *  copiado fica em globalThis.__copiaSuporte e a área de transferência do Windows não é tocada.
 *  No app empacotado nunca vale. */
const COPIA_TESTE = !app.isPackaged && process.env.MEU_CADERNO_TESTE_COPIA === '1'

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
    const pasta = pastaRegistros()
    if (!pasta) return 'pasta dos registros indisponível'
    await fs.mkdir(pasta, { recursive: true })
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
