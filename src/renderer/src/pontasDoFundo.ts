import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { Transaction } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'

/* =========================================================
   FUNDO DO TEXTO NUM RETÂNGULO SÓ (1.2, rodada 1b)
   Um trecho pintado ("3FN: sem dependência", com "3FN:" em negrito) vira vários <span> com o
   fundo: um por pedaço (negrito, itálico, link, cor do texto...). Com cantos arredondados em
   cada um, aparecia um degrau entre os pedaços. Agora os pedaços não têm cantos, e só a
   PRIMEIRA e a ÚLTIMA ponta do trecho inteiro são arredondadas (estilo.css).
   Quem diz onde o trecho começa e termina são decorações do ProseMirror (classes fundo-ini e
   fundo-fim no pedaço da ponta, dentro do <span> do fundo): só na tela, nunca no arquivo, no
   Ctrl+Z ou na gravação. Trecho = letras seguidas com o MESMO fundo no mesmo bloco de texto.
   Rodada 2 (desempenho): a cada mudança só os blocos de texto tocados são refeitos.
   1.3, rodada 1: as pontas também ganham folga (folga-ini/folga-fim, ver folgaAntes abaixo).
   ========================================================= */

const fundoDe = (no: NoPM): string | null => {
  for (const m of no.marks)
    if (m.type.name === 'backgroundColor' && m.attrs.stringValue !== 'default')
      return String(m.attrs.stringValue)
  return null
}

/* FOLGA NAS PONTAS (1.3, rodada 1): o fundo começa uns 2–3 px antes da primeira letra e termina
   depois da última (estilo.css: padding com margem negativa igual, o texto não anda). Só quando a
   vizinha deixa: no começo, só depois de um espaço ou no começo do bloco (o fundo é pintado POR
   CIMA da letra de antes, e cobriria um pedaço dela ou de um "("); no fim, só se a vizinha não é
   letra nem número (a letra de depois fica por cima do fundo, mas um trecho no meio da palavra
   pareceria pegar um pedaço da vizinha). `null` = começo/fim do bloco ou um nó que não é texto */
export const folgaAntes = (vizinha: string | null): boolean =>
  vizinha === null || /\s/.test(vizinha)
export const folgaDepois = (vizinha: string | null): boolean =>
  vizinha === null || !/[\p{L}\p{N}]/u.test(vizinha)

/** classes da ponta: `fundo-ini`/`fundo-fim` (cantos) e `folga-ini`/`folga-fim` (folga) */
const classes = (ini: boolean, fim: boolean, antes: string | null, depois: string | null): string =>
  [
    ini && 'fundo-ini',
    ini && folgaAntes(antes) && 'folga-ini',
    fim && 'fundo-fim',
    fim && folgaDepois(depois) && 'folga-fim'
  ]
    .filter(Boolean)
    .join(' ')

/** as pontas dos trechos pintados de UM bloco de texto (`pos` = início do bloco).
 *  A decoração cobre o pedaço de texto inteiro da ponta (antes era só a primeira e a última
 *  letra, que viravam um <span> próprio e partiam o texto em três): mesmo efeito no CSS
 *  (`:has(.fundo-ini)`), menos elementos na página. Trecho de um pedaço só: as duas classes */
function pontasDoBloco(no: NoPM, pos: number, decos: Decoration[]): void {
  let cor: string | null = null
  let ini = 0 // começo do trecho (= começo do 1º pedaço)
  let fimPrimeiro = 0 // fim do 1º pedaço
  let iniUltimo = 0 // começo do último pedaço
  let fim = 0
  let antes: string | null = null // a letra logo antes do trecho
  let ultima: string | null = null // a última letra do nó anterior (null: começo ou não é texto)
  const fechar = (depois: string | null): void => {
    if (cor === null) return
    if (fim === fimPrimeiro)
      decos.push(Decoration.inline(ini, fim, { class: classes(true, true, antes, depois) }))
    else {
      decos.push(Decoration.inline(ini, fimPrimeiro, { class: classes(true, false, antes, null) }))
      decos.push(Decoration.inline(iniUltimo, fim, { class: classes(false, true, null, depois) }))
    }
  }
  no.forEach((filho, desloc) => {
    const c = filho.isText ? fundoDe(filho) : null
    const de = pos + 1 + desloc
    const texto = filho.isText ? (filho.text ?? '') : ''
    if (c !== null && c === cor) {
      iniUltimo = de
      fim = de + filho.nodeSize
    } else {
      fechar(texto ? texto[0] : null)
      cor = c
      antes = ultima
      ini = iniUltimo = de
      fim = fimPrimeiro = de + filho.nodeSize
    }
    ultima = texto ? texto[texto.length - 1] : null
  })
  fechar(null)
}

/** a letra logo antes / logo depois de `pos`, no mesmo bloco de texto (null: começo/fim do bloco
 *  ou um nó que não é texto). Para a prévia da cor (previaCor.ts) */
export function vizinhas(doc: NoPM, de: number, ate: number): [string | null, string | null] {
  const a = doc.resolve(de).nodeBefore
  const d = doc.resolve(ate).nodeAfter
  return [
    a?.isText && a.text ? a.text[a.text.length - 1] : null,
    d?.isText && d.text ? d.text[0] : null
  ]
}

