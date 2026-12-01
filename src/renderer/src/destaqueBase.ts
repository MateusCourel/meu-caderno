import { COLORS_DEFAULT } from '@blocknote/core'

/* =========================================================
   Valores do bloco Destaque usados também fora do editor (exportar.ts, importarNotion.ts)
   ========================================================= */

export const EMOJI_PADRAO = '💡'

/** fundos do destaque fora do editor (HTML, PDF, Word, colar em outro programa): a mesma
 *  paleta suave do tema claro de estilo.css; "default" = cinza claro */
export const FUNDOS_DESTAQUE: Record<string, string> = {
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
export function corDoTextoExterna(cor: unknown): string | undefined {
  if (typeof cor !== 'string' || cor === 'default') return undefined
  return (COLORS_DEFAULT as Record<string, { text: string }>)[cor]?.text
}
