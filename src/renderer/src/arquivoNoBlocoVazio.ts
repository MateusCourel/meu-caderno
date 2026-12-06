import { createExtension } from '@blocknote/core'
import type { BlockNoteEditor } from '@blocknote/core'
import { FilePanelExtension } from '@blocknote/core/extensions'
import { Plugin, PluginKey, Selection } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { blocosSelecionados } from './selecaoBlocos'
import { lerColagem, registrarAlternativa } from './imagensDaWeb'
import { nomeDoEndereco } from './transformarEmImagem'

/* =========================================================
   ARQUIVO SOLTO OU COLADO NUM BLOCO DE IMAGEM/ARQUIVO VAZIO PREENCHE ESSE BLOCO
   O BlockNote, ao receber um arquivo arrastado (do Explorer) ou colado (Ctrl+V), só reaproveita
   o bloco se ele for um texto vazio; numa imagem vazia ("Adicionar imagem") ele cria OUTRO
   bloco ao lado. A imagem vazia ficava para trás com a legenda (ex.: a que veio do
   "Transformar em → Imagem"), e a imagem nova aparecia sem legenda.
   Aqui: um arquivo só, solto em cima de um bloco de imagem/vídeo/áudio/arquivo sem url (ou
   colado com esse bloco selecionado), e de um tipo que o bloco aceita, vai para ESSE bloco,
   como o botão Upload do painel: só nome e url mudam (legenda, largura e cores ficam).
   Vários arquivos, bloco com conteúdo ou tipo que não combina: segue o normal do BlockNote.
   - Colar o "Copiar imagem" de um site (HTML que é só uma <img src="https://..."> e, em geral,
     o arquivo da imagem junto): o BlockNote colaria o HTML como uma imagem NOVA (o HTML vem
     antes do arquivo na ordem dele). Aqui o link vai para ESSA imagem vazia (a legenda fica):
     o download seguro guarda o original no cofre (imagensDaWeb.ts) e, se falhar, usa o
     arquivo que veio junto, sem aviso. Só o HTML, sem arquivo: o link, como hoje.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>

/** a ordem do BlockNote para escolher o que colar (o primeiro que existir no evento) */
const TIPOS_COLAR = [
  'vscode-editor-data',
  'blocknote/html',
  'text/markdown',
  'text/html',
  'text/plain',
  'Files'
]

/** "image/*" aceita "image/gif"; ".pdf" aceita "x.pdf" */
function aceita(arquivo: Pick<File, 'name' | 'type'>, padroes: string[]): boolean {
  return padroes.some((p) => {
    if (p.startsWith('.')) return arquivo.name.toLowerCase().endsWith(p.toLowerCase())
    const [a, b] = p.split('/')
    const [ta, tb] = (arquivo.type || '').split('/')
    if (!ta || !tb) return false
    return (a === '*' || a === ta) && (b === '*' || b === tb)
  })
}

/** id do bloco de mídia vazio que pode receber esse arquivo (ou null) */
function blocoVazioPara(
  editor: Editor,
  id: string | null | undefined,
  arquivo: Pick<File, 'name' | 'type'>
): string | null {
  const bloco = id ? editor.getBlock(id) : undefined
  if (!bloco) return null
  const padroes = (editor.schema.blockSpecs as Record<string, any>)[bloco.type]?.implementation
    ?.meta?.fileBlockAccept as string[] | undefined
  if (!padroes?.length) return null // não é bloco de arquivo
  const url = (bloco.props as { url?: unknown }).url
  if (typeof url !== 'string' || url !== '') return null // já tem arquivo
  return aceita(arquivo, padroes) ? bloco.id : null
}

