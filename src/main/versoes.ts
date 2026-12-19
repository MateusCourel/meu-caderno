/* =========================================================
   VERSÕES (1.2, rodada 1b): regras puras das "Novidades da versão", sem Electron (os testes as
   importam direto). Quem sabe a versão do app é main/novidades.ts.
   ========================================================= */

const ehVersao = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v)

/** compara "1.2.0" com "1.1.1": > 0 se a é mais nova. Inválida conta como 0.0.0 */
export function compararVersoes(a: unknown, b: unknown): number {
  const partes = (v: unknown): number[] => (ehVersao(v) ? v.split('.').map(Number) : [0, 0, 0])
  const x = partes(a)
  const y = partes(b)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

/** a versão vista guardada (só se for válida) */
export const versaoVistaValida = (v: unknown): string | undefined => (ehVersao(v) ? v : undefined)

/** a versão de teste, se for válida (senão, a do app) */
export const versaoOu = (teste: unknown, doApp: string): string => (ehVersao(teste) ? teste : doApp)

/**
 * O que fazer ao abrir, pela configuração lida (null = não havia configuração):
 * - primeira vez (sem configuração): não mostra; grava a versão atual como vista
 * - sem o campo: veio de antes da 1.2 (que não o gravava): conta como 1.1.1
 * - versão do app maior que a vista: mostra as novidades desde a vista
 * - campo inválido: não mostra e grava a versão atual
 */
export function decidirNovidades(
  lida: { versaoVista?: unknown } | null,
  versaoApp: string
): { desde: string | null; gravar?: string } {
  if (!lida) return { desde: null, gravar: versaoApp }
  const vista = 'versaoVista' in lida ? versaoVistaValida(lida.versaoVista) : '1.1.1'
  if (!vista) return { desde: null, gravar: versaoApp }
  return { desde: compararVersoes(versaoApp, vista) > 0 ? vista : null }
}
