import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { Node as NoPM } from 'prosemirror-model'
import { Decoration, DecorationSet } from 'prosemirror-view'

/* =========================================================
   FUNDO DO TEXTO NUM RETÂNGULO SÓ (1.2, rodada 1b)
   Um trecho pintado ("3FN: sem dependência", com "3FN:" em negrito) vira vários <span> com o
   fundo: um por pedaço (negrito, itálico, link, cor do texto...). Com cantos arredondados em
   cada um, aparecia um degrau entre os pedaços. Agora os pedaços não têm cantos, e só a
   PRIMEIRA e a ÚLTIMA ponta do trecho inteiro são arredondadas (estilo.css).
   Quem diz onde o trecho começa e termina são decorações do ProseMirror (classes fundo-ini e
   fundo-fim numa letra só, dentro do <span> do fundo): só na tela, nunca no arquivo, no Ctrl+Z
   ou na gravação. Trecho = letras seguidas com o MESMO fundo no mesmo bloco de texto.
   ========================================================= */

const fundoDe = (no: NoPM): string | null => {
  for (const m of no.marks)
    if (m.type.name === 'backgroundColor' && m.attrs.stringValue !== 'default')
      return String(m.attrs.stringValue)
  return null
}

/** pontas de todos os trechos pintados do documento */
function pontas(doc: NoPM): DecorationSet {
  const decos: Decoration[] = []
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return true
    let cor: string | null = null
    let ini = 0
    let fim = 0
    const fechar = (): void => {
      if (cor === null) return
      decos.push(Decoration.inline(ini, ini + 1, { class: 'fundo-ini' }))
      decos.push(Decoration.inline(fim - 1, fim, { class: 'fundo-fim' }))
    }
    no.forEach((filho, desloc) => {
      const c = filho.isText ? fundoDe(filho) : null
      const de = pos + 1 + desloc
      if (c !== null && c === cor) fim = de + filho.nodeSize
      else {
        fechar()
        cor = c
        ini = de
        fim = de + filho.nodeSize
      }
    })
    fechar()
    return false
  })
  return DecorationSet.create(doc, decos)
}

const chave = new PluginKey<DecorationSet>('pontasDoFundo')

export const pontasDoFundo = createExtension(() => ({
  key: 'pontasDoFundo',
  prosemirrorPlugins: [
    new Plugin<DecorationSet>({
      key: chave,
      state: {
        init: (_, estado) => pontas(estado.doc),
        // refaz só quando o texto muda (mover o cursor não custa nada)
        apply: (tr, velho) => (tr.docChanged ? pontas(tr.doc) : velho)
      },
      props: { decorations: (estado) => chave.getState(estado) }
    })
  ]
}))