/** um arquivo só no evento (e, no colar, é o arquivo que o BlockNote usaria) */
function arquivoUnico(dados: DataTransfer | null, colar: boolean): File | null {
  if (!dados || !dados.types.includes('Files')) return null
  if (colar && TIPOS_COLAR.find((t) => dados.types.includes(t)) !== 'Files') return null
  const arquivos = Array.from(dados.items ?? [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.getAsFile())
    .filter((f): f is File => !!f)
  return arquivos.length === 1 ? arquivos[0] : null
}

/** o mesmo que o botão Upload do painel faz: envia e troca só nome e url do bloco */
async function preencher(editor: Editor, id: string, arquivo: File): Promise<void> {
  editor.getExtension(FilePanelExtension)?.closeMenu()
  if (!editor.uploadFile) return
  try {
    const r = await editor.uploadFile(arquivo, id)
    if (!editor.getBlock(id)) return
    editor.updateBlock(id, typeof r === 'string' ? { props: { name: arquivo.name, url: r } } : r)
  } catch {
    // falhou: o bloco continua vazio (o "Adicionar imagem" segue disponível)
  }
}

/** distância (px) em que o BlockNote ainda trata o soltar como sendo no editor (dropMargin) */
const MARGEM_SOLTAR_BLOCKNOTE = 250

/** Soltar algo vindo de fora no editor: o BlockNote, antes de tudo, troca a seleção por um
 *  cursor de texto na âncora da seleção atual (TextSelection.create(doc, anchor), no tratador de
 *  "drop" do menu lateral). Com bloco selecionado (a seleção de bloco depois do Transformar em →
 *  Imagem ou depois de preencher a imagem, uma imagem clicada) essa âncora fica ENTRE blocos ou
 *  antes de um bloco sem texto, e o Console mostra "TextSelection endpoint not pointing into a
 *  node with inline content" e, se a âncora fica no fim do grupo de blocos, "Position N is not
 *  within a blockContainer node" a cada leitura do cursor. Aqui (antes dele): o cursor vai para
 *  o texto mais próximo, que é o que o BlockNote quer fazer, mas numa posição válida. O que é
 *  solto continua indo para onde o mouse soltou. */
function cursorValidoAntesDeSoltar(view: EditorView, e: DragEvent): void {
  // arrastar pelos ⠿ (ou de outro editor do app): o BlockNote não mexe na seleção
  if (view.dragging || e.dataTransfer?.types.includes('blocknote/html')) return
  const sel = view.state.selection
  if (sel.$anchor.parent.inlineContent) return // já é uma posição de texto
  const noEditor = e.target instanceof Node && view.dom.contains(e.target)
  const r = view.dom.getBoundingClientRect()
  const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right)
  const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)
  if (!noEditor && Math.hypot(dx, dy) > MARGEM_SOLTAR_BLOCKNOTE) return // o BlockNote não age
  const $ancora = view.state.doc.resolve(sel.anchor)
  const texto = Selection.findFrom($ancora, 1, true) ?? Selection.findFrom($ancora, -1, true)
  if (texto) view.dispatch(view.state.tr.setSelection(texto))
}

/** A linha que mostra onde o que está sendo arrastado vai cair (drop cursor do BlockNote) some
 *  quando o "drop" chega ao editor, ou num "dragleave" para fora dele. Quando um tratador antes
 *  do editor fica com o soltar (o `soltar` abaixo, que preenche a imagem vazia, para o evento
 *  ali), o editor nunca recebe o "drop" e a linha ficava parada na posição antiga, atravessando
 *  a imagem que acabou de crescer. Depois de QUALQUER soltar: avisa o editor que o arraste saiu
 *  ("dragleave" sem destino, o sinal de "saiu do editor" que o drop cursor já trata). Não muda
 *  onde o arquivo vai parar: roda depois que o soltar já foi tratado. */
function apagarLinhaDeSoltar(view: EditorView): void {
  if (view.isDestroyed) return
  view.dom.dispatchEvent(new DragEvent('dragleave', { bubbles: false, relatedTarget: null }))
}

