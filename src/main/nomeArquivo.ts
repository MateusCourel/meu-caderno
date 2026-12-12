/* =========================================================
   NOMES DE ARQUIVO SUGERIDOS (janelas de "Salvar como…")
   Uma regra só para o exportar e para o "Salvar como…" dos anexos:
   - tira os caracteres que o Windows recusa (< > : " / \ | ? *) e os de controle
   - tira ponto e espaço do fim (o Windows os apaga sozinho e o nome mudaria)
   - nomes reservados do Windows (CON, PRN, AUX, NUL, COM0-9, LPT0-9, com ou sem extensão)
     ganham "_" na frente
   ========================================================= */

export const RESERVADOS_WINDOWS = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i

/** o Windows tira ponto e espaço do fim do nome */
export const semFimInvalido = (s: string): string => s.replace(/[.\s]+$/, '')

/** primeira parte: troca os caracteres proibidos por "_", junta espaços e tira o fim inválido */
export function limparNome(nome: unknown): string {
  return semFimInvalido(
    (typeof nome === 'string' ? nome : '')
      .replace(/[<>:"/\\|?*]|\p{Cc}/gu, '_') // proibidos no Windows (e caracteres de controle)
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** segunda parte: corta no limite, usa o nome padrão se sobrou nada e trata os reservados */
export function finalizarNome(base: string, padrao: string, limite: number): string {
  let n = semFimInvalido(semFimInvalido(base).slice(0, limite).trim())
  if (!n) n = padrao
  if (RESERVADOS_WINDOWS.test(n)) n = '_' + n // CON, NUL, COM1... não podem ser nome de arquivo
  return n
}

/** nome sugerido para exportar uma página (sem a extensão); título vazio vira "Sem título" */
export const nomeParaExportar = (titulo: unknown): string =>
  finalizarNome(limparNome(titulo), 'Sem título', 120)
