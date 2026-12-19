import { COLORS_DEFAULT, createStyleSpec } from '@blocknote/core'

/* =========================================================
   CORES DE FUNDO: claras (as de sempre) e FORTES (1.2)
   - O BlockNote guarda a cor como um nome ("red"), no estilo backgroundColor do texto e na prop
     backgroundColor dos blocos. O fundo forte é só mais um nome: "red-forte". Nada muda no
     formato do arquivo, e as páginas antigas (nomes sem "-forte") continuam iguais.
   - Na tela quem pinta é o estilo.css (variáveis --forte-*, uma versão por tema). Aqui ficam os
     tons usados FORA do editor (HTML, PDF, Word, colar em outro programa): os do tema claro.
   - Texto sobre fundo forte: sempre branco (ou quase preto no laranja e no amarelo), pelo menos
     4,5:1, mesmo com uma cor de texto escolhida. A cor escolhida continua guardada e volta a
     aparecer se o fundo forte sair.
   - Numa versão anterior à 1.2, "red-forte" é um nome desconhecido: o texto aparece sem fundo e
     o valor continua no arquivo.
   ========================================================= */

/** as 9 cores do BlockNote (sem a "default") */
export const CORES_BASE = [
  'gray',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink'
] as const

const SUFIXO = '-forte'
export const CORES_FORTES = CORES_BASE.map((c) => c + SUFIXO)

/** cor do texto normal nos arquivos exportados (a do <body> em exportar.ts) */
export const TEXTO_EXTERNO = '#2b2b2b'

const BRANCO = '#ffffff'
const ESCURO = '#1f1a14'
/** fundo e texto de cada cor forte fora do editor: os mesmos do tema claro do estilo.css */
const FORTES = new Map<string, { fundo: string; texto: string }>([
  ['gray-forte', { fundo: '#696864', texto: BRANCO }],
  ['brown-forte', { fundo: '#8a5a3b', texto: BRANCO }],
  ['red-forte', { fundo: '#cb3434', texto: BRANCO }],
  ['orange-forte', { fundo: '#f28c38', texto: ESCURO }],
  ['yellow-forte', { fundo: '#f8cf40', texto: ESCURO }],
  ['green-forte', { fundo: '#2b7d4d', texto: BRANCO }],
  ['blue-forte', { fundo: '#1f6fc0', texto: BRANCO }],
  ['purple-forte', { fundo: '#7a48b8', texto: BRANCO }],
  ['pink-forte', { fundo: '#c4307c', texto: BRANCO }]
])

/** tons de um fundo forte ("red-forte"); undefined = cor clara, padrão ou desconhecida */
export const fundoForte = (cor: unknown): { fundo: string; texto: string } | undefined =>
  typeof cor === 'string' ? FORTES.get(cor) : undefined

/** fundo CLARO fora do editor ("red" → o mesmo tom do HTML exportado); undefined = forte, padrão
 *  ou desconhecida */
export const fundoClaro = (cor: unknown): string | undefined =>
  typeof cor === 'string' && (CORES_BASE as readonly string[]).includes(cor)
    ? COLORS_DEFAULT[cor]?.background
    : undefined

// fundo do BLOCO fora do editor: o BlockNote procura o nome da cor nesta tabela ao gerar o HTML
// externo (exportar e copiar para outro programa). Sem isto, "red-forte" sairia sem fundo
for (const [nome, { fundo, texto }] of FORTES)
  COLORS_DEFAULT[nome] = { text: texto, background: fundo }

/* estilo backgroundColor do texto: igual ao do BlockNote */
const spanComFundo = (cor: string | undefined): { dom: HTMLElement; contentDOM: HTMLElement } => {
  const dom = document.createElement('span')
  if (cor && cor !== 'default') dom.style.backgroundColor = COLORS_DEFAULT[cor]?.background ?? cor
  return { dom, contentDOM: dom }
}
const base = createStyleSpec(
  { type: 'backgroundColor', propSchema: 'string' },
  {
    render: () => spanComFundo(undefined),
    toExternalHTML: spanComFundo,
    // texto colado de outro programa
    parse: (el) =>
      el.tagName === 'SPAN' && el.style.backgroundColor ? el.style.backgroundColor : undefined
  }
)
/** ...e, só no que vai para FORA do app (exportar, colar em outro programa), o fundo forte leva
 *  junto a letra que dá para ler em cima dele. No HTML que o app usa para colar nele mesmo ela não
 *  pode ir: o BlockNote a leria como a cor do texto e apagaria a escolhida */
export const estiloFundo: typeof base = {
  ...base,
  implementation: {
    ...base.implementation,
    toExternalHTML: (cor, editor) => {
      const r = (base.implementation.toExternalHTML ?? base.implementation.render)(cor, editor)
      const forte = fundoForte(cor)
      if (forte && r.dom instanceof HTMLElement) r.dom.style.color = forte.texto
      return r
    }
  }
}

/** HTML exportado (HTML e PDF): acerta o texto que está em cima de um fundo forte. O BlockNote
 *  põe só o fundo do bloco e mantém a cor escolhida em cada trecho */
export function acertarTextoNosFortes(raiz: ParentNode): void {
  const corDe = (el: Element): string | null =>
    el.getAttribute('data-style-type') === 'backgroundColor'
      ? el.getAttribute('data-value')
      : el.getAttribute('data-background-color')
  const COM_FUNDO =
    '[data-style-type="backgroundColor"], [data-background-color]:not([data-background-color="default"])'
  const fundoDe = (el: Element): Element | null | undefined => el.closest(COM_FUNDO)
  for (const el of raiz.querySelectorAll<HTMLElement>(COM_FUNDO)) {
    const forte = fundoForte(corDe(el))
    if (forte) {
      el.style.backgroundColor = forte.fundo // célula de tabela: o BlockNote não põe
      el.style.color = forte.texto
      el.setAttribute('data-forte', '')
    } else if (el.parentElement?.closest('[data-forte]') && !el.style.color)
      // fundo claro dentro de um forte: volta à cor normal do texto
      el.style.color = TEXTO_EXTERNO
  }
  for (const el of raiz.querySelectorAll<HTMLElement>('[data-style-type="textColor"]'))
    if (fundoDe(el)?.hasAttribute('data-forte')) el.style.removeProperty('color')
}
