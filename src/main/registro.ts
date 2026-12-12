import { app } from 'electron'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync
} from 'fs'
import { homedir, release } from 'os'
import { join } from 'path'
import { format } from 'util'
import { semChave } from './chaves'
import { DA_LOJA, pastaPortatil } from './loja'
import { ouvir } from './seguranca'

/* =========================================================
   REGISTRO DE ERROS LOCAL (bug 29)
   - Arquivo no computador da pessoa: <pasta de dados do app>\registros\meu-caderno.log
     (a mesma pasta da configuração: ao lado do .exe na versão portátil, %APPDATA%\meu-caderno
     nas outras). Rotação: até 1 MB por arquivo e 3 antigos (meu-caderno.1.log ... .3.log)
   - Entra: console.error e console.warn do processo principal, erros da interface (mandados
     por IPC), tela que parou ou travou, início (versão, origem, Windows, Electron) e encerramento
   - NUNCA entra: texto e títulos de páginas, conteúdo de configurações, chaves de API, o que foi
     colado ou importado. Cada linha passa por limpar(): chaves trocadas por •••, a pasta do
     usuário vira %USERPROFILE%, nomes de arquivo que podem ser títulos (exportar, importar,
     salvar imagem) viram [arquivo].ext e cada linha tem no máximo 2000 caracteres
   - Gravar nunca trava o app nem lança erro: se não der, segue sem registro
   - Nada é enviado para a internet: o registro só sai do computador se a pessoa copiar
     ("Copiar informações para suporte", nas Configurações) e mandar
   ========================================================= */

const NOME = 'meu-caderno'
const ANTIGOS = 3
const LIMITE_LINHA = 2000
/** SÓ PARA OS TESTES (fora do app empacotado): tamanho máximo do arquivo menor, para conferir
 *  a rotação sem gravar 1 MB. No app empacotado nunca vale. */
const LIMITE_TESTE = app.isPackaged ? 0 : Number(process.env.MEU_CADERNO_TESTE_REGISTRO_LIMITE) || 0
const LIMITE_ARQUIVO = LIMITE_TESTE >= 2000 ? LIMITE_TESTE : 1024 * 1024

let pasta = ''
let arquivo = ''
let tamanho = -1 // tamanho do arquivo atual (-1 = ainda não lido)
let gravando = false // evita repetir se algo dentro da gravação chamar console.error

/** pasta dos registros (criada na primeira gravação) */
export function pastaRegistros(): string {
  if (!pasta) {
    try {
      pasta = join(pastaPortatil() ?? app.getPath('userData'), 'registros')
    } catch {
      pasta = ''
    }
  }
  return pasta
}

const arquivoAntigo = (n: number): string => join(pastaRegistros(), `${NOME}.${n}.log`)

/* ---------- limpeza de cada linha ---------- */

/** de onde vêm as chaves carregadas agora (ia.ts e imagens.ts se registram) */
const fontesDeChave: (() => string[])[] = []
export function registrarFonteDeChaves(fonte: () => string[]): void {
  fontesDeChave.push(fonte)
}

function chavesAgora(): string[] {
  const todas: string[] = []
  for (const f of fontesDeChave) {
    try {
      for (const c of f()) {
        if (!c || c.length < 4) continue
        todas.push(c)
        const codificada = encodeURIComponent(c) // a chave do Pixabay vai no endereço
        if (codificada !== c) todas.push(codificada)
      }
    } catch {
      /* sem a fonte, segue com as outras */
    }
  }
  return todas
}

