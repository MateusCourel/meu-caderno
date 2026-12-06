import { createExtension, defaultBlockSpecs } from '@blocknote/core'
import type { BlockNoteEditor } from '@blocknote/core'
import { Plugin, TextSelection } from 'prosemirror-state'
import type { Node as ProseNode } from 'prosemirror-model'
import { textoDoBloco } from './converterEmCodigo'

/* =========================================================
   DIVISOR (linha horizontal): é o bloco "divider" do próprio BlockNote.
   No menu "/" ele aparece como "Divisor" (menuBarra.ts).

   Digitar "---" vira divisor (regra do BlockNote, ^---$). Ela já não vale dentro do bloco
   de código (só roda em blocos com texto formatado) nem no meio de um texto ("abc ---"
   não casa). Mas também valia com o cursor no COMEÇO de uma linha com texto: "---" antes
   de "abc" trocava a linha inteira por um divisor e o "abc" sumia. Aqui ela só vale quando
   a linha tem apenas os traços (linha vazia + "---"), como no Notion.

   Depois de criar o divisor (pelo "---" ou pelo menu "/"), o cursor vai para uma linha vazia
   logo abaixo dele, como no Notion. Sem isso o divisor ficava "selecionado" e o que se
   digitava em seguida se perdia.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
interface Regra {
  find: RegExp
  replace: (args: { editor: Editor; [k: string]: unknown }) => unknown
}

export const blocoDivisor = defaultBlockSpecs.divider

/** menu "/": leva o cursor para a linha vazia abaixo do divisor (a de baixo, se já for um
 *  parágrafo vazio; senão uma nova). Chamado dentro da mesma transação da inserção. */
export function irParaLinhaAbaixo(editor: Editor, idDivisor: string): void {
  const div = editor.getBlock(idDivisor)
  if (!div || div.type !== 'divider') return
  const prox = editor.getNextBlock(div)
  if (prox?.type === 'paragraph' && textoDoBloco(prox) === '' && !prox.children.length) {
    editor.setTextCursorPosition(prox, 'start')
    return
  }
  const [nova] = editor.insertBlocks([{ type: 'paragraph' }], div, 'after')
  editor.setTextCursorPosition(nova, 'start')
}

/* divisor recém-criado pelo "---" (o plugin abaixo leva o cursor para baixo dele) */
let criadoAgora: string | null = null

for (const ext of blocoDivisor.extensions ?? []) {
  // as extensões dos blocos são fábricas que devolvem sempre o mesmo objeto
  const obj: unknown = typeof ext === 'function' ? (ext as () => unknown)() : ext
  for (const regra of (obj as { inputRules?: Regra[] } | null)?.inputRules ?? []) {
    if (!String(regra.find).includes('---') || (regra as { ajustada?: boolean }).ajustada) continue
    const original = regra.replace
    regra.replace = (args) => {
      // a regra roda ANTES de o terceiro "-" entrar: a linha tem de ser exatamente "--"
      const bloco = args.editor.getTextCursorPosition().block
      if (textoDoBloco(bloco) !== '--') return undefined
      criadoAgora = bloco.id
      return original(args)
    }
    ;(regra as { ajustada?: boolean }).ajustada = true
  }
}

/* o último divisor do "---" e a linha de baixo dele (para o Ctrl+Shift+Z / Ctrl+Y) */
let ultimo: { divisor: string; linha: string } | null = null

/** posição e nó do bloco (blockContainer) com esse id */
function acharBloco(doc: ProseNode, id: string): { pos: number; no: ProseNode } | null {
  let achado: { pos: number; no: ProseNode } | null = null
  doc.descendants((no, pos) => {
    if (achado) return false
    if (no.type.name === 'blockContainer' && no.attrs.id === id) {
      achado = { pos, no }
      return false
    }
    return true
  })
  return achado
}

/** parágrafo vazio, sem filhos */
const linhaVazia = (no: ProseNode | null | undefined): boolean =>
  no?.type.name === 'blockContainer' &&
  no.childCount === 1 &&
  no.firstChild?.type.name === 'paragraph' &&
  no.firstChild.content.size === 0

/** "---": na MESMA transação em que o BlockNote troca a linha pelo divisor (appendTransaction),
 *  põe o cursor na linha vazia abaixo (criando-a se precisar). Assim um Ctrl+Z desfaz o divisor
 *  e a linha nova juntos, e volta ao texto "---". */
export const linhaDepoisDoDivisor = createExtension(() => ({
  key: 'linhaDepoisDoDivisor',
  prosemirrorPlugins: [
    new Plugin({
      appendTransaction(trs, velho, estado) {
        if (!trs.some((t) => t.docChanged)) return null

        // refazer (Ctrl+Shift+Z / Ctrl+Y) o divisor: o ProseMirror devolve o cursor numa
        // posição deslocada (ia parar no bloco seguinte); põe de volta na linha de baixo
        if (ultimo && trs.some((t) => t.getMeta('history$')?.redo)) {
          const div = acharBloco(estado.doc, ultimo.divisor)
          const linha = acharBloco(estado.doc, ultimo.linha)
          const antes = acharBloco(velho.doc, ultimo.divisor)
          if (
            div?.no.firstChild?.type.name === 'divider' &&
            antes?.no.firstChild?.type.name !== 'divider' &&
            linha &&
            linha.pos === div.pos + div.no.nodeSize &&
            linhaVazia(linha.no)
          )
            return estado.tr.setSelection(TextSelection.create(estado.doc, linha.pos + 2))
          return null
        }

        const id = criadoAgora
        if (!id) return null
        const achado = acharBloco(estado.doc, id)
        const bloco = achado?.no
        // a regra primeiro põe o 3º "-" no texto (transação própria: é ela que o Ctrl+Z
        // desfaz depois, voltando a "---") e só então troca a linha pelo divisor: espera a troca
        if (
          bloco?.firstChild?.type.name === 'paragraph' &&
          /^-{2,3}$/.test(bloco.firstChild.textContent)
        )
          return null
        criadoAgora = null
        if (!achado || bloco?.firstChild?.type.name !== 'divider') return null
        const depois = achado.pos + achado.no.nodeSize
        const prox = estado.doc.resolve(depois).nodeAfter
        const tr = estado.tr
        let idLinha = prox?.attrs.id as string
        if (!linhaVazia(prox)) {
          const { blockContainer, paragraph } = estado.schema.nodes
          idLinha = crypto.randomUUID()
          tr.insert(depois, blockContainer.create({ id: idLinha }, paragraph.create()))
        }
        ultimo = { divisor: id, linha: idLinha }
        // dentro do parágrafo: depois + 1 (blockContainer) + 1 (paragraph)
        return tr.setSelection(TextSelection.create(tr.doc, depois + 2)).scrollIntoView()
      }
    })
  ]
}))
