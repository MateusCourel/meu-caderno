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
   1.3, rodada 2: folga também onde a LINHA QUEBRA, com corte reto (ver partesDoTrecho).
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

/* FOLGA NA QUEBRA DE LINHA (1.3, rodada 2). O <span> do fundo usa box-decoration-break: slice
   (estilo.css): cantos e folga só na primeira e na última ponta do trecho, e na quebra a faixa é
   cortada reto exatamente na letra. Com clone, cada pedaço de linha ganharia a folga, mas também
   os cantos arredondados (e o <span> da ponta, se quebrasse, ficaria redondo no meio do trecho).
   Por isso o fundo tem duas camadas da mesma cor (opaca: a sobreposição não aparece):
   - por fora, o <span> do fundo (slice): pontas reais arredondadas, com a folga delas
   - por dentro, decorações sem fundo próprio (clone, sem cantos) que só desenham sombras da cor
     do fundo, para fora da caixa: a folga da quebra (estilo.css). Sombra e não padding: padding
     ou margem dos lados no meio da palavra cortam o kerning (a letra anda)
   O Chromium pinta o fundo e a sombra de cada <span> DEPOIS das letras dos <span> anteriores da
   linha: uma sombra para a ESQUERDA cobriria o fim da letra de antes (o "O" virava "C"). Para a
   direita não há perigo (o que vem depois é pintado por cima). Então:
   - faixa-meio (do fim da 1ª letra ao começo da última): sombra para a direita, em todo pedaço
     de linha: a faixa passa a folga da última letra da linha que quebra
   - faixa-esq (junto com faixa-meio): sombra também para a esquerda, só a partir de um espaço.
     A linha só continua depois de um espaço, e a sombra, no meio da linha, cobre só um pedaço
     do espaço (que não tem tinta). Num pedaço que começa no meio da palavra (negrito, link...),
     ela só começa depois do primeiro espaço
   - faixa-ponta-ini / faixa-ponta-fim: a 1ª e a última letra, com a sombra só para DENTRO do
     trecho (a do fim só depois de um espaço), para quando a linha quebra bem ao lado delas
   O meio deixa de fora a primeira e a última letra: as sombras dele não chegam no canto
   arredondado (o canto tem 3 px e a folga, 2,4 px: a letra da ponta precisa de uns 5,4 px de
   largura; uma letra estreita (i, l, j, pontuação) deixa de fora mais uma, menos quando essa
   outra é um espaço ou um hífen, onde a linha pode quebrar). Quebra depois de hífen ou traço:
   sem a folga do começo da linha seguinte (a sombra cobriria o traço) */
const ESTREITA = /^[\s\p{P}\p{S}iljIíìîïıĺļľłfrt1|]$/u
const QUEBRA = /^[\s\-\u2010\u2013\u2014/]$/u // a linha pode quebrar aqui
const grafemas = new Intl.Segmenter('pt', { granularity: 'grapheme' })
/** quantas unidades (UTF-16) deixar de fora numa ponta do trecho: 1 letra (2 se for estreita),
 *  sem partir um emoji ou uma letra com acento combinado */
function pontaDeFora(texto: string, doFim: boolean): number {
  const pedaco = doFim ? texto.slice(-24) : texto.slice(0, 24)
  const l = [...grafemas.segment(pedaco)].map((g) => g.segment)
  if (doFim) l.reverse()
  if (!l.length) return 0
  const n = ESTREITA.test(l[0]) && l.length > 1 && !QUEBRA.test(l[1]) ? 2 : 1
  return l.slice(0, n).reduce((t, g) => t + g.length, 0)
}
const ESPACO = /\s/
/** as decorações de sombra de um trecho, em posições relativas ao começo dele: [de, ate, classes].
 *  `texto` = as letras do trecho; `cortes` = onde começa cada pedaço (nó de texto) depois do 1º.
 *  Vazio se o trecho é curto demais para ter meio */
export function partesDoTrecho(texto: string, cortes: number[] = []): [number, number, string][] {
  const m0 = pontaDeFora(texto, false)
  const m1 = texto.length - pontaDeFora(texto, true)
  if (m0 >= m1) return []
  const depoisDeEspaco = (i: number): boolean => i > 0 && ESPACO.test(texto[i - 1])
  const corte = new Set(cortes)
  const partes: [number, number, string][] = [[0, m0, 'faixa-ponta-ini']]
  let de = m0
  let esq = depoisDeEspaco(m0)
  for (let i = m0 + 1; i < m1; i++) {
    const agora = depoisDeEspaco(i) ? true : corte.has(i) ? false : esq
    if (agora === esq) continue
    partes.push([de, i, esq ? 'faixa-meio faixa-esq' : 'faixa-meio'])
    de = i
    esq = agora
  }
  partes.push([de, m1, esq ? 'faixa-meio faixa-esq' : 'faixa-meio'])
  if (depoisDeEspaco(m1)) partes.push([m1, texto.length, 'faixa-ponta-fim'])
  return partes
}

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
  let letras = '' // o texto do trecho (para as sombras)
  let cortes: number[] = [] // onde começa cada pedaço do trecho depois do 1º (em letras)
  const fechar = (depois: string | null): void => {
    if (cor === null) return
    for (const [a, b, classe] of partesDoTrecho(letras, cortes))
      decos.push(Decoration.inline(ini + a, ini + b, { class: classe }))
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
      cortes.push(letras.length)
      letras += texto
    } else {
      fechar(texto ? texto[0] : null)
      cor = c
      antes = ultima
      ini = iniUltimo = de
      fim = fimPrimeiro = de + filho.nodeSize
      letras = texto
      cortes = []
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
      meioNoHtml(textos.slice(i, j + 1), ini.style.backgroundColor)
      i = j + 1
    }
  }
}

/** HTML exportado: as mesmas decorações de sombra do app (partesDoTrecho), cada uma num
 *  <span> próprio, um por nó de texto. A cor das sombras (--faixa) é a do <span> do fundo, que no
 *  HTML exportado vem no style dele */
function meioNoHtml(textos: Text[], cor: string): void {
  const todo = textos.map((t) => t.data).join('')
  const cortes: number[] = []
  let soma = 0
  for (const t of textos.slice(0, -1)) cortes.push((soma += t.data.length))
  const partes = partesDoTrecho(todo, cortes)
  let pos = 0
  for (const t0 of textos) {
    const comeco = pos
    pos += t0.data.length
    let resto: Text | null = t0 // o que falta embrulhar deste nó (começa em `comeco + andou`)
    let andou = 0
    for (const [a, b, classe] of partes) {
      const de = Math.max(a, comeco)
      const ate = Math.min(b, pos)
      if (!resto || de >= ate) continue
      let alvo: Text = resto
      if (de - comeco > andou) alvo = alvo.splitText(de - comeco - andou)
      resto = ate - de < alvo.data.length ? alvo.splitText(ate - de) : null
      andou = ate - comeco
      const envolto = alvo.ownerDocument.createElement('span')
      envolto.className = classe
      if (cor) envolto.style.setProperty('--faixa', cor)
      alvo.replaceWith(envolto)
      envolto.appendChild(alvo)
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