const escaparRegex = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** variações da pasta do usuário (C:\Users\Nome, C:/Users/Nome, C:%5CUsers%5CNome...) */
function regexPerfil(): RegExp | null {
  let casa = ''
  try {
    casa = homedir()
  } catch {
    /* sem a pasta: só a regra genérica abaixo */
  }
  const partes = casa.split(/[\\/]+/).filter(Boolean)
  if (partes.length < 2) return null
  const sep = '(?:\\\\+|/+|%5C|%2F)'
  return new RegExp(partes.map(escaparRegex).join(sep), 'gi')
}
const PERFIL = regexPerfil()
/** qualquer C:\Users\<nome> (outra letra de unidade ou outro usuário) */
const PERFIL_GENERICO =
  /\b[A-Za-z]:(?:\\+|\/+|%5C|%2F)(?:Users|Usuários|Usuarios)(?:\\+|\/+|%5C|%2F)[^\\/\s'"`%<>|:*?]+/gi

/** extensões de arquivos que costumam ter o nome de uma página (exportar, importar do Notion,
 *  salvar imagem, anexos com o nome original): o nome sempre vira [arquivo] */
const EXT_DE_DOCUMENTO =
  /^\.(pdf|docx?|md|markdown|html?|txt|zip|csv|png|jpe?g|webp|gif|svg|bmp|ico|avif|tiff?|xlsx?|pptx?|odt|rtf|mp[34]|wav|webm|mov)$/i

/** um caminho: começa numa unidade (C:\), em %USERPROFILE% ou numa pasta de rede (\\pc\) e vai
 *  até uma aspa, o fim da linha ou um separador de frase (" · ", " ; ", " -> ") */
const CAMINHO =
  /(?:\b[A-Za-z]:|%USERPROFILE%|\\\\[\w.$-]+)[\\/][^\n\r'"`<>|]*?(?=$|[\n\r'"`<>|]| · | ; | -> )/g

/** nome de arquivo dentro de um caminho: "\Minha página.pdf" -> "\[arquivo].pdf". Ficam os
 *  nomes técnicos (ids de página, hash dos anexos, arquivos do app); qualquer nome com espaço,
 *  acento ou com extensão de documento/imagem é trocado */
function limparNomesDeArquivo(t: string): string {
  return t.replace(CAMINHO, (caminho) =>
    caminho.replace(
      /([\\/])([^\\/]{1,200}?)(\.[A-Za-z0-9]{1,8})(?=$|[\s),;:\]])/g,
      (tudo, sep: string, nome: string, ext: string) => {
        if (/^[0-9a-f]{16,}$/i.test(nome)) return tudo // anexo do cofre (nome = hash do conteúdo)
        if (EXT_DE_DOCUMENTO.test(ext) || !/^[A-Za-z0-9._-]+$/.test(nome))
          return `${sep}[arquivo]${ext}`
        return tudo
      }
    )
  )
}

/** tira o que não pode ir para o registro (vale para toda linha, de onde vier) */
export function limpar(texto: string): string {
  let t = semChave(String(texto), ...chavesAgora())
  if (PERFIL) t = t.replace(PERFIL, '%USERPROFILE%')
  t = t.replace(PERFIL_GENERICO, '%USERPROFILE%')
  t = limparNomesDeArquivo(t)
  // caracteres de controle (menos tab e quebra de linha) não vão para o arquivo
  t = t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '') // eslint-disable-line no-control-regex
  return t
}

/** mensagens vindas da interface: além do limpar(), tira textos entre aspas duplas (o
 *  ProseMirror e o JSON.parse põem trechos do conteúdo nas mensagens de erro) e trechos longos
 *  entre aspas simples */
export function limparDaTela(texto: string): string {
  return String(texto)
    .replace(/"[^"\n]*"/g, '"[texto]"')
    .replace(/“[^”\n]*”/g, '“[texto]”')
    .replace(/'[^'\n]{41,}'/g, "'[texto]'")
    .replace(/(Invalid content for node [\w-]+:).*/g, '$1 [conteúdo]')
}

/* ---------- gravação ---------- */

