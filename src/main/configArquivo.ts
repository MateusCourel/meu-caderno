import { copyFileSync, existsSync, readFileSync } from 'fs'
import { basename, dirname, join } from 'path'

/* =========================================================
   ARQUIVOS DE CONFIGURAÇÃO (config do cofre, IA, imagens)
   Um arquivo que existe mas não dá para ler (truncado por queda de energia, mexido à mão...)
   nunca é regravado em silêncio: primeiro vira uma cópia "<nome>.corrompido-<data>.json" ao
   lado, e quem chamou decide o que avisar. O conteúdo nunca vai para o log (pode ter chaves).
   ========================================================= */

/** "2026-12-11_14-03-09" (data e hora locais) */
export function carimbo(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
}

export type LeituraConfig =
  | { estado: 'ok'; dados: Record<string, unknown> }
  | { estado: 'ausente' }
  /** `copia`: caminho da cópia guardada (null se nem a cópia deu para fazer); `texto`: o
   *  conteúdo lido (só para tentar recuperar algum campo; nunca registrar em log) */
  | { estado: 'ilegivel'; copia: string | null; texto: string }

/** textos que já viraram cópia nesta abertura (para "Tentar de novo" não criar outra igual) */
const copiados = new Map<string, string>()

/** lê um JSON de configuração. Ilegível (ou que não é um objeto) = guarda uma cópia e avisa. */
export function lerConfig(arq: string): LeituraConfig {
  let texto: string
  try {
    texto = readFileSync(arq, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { estado: 'ausente' }
    // existe mas não deu para ler (sem permissão, bloqueado...): também não pode ser regravado
    return { estado: 'ilegivel', copia: null, texto: '' }
  }
  try {
    const dados = JSON.parse(texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto)
    if (dados && typeof dados === 'object' && !Array.isArray(dados)) return { estado: 'ok', dados }
  } catch {
    /* cai na cópia abaixo */
  }
  const chave = arq.toLowerCase() + '\n' + texto
  let copia = copiados.get(chave) ?? null
  if (!copia || !existsSync(copia)) {
    const nome = basename(arq).replace(/\.json$/i, '')
    copia = join(dirname(arq), `${nome}.corrompido-${carimbo()}.json`)
    try {
      copyFileSync(arq, copia)
      copiados.set(chave, copia)
    } catch (e) {
      console.error('Não consegui guardar a cópia de', arq, (e as Error)?.message ?? 'erro')
      copia = null
    }
  }
  console.warn('Configuração ilegível:', arq, copia ? '(cópia em ' + copia + ')' : '(sem cópia)')
  return { estado: 'ilegivel', copia, texto }
}

/** aviso para a interface quando a configuração da IA ou das imagens não pôde ser lida */
export function avisoConfigIlegivel(deQue: string, copia: string | null): string {
  return (
    `O arquivo de configuração ${deQue} não pôde ser lido` +
    (copia ? ` (uma cópia dele foi guardada em "${copia}")` : '') +
    '. A chave salva não foi usada: cole a chave de novo para continuar.'
  )
}

/** procura um campo de texto ("nome": "valor") num JSON quebrado; null se não achar */
export function textoDoCampo(texto: string, campo: string): string | null {
  const m = new RegExp(`"${campo}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(texto)
  if (!m) return null
  try {
    const v = JSON.parse('"' + m[1] + '"')
    return typeof v === 'string' && v.trim() ? v : null
  } catch {
    return null
  }
}

/** procura um campo true/false ("nome": true) num JSON quebrado; null se não achar */
export function simNaoDoCampo(texto: string, campo: string): boolean | null {
  const m = new RegExp(`"${campo}"\\s*:\\s*(true|false)`).exec(texto)
  return m ? m[1] === 'true' : null
}
