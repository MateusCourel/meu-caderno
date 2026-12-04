import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'

/* =========================================================
   COLAR SEM "OBJ" (U+FFFC)
   O Chrome (e outros programas) põe um U+FFFC ("object replacement", aparece como "OBJ") no
   texto simples que copia, no lugar de cada imagem; o colar do Word no BlockNote também usa
   esse caractere para segurar parágrafos vazios. Ele não é texto: o que foi colado ou solto
   entra na página sem ele (no mesmo passo do Desfazer do colar).
   ========================================================= */

const OBJETO = '￼'

function pluginLimparColagem(): Plugin {
  return new Plugin({
    key: new PluginKey('limparColagem'),
    appendTransaction: (trs, _velho, novo) => {
      const colagens = trs.filter(
        (tr) => tr.docChanged && ['paste', 'drop'].includes(tr.getMeta('uiEvent') as string)
      )
      if (!colagens.length) return null
      // trechos inseridos pelas colagens, já nas posições do documento novo
      const trechos: [number, number][] = []
      trs.forEach((tr, i) => {
        if (!colagens.includes(tr)) return
        tr.mapping.maps.forEach((mapa, j) =>
          mapa.forEach((_a, _b, de, ate) => {
            // leva o trecho até o documento final (passos e transações seguintes)
            let a = de
            let b = ate
            for (let k = j + 1; k < tr.mapping.maps.length; k++) {
              a = tr.mapping.maps[k].map(a, -1)
              b = tr.mapping.maps[k].map(b, 1)
            }
            for (const seguinte of trs.slice(i + 1)) {
              a = seguinte.mapping.map(a, -1)
              b = seguinte.mapping.map(b, 1)
            }
            trechos.push([a, b])
          })
        )
      })
      const apagar: number[] = []
      for (const [de, ate] of trechos)
        novo.doc.nodesBetween(Math.max(0, de), Math.min(novo.doc.content.size, ate), (no, pos) => {
          if (!no.isText || !no.text?.includes(OBJETO)) return
          for (let i = no.text.indexOf(OBJETO); i >= 0; i = no.text.indexOf(OBJETO, i + 1))
            apagar.push(pos + i)
        })
      if (!apagar.length) return null
      const tr = novo.tr
      // de trás para frente: apagar um não muda a posição dos anteriores
      for (const p of [...new Set(apagar)].sort((a, b) => b - a)) tr.delete(p, p + 1)
      return tr
    }
  })
}

/** extensão do editor: o que é colado ou solto entra sem U+FFFC */
export const limparColagem = createExtension(() => ({
  key: 'limparColagem',
  prosemirrorPlugins: [pluginLimparColagem()]
}))
