import { createExtension } from '@blocknote/core'
import type { BlockNoteEditor } from '@blocknote/core'
import { FilePanelExtension } from '@blocknote/core/extensions'
import { Plugin, PluginKey } from 'prosemirror-state'
import { blocosSelecionados } from './selecaoBlocos'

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
function aceita(arquivo: File, padroes: string[]): boolean {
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
  arquivo: File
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

function pluginArquivoNoBlocoVazio(editor: Editor): Plugin {
  return new Plugin({
    key: new PluginKey('arquivoNoBlocoVazio'),
    view: (view) => {
      // fase de captura no documento: antes do soltar/colar do BlockNote (no editor)
      const soltar = (e: DragEvent): void => {
        if (!editor.isEditable || !(e.target instanceof Element) || !view.dom.contains(e.target))
          return
        const arquivo = arquivoUnico(e.dataTransfer, false)
        if (!arquivo) return
        const el = e.target.closest('.bn-block-outer[data-id]')
        const id = blocoVazioPara(editor, el?.getAttribute('data-id'), arquivo)
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        void preencher(editor, id, arquivo)
      }
      const colar = (e: ClipboardEvent): void => {
        // colar no editor (o evento vai para o elemento com o foco: o texto do editor)
        if (!editor.isEditable || !(e.target instanceof Node) || !view.dom.contains(e.target))
          return
        const arquivo = arquivoUnico(e.clipboardData, true)
        if (!arquivo) return
        // o bloco selecionado (seleção de bloco inteiro, como depois do Transformar em, ou o
        // cursor/seleção nele): um só. A seleção de bloco vem de selecaoBlocos (o getSelection
        // do BlockNote puxaria junto o bloco seguinte, onde a seleção termina)
        const emBloco = blocosSelecionados(editor)
        const blocos = emBloco.length
          ? emBloco
          : (editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block])
        if (blocos.length !== 1) return
        const id = blocoVazioPara(editor, blocos[0].id, arquivo)
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        void preencher(editor, id, arquivo)
      }
      document.addEventListener('drop', soltar, true)
      document.addEventListener('paste', colar, true)
      return {
        destroy: () => {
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
