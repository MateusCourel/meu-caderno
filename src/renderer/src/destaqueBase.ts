import { COLORS_DEFAULT } from '@blocknote/core'
import { fundoForte } from './coresFundo'

/* =========================================================
   Valores do bloco Destaque usados também fora do editor (exportar.ts, importarNotion.ts)
   ========================================================= */

export const EMOJI_PADRAO = '💡'

/** fundos do destaque fora do editor (HTML, PDF, Word, colar em outro programa): a mesma
 *  paleta suave do tema claro de estilo.css; "default" = cinza claro */
const FUNDOS_DESTAQUE: Record<string, string> = {
  default: '#f1f1ef',
  gray: '#f1f1ef',
  brown: '#f4eeee',
  orange: '#fbecdd',
  yellow: '#fbf3db',
  green: '#edf3ec',
  blue: '#e7f3f8',
  purple: '#f6f3f9',
  pink: '#faf1f5',
  red: '#fdebec'
}

/** cor do texto fora do editor (a do BlockNote no tema claro); undefined = cor normal */
function corDoTextoExterna(cor: unknown): string | undefined {
  if (typeof cor !== 'string' || cor === 'default') return undefined
  return (COLORS_DEFAULT as Record<string, { text: string }>)[cor]?.text
}

/** fundo e cor do texto de um destaque fora do editor. Fundo forte: o texto é sempre o que dá
 *  para ler em cima dele, mesmo com uma cor escolhida (como no app) */
export function coresDoDestaque(
  fundo: unknown,
  texto: unknown
): { fundo: string; texto: string | undefined; forte: boolean } {
  const forte = fundoForte(fundo)
  if (forte) return { ...forte, forte: true }
  return {
    fundo: FUNDOS_DESTAQUE[String(fundo ?? 'default')] ?? FUNDOS_DESTAQUE.default,
    texto: corDoTextoExterna(texto),
    forte: false
  }
}
