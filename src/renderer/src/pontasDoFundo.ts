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
   ========================================================= */

const fundoDe = (no: NoPM): string | null => {
  for (const m of no.marks)
    if (m.type.name === 'backgroundColor' && m.attrs.stringValue !== 'default')
      return String(m.attrs.stringValue)
  return null
}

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
  const fechar = (): void => {
    if (cor === null) return
    if (fim === fimPrimeiro)
      decos.push(Decoration.inline(ini, fim, { class: 'fundo-ini fundo-fim' }))
    else {
      decos.push(Decoration.inline(ini, fimPrimeiro, { class: 'fundo-ini' }))
      decos.push(Decoration.inline(iniUltimo, fim, { class: 'fundo-fim' }))
    }
  }
  no.forEach((filho, desloc) => {
    const c = filho.isText ? fundoDe(filho) : null
    const de = pos + 1 + desloc
    if (c !== null && c === cor) {
      iniUltimo = de
      fim = de + filho.nodeSize
    } else {
      fechar()
      cor = c
      ini = iniUltimo = de
      fim = fimPrimeiro = de + filho.nodeSize
    }
  })
  fechar()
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
