/* =========================================================
   LIMITES DE SEGURANÇA (num só lugar)
   Valem para arquivos vindos de fora: .zip do Notion, backups e imagens baixadas da internet.
   ========================================================= */

const MB = 1024 * 1024
const GB = 1024 * MB

/* ---------- .zip (importação do Notion) ---------- */
export const LIMITES_ZIP = {
  /** soma de tudo o que é descompactado, contando os zips de dentro do zip */
  totalDescompactado: 2 * GB,
  /** cada arquivo dentro do zip, depois de descompactado */
  porArquivo: 500 * MB,
  /** quantidade de itens (arquivos e pastas), somando os zips de dentro do zip */
  entradas: 50_000,
  /** razão máxima tamanho descompactado / compactado de um arquivo ("bomba de zip")… */
  razaoCompressao: 100,
  /** …que só é cobrada de arquivos que passam deste tamanho descompactado */
  razaoAPartirDe: 1 * MB,
  /** 1 = só o zip escolhido; 2 = zip dentro do zip (o Notion exporta assim). Mais fundo é ignorado */
  profundidade: 2
} as const

/* ---------- backup (.json.gz) ---------- */
/** um backup malicioso não pode "explodir" na memória ao ser descompactado */
export const LIMITE_BACKUP_DESCOMPACTADO = 512 * MB

/* ---------- download de imagens da internet ---------- */
export const LIMITES_DOWNLOAD = {
  /** tempo para conectar e o servidor começar a responder (cada redirecionamento recomeça) */
  esperaResposta: 15_000,
  /** tempo total de uma imagem, do começo ao último byte */
  esperaTotal: 60_000,
  /** tamanho máximo de uma imagem (contando os bytes que chegam, não só o Content-Length) */
  tamanho: 25 * MB,
  /** redirecionamentos seguidos que aceitamos */
  redirecionamentos: 5,
  /** downloads ao mesmo tempo (no app todo) */
  simultaneos: 4
} as const

/** "2 GB", "500 MB": para as mensagens */
export function tamanhoTexto(bytes: number): string {
  return bytes >= GB ? `${+(bytes / GB).toFixed(1)} GB` : `${Math.round(bytes / MB)} MB`
}