/** HTML exportado (HTML e PDF): as mesmas pontas do app. Em cada bloco de texto, letras seguidas
 *  com o mesmo fundo formam um trecho; o <span> da primeira e o da última letra ganham os cantos e
 *  a folga (com a mesma regra das vizinhas), em estilo próprio do elemento */
export function pontasNoHtml(raiz: ParentNode): void {
  const BLOCO = 'p, h1, h2, h3, h4, h5, h6, li, td, th, figcaption, pre, blockquote, div, article'
  const FUNDO = '[data-style-type="backgroundColor"]'
  const blocos = new Set<Element>()
  for (const s of raiz.querySelectorAll(FUNDO)) {
    const b = s.closest(BLOCO)
    if (b) blocos.add(b)
  }
  for (const bloco of blocos) {
    const textos: Text[] = []
    const andar = bloco.ownerDocument.createTreeWalker(bloco, NodeFilter.SHOW_TEXT)
    for (let n = andar.nextNode(); n; n = andar.nextNode())
      if (n.parentElement?.closest(BLOCO) === bloco && (n as Text).data) textos.push(n as Text)
    const fundo = (t: Text): Element | null => {
      const s = t.parentElement?.closest(FUNDO)
      return s && bloco.contains(s) ? s : null
    }
    let i = 0
    while (i < textos.length) {
      const s0 = fundo(textos[i])
      const cor = s0?.getAttribute('data-value')
      if (!s0 || !cor || cor === 'default') {
        i++
        continue
      }
      let j = i
      while (j + 1 < textos.length && fundo(textos[j + 1])?.getAttribute('data-value') === cor) j++
      const s1 = fundo(textos[j]) as HTMLElement
      const antes = i > 0 ? textos[i - 1].data.slice(-1) : null
      const depois = j + 1 < textos.length ? textos[j + 1].data[0] : null
      const ini = s0 as HTMLElement
      ini.style.borderTopLeftRadius = ini.style.borderBottomLeftRadius = '3px'
      s1.style.borderTopRightRadius = s1.style.borderBottomRightRadius = '3px'
      if (folgaAntes(antes)) ini.classList.add('folga-ini')
      if (folgaDepois(depois)) s1.classList.add('folga-fim')
      i = j + 1
    }
  }
}

/** pontas de todos os trechos pintados do documento (ao abrir a página) */
function pontas(doc: NoPM): DecorationSet {
  const decos: Decoration[] = []
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return true
    pontasDoBloco(no, pos, decos)
    return false
  })
  return DecorationSet.create(doc, decos)
}

/** depois de uma mudança: as decorações antigas andam junto com o texto (map) e só os blocos de
 *  texto que a transação tocou são refeitos. Antes o documento inteiro era refeito a cada tecla:
 *  numa página de 2000 blocos pintados, ~45 ms por tecla (1.2, rodada 2) */
function atualizar(tr: Transaction, velho: DecorationSet): DecorationSet {
  const doc = tr.doc
  let set = velho.map(tr.mapping, doc)
  // as faixas mudadas, já no documento final. O mapa do passo só mostra o que trocou de lugar:
  // pôr ou tirar uma marca (negrito, fundo...) não mexe nas posições e tem mapa vazio, então a
  // faixa do passo (from/to, ou pos num atributo de bloco) também entra
  const faixas: [number, number][] = []
  tr.steps.forEach((passo, i) => {
    const depois = tr.mapping.slice(i + 1)
    passo
      .getMap()
      .forEach((_a, _b, de, ate) => faixas.push([depois.map(de, -1), depois.map(ate, 1)]))
    const desde = tr.mapping.slice(i) // from/to/pos estão no documento de antes do passo
    const p = passo as unknown as { from?: unknown; to?: unknown; pos?: unknown }
    if (typeof p.from === 'number' && typeof p.to === 'number')
      faixas.push([desde.map(p.from, -1), desde.map(p.to, 1)])
    if (typeof p.pos === 'number') faixas.push([desde.map(p.pos, -1), desde.map(p.pos + 1, 1)])
  })
  const feitos = new Set<number>()
  const max = doc.content.size
  for (const [de, ate] of faixas) {
    // um a mais de cada lado: blocos que se juntaram ou se separaram na beirada da faixa
    doc.nodesBetween(Math.max(0, de - 1), Math.min(max, ate + 1), (no, pos) => {
      if (!no.isTextblock) return true
      if (feitos.has(pos)) return false
      feitos.add(pos)
      const fimBloco = pos + no.nodeSize
      set = set.remove(set.find(pos, fimBloco))
      const novas: Decoration[] = []
      pontasDoBloco(no, pos, novas)
      if (novas.length) set = set.add(doc, novas)
      return false
    })
  }
  return set
}

const chave = new PluginKey<DecorationSet>('pontasDoFundo')

export const pontasDoFundo = createExtension(() => ({
  key: 'pontasDoFundo',
  prosemirrorPlugins: [
    new Plugin<DecorationSet>({
      key: chave,
      state: {
        init: (_, estado) => pontas(estado.doc),
        // só quando o texto muda (mover o cursor não custa nada), e só nos blocos mudados
        apply: (tr, velho) => (tr.docChanged ? atualizar(tr, velho) : velho)
      },
      props: { decorations: (estado) => chave.getState(estado) }
    })
  ]
}))