function pluginArquivoNoBlocoVazio(editor: Editor): Plugin {
  return new Plugin({
    key: new PluginKey('arquivoNoBlocoVazio'),
    view: (view) => {
      /** o arquivo solto e o bloco vazio que ele preenche (ou null: segue o normal) */
      const alvoDoSoltar = (e: DragEvent): { id: string; arquivo: File } | null => {
        if (!editor.isEditable || !(e.target instanceof Element) || !view.dom.contains(e.target))
          return null
        const arquivo = arquivoUnico(e.dataTransfer, false)
        if (!arquivo) return null
        const el = e.target.closest('.bn-block-outer[data-id]')
        const id = blocoVazioPara(editor, el?.getAttribute('data-id'), arquivo)
        return id ? { id, arquivo } : null
      }
      // fase de captura na janela: antes de qualquer tratador de soltar no documento. Se o
      // soltar não for preencher um bloco vazio (aí a seleção fica como está), deixa o cursor
      // numa posição de texto antes de o BlockNote usá-lo
      const antesDeSoltar = (e: DragEvent): void => {
        if (!alvoDoSoltar(e)) cursorValidoAntesDeSoltar(view, e)
        // depois de o soltar terminar (quem quer que o trate): a linha do arrastar sai da tela
        window.setTimeout(() => apagarLinhaDeSoltar(view), 0)
      }
      // fase de captura no documento: antes do soltar/colar do BlockNote (no editor)
      const soltar = (e: DragEvent): void => {
        const alvo = alvoDoSoltar(e)
        if (!alvo) return
        e.preventDefault()
        e.stopPropagation()
        void preencher(editor, alvo.id, alvo.arquivo)
      }
      const colar = (e: ClipboardEvent): void => {
        // colar no editor (o evento vai para o elemento com o foco: o texto do editor)
        if (!editor.isEditable || !(e.target instanceof Node) || !view.dom.contains(e.target))
          return
        const dados = e.clipboardData
        if (!dados) return
        // o que o BlockNote colaria: o arquivo (só arquivo no colar) ou o HTML
        const escolhido = TIPOS_COLAR.find((t) => dados.types.includes(t))
        let arquivo: File | null = null
        let link: string | null = null
        if (escolhido === 'Files') {
          arquivo = arquivoUnico(dados, true)
        } else if (escolhido === 'text/html') {
          // "Copiar imagem" de um site: o HTML é só uma imagem (+ o arquivo, em geral)
          const c = lerColagem(dados)
          if (!c.soUmaImagem || c.arquivos.length > 1) return
          link = c.links[0] ?? null
          arquivo = c.imagens.length === 1 && c.arquivos.length === 1 ? c.imagens[0] : null
        }
        if (!arquivo && !link) return
        // o bloco selecionado (seleção de bloco inteiro, como depois do Transformar em, ou o
        // cursor/seleção nele): um só. A seleção de bloco vem de selecaoBlocos (o getSelection
        // do BlockNote puxaria junto o bloco seguinte, onde a seleção termina)
        const emBloco = blocosSelecionados(editor)
        const blocos = emBloco.length
          ? emBloco
          : (editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block])
        if (blocos.length !== 1) return
        const id = blocoVazioPara(editor, blocos[0].id, arquivo ?? { name: '', type: 'image/*' })
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        if (!link) {
          if (arquivo) void preencher(editor, id, arquivo)
          return
        }
        // o link vai para ESTE bloco (a legenda fica); a url nova é baixada para o cofre pelo
        // imagensDaWeb.ts, que usa o arquivo do colar se o download falhar
        if (arquivo) registrarAlternativa(link, arquivo)
        editor.getExtension(FilePanelExtension)?.closeMenu()
        editor.updateBlock(id, { props: { url: link, name: nomeDoEndereco(link) } })
      }
      window.addEventListener('drop', antesDeSoltar, true)
      document.addEventListener('drop', soltar, true)
      document.addEventListener('paste', colar, true)
      return {
        destroy: () => {
          window.removeEventListener('drop', antesDeSoltar, true)
          document.removeEventListener('drop', soltar, true)
          document.removeEventListener('paste', colar, true)
        }
      }
    }
  })
}

/** extensão do editor: arquivo solto/colado numa imagem (ou arquivo) vazia preenche esse bloco */
export const arquivoNoBlocoVazio = createExtension(({ editor }) => ({
  key: 'arquivoNoBlocoVazio',
  prosemirrorPlugins: [pluginArquivoNoBlocoVazio(editor as unknown as Editor)]
}))
