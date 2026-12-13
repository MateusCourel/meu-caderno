import { promises as fs } from 'fs'
import { basename, join } from 'path'
import { gunzip } from 'zlib'
import { promisify } from 'util'
import { LIMITE_BACKUP_DESCOMPACTADO } from './limites'

/* =========================================================
   LEITURA DOS BACKUPS (um jeito só, para a restauração completa e a de uma página)
   Formato (gravado por executarBackup, em index.ts):
   - <pasta de backup>\versoes\caderno-AAAA-MM-DD_HH-MM-SS.json.gz: um JSON compactado com
     { formato: 'meu-caderno-backup', versao: 1, criado, indice, paginas: { [id]: { blocos } } }
     (o indice.json inteiro e o conteúdo de todas as páginas, inclusive as da Lixeira)
   - <pasta de backup>\anexos\<hash>.<ext>: os anexos, copiados uma vez só e compartilhados por
     todos os backups (o nome é o hash do conteúdo, então nunca mudam)
   Aqui só se LÊ: nada nesta parte grava ou apaga arquivos.
   ========================================================= */

const gunzipP = promisify(gunzip)

export const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const idValido = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(id)

/* tira a marca BOM do começo (o Bloco de Notas às vezes coloca, e o JSON.parse não aceita) */
export const semBOM = (t: string): string => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t)

/** nome dos arquivos de backup da pasta "versoes" */
export const NOME_BACKUP = /^caderno-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json\.gz$/

/* confere o formato do índice: { raiz: id[], paginas: { [id]: { id, pai, filhos, ... } } }.
   Devolve null se estiver tudo certo, ou o motivo (frase curta) se estiver errado. */
export function validarIndice(indice: unknown): string | null {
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

/* backups da pasta "versoes", do mais novo para o mais velho (caminhos completos) */
export async function listarBackups(pastaBackup: string): Promise<string[]> {
  const dir = join(pastaBackup, 'versoes')
  const arqs = await fs.readdir(dir).catch(() => [] as string[])
  return arqs
    .filter((f) => NOME_BACKUP.test(f))
    .sort()
    .reverse()
    .map((f) => join(dir, f))
}

/* "caderno-2026-11-29_10-20-30.json.gz" -> data em milissegundos */
export function dataDoBackup(arquivo: string): number | undefined {
  const m = /caderno-(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(basename(arquivo))
  if (!m) return undefined
  const [, a, me, d, h, mi, s] = m.map(Number)
  return new Date(a, me - 1, d, h, mi, s).getTime()
}

export interface PacoteBackup {
  indice: Record<string, unknown>
  /** conteúdo das páginas como está no arquivo (cada um ainda precisa ser conferido) */
  paginas: Record<string, unknown>
}

/** lê, descompacta e confere o formato e o índice de um backup. Não mexe em nada (nem no
 *  cofre nem no backup): se algo estiver errado, lança um erro com mensagem clara. */
export async function lerPacoteDoBackup(arquivo: string): Promise<PacoteBackup> {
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
  // só existe a versão 1 do formato; uma maior viria de um app mais novo, que pode ter mudado
  // o formato das páginas
  if (typeof pacote.versao === 'number' && pacote.versao > 1)
    throw new Error(
      'Este backup foi feito por uma versão mais nova do Meu Caderno. Atualize o app para usá-lo. Nada foi alterado no seu caderno.'
    )

  // índice: { raiz: string[], paginas: { [id]: { id, pai, filhos, ... } } }
  const indice = pacote.indice
  if (!ehObjeto(indice)) throw invalido('o índice das páginas está ausente.')
  const motivoIndice = validarIndice(indice)
  if (motivoIndice) throw invalido(motivoIndice)

  // conteúdo das páginas: { [id]: { blocos: [...] } }
  if (!ehObjeto(pacote.paginas)) throw invalido('o conteúdo das páginas está ausente.')
  return { indice, paginas: pacote.paginas }
}