function dataHora(): string {
  const d = new Date()
  const p = (n: number, c = 2): string => String(n).padStart(c, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

function rodar(): void {
  try {
    if (existsSync(arquivoAntigo(ANTIGOS))) unlinkSync(arquivoAntigo(ANTIGOS))
  } catch {
    /* segue: o rename abaixo substitui */
  }
  for (let n = ANTIGOS - 1; n >= 1; n--) {
    try {
      if (existsSync(arquivoAntigo(n))) renameSync(arquivoAntigo(n), arquivoAntigo(n + 1))
    } catch {
      /* um antigo a menos */
    }
  }
  try {
    renameSync(arquivo, arquivoAntigo(1))
  } catch {
    /* não deu para girar: o arquivo atual continua crescendo até dar */
  }
  tamanho = existsSync(arquivo) ? tamanhoDoArquivo() : 0
}

function tamanhoDoArquivo(): number {
  try {
    return statSync(arquivo).size
  } catch {
    return 0
  }
}

export type Nivel = 'INFO' | 'AVISO' | 'ERRO' | 'TELA'

/** grava uma linha no registro (data e hora, nível, texto limpo). Nunca lança erro. */
export function registrar(nivel: Nivel, texto: string): void {
  if (gravando) return
  gravando = true
  try {
    const dir = pastaRegistros()
    if (!dir) return
    if (!arquivo) {
      mkdirSync(dir, { recursive: true })
      arquivo = join(dir, NOME + '.log')
    }
    const prefixo = `${dataHora()} [${nivel}] `
    let corpo = limpar(texto).replace(/\r?\n/g, '\n    ') // continuação recuada (pilhas)
    // a linha inteira (com data e nível) tem no máximo LIMITE_LINHA caracteres
    const max = LIMITE_LINHA - prefixo.length
    if (corpo.length > max) corpo = corpo.slice(0, max - 1) + '…'
    const linha = prefixo + corpo + '\n'
    const bytes = Buffer.byteLength(linha)
    if (tamanho < 0) tamanho = tamanhoDoArquivo()
    if (tamanho > 0 && tamanho + bytes > LIMITE_ARQUIVO) rodar()
    appendFileSync(arquivo, linha)
    tamanho += bytes
  } catch {
    /* sem registro: o app segue normalmente */
  } finally {
    gravando = false
  }
}

/** as últimas `n` linhas do registro (do arquivo atual e, se faltar, do anterior), já limpas */
export function ultimasLinhas(n: number): string[] {
  const ler = (arq: string): string[] => {
    try {
      return readFileSync(arq, 'utf8').split(/\r?\n/).filter(Boolean)
    } catch {
      return []
    }
  }
  const dir = pastaRegistros()
  if (!dir) return []
  let linhas = ler(join(dir, NOME + '.log'))
  if (linhas.length < n) linhas = [...ler(arquivoAntigo(1)), ...linhas]
  const fim = linhas.slice(-n)
  // não começa no meio de um registro (linhas recuadas = continuação de uma pilha)
  while (fim.length && /^\s/.test(fim[0])) fim.shift()
  return fim.map((l) => limpar(l))
}

/* ---------- origem e início ---------- */

/** de onde veio esta cópia do app */
export function origemDoApp(): string {
  if (DA_LOJA) return 'Microsoft Store'
  if (pastaPortatil()) return 'portátil (GitHub)'
  return 'instalador do GitHub'
}

/** versão do Windows ("10.0.26300") */
export const versaoWindows = (): string => {
  try {
    return release()
  } catch {
    return 'desconhecida'
  }
}

let iniciado = false

/** liga o registro: console.error/console.warn do processo principal, erros não tratados de
 *  promessas, erros da interface (IPC) e as linhas de início e encerramento */
export function iniciarRegistro(): void {
  if (iniciado) return
  iniciado = true
  const erroOriginal = console.error.bind(console)
  const avisoOriginal = console.warn.bind(console)
  console.error = (...args: unknown[]): void => {
    erroOriginal(...args)
    registrar('ERRO', format(...args))
  }
  console.warn = (...args: unknown[]): void => {
    avisoOriginal(...args)
    registrar('AVISO', format(...args))
  }
  process.on('unhandledRejection', (motivo) => {
    console.error('Promessa rejeitada sem tratamento:', motivo)
  })

  registrar(
    'INFO',
    `início: Meu Caderno ${app.getVersion()} · ${origemDoApp()}` +
      (app.isPackaged ? '' : ' · sem empacotar (teste ou desenvolvimento)') +
      ` · Windows ${versaoWindows()} (${process.arch}) · Electron ${process.versions.electron}` +
      ` · Chromium ${process.versions.chrome}`
  )
  app.on('will-quit', () => registrar('INFO', 'encerramento'))

  // erros da interface (window error e unhandledrejection, main.tsx). Mesma checagem de
  // remetente das outras mensagens; no máximo 30 por minuto (um erro em laço não enche o disco)
  let janela = 0
  let nesteMinuto = 0
  ouvir('registro:erroTela', (_e, dados) => {
    const agora = Date.now()
    if (agora - janela > 60_000) {
      janela = agora
      nesteMinuto = 0
    }
    if (++nesteMinuto > 30) {
      if (nesteMinuto === 31)
        registrar('TELA', 'muitos erros da interface: os próximos deste minuto foram ignorados')
      return
    }
    const d = (dados && typeof dados === 'object' ? dados : {}) as Record<string, unknown>
    const texto = (v: unknown, max: number): string =>
      typeof v === 'string' ? v.slice(0, max) : ''
    const tipo = d.tipo === 'promessa' ? 'promessa rejeitada' : 'erro'
    const mensagem = texto(d.mensagem, 600)
    // da pilha só os primeiros quadros (arquivo:linha), sem o texto da mensagem repetido
    const pilha = texto(d.pilha, 3000)
      .split('\n')
      .filter((l) => /^\s*at\s/.test(l))
      .slice(0, 6)
      .map((l) => l.trim())
      .join('\n')
    const onde = texto(d.onde, 300)
    registrar(
      'TELA',
      limparDaTela(
        `${tipo} na interface: ${mensagem || '(sem mensagem)'}${onde ? ` (${onde})` : ''}`
      ) + (pilha ? '\n' + limparDaTela(pilha) : '')
    )
  })
}
