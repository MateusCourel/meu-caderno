import { BlockNoteEditor } from '@blocknote/core'
import { enviarArquivo } from './anexos'
import { criarMeta, novoId } from './util'

/** o mesmo "alterar" do App: muda o índice da memória e agenda o salvamento */
export type AlterarIndice = (fn: (i: Indice) => void) => void

/* tem que ser igual ao PREFIXO_IMG de src/main/notion.ts */
const PREFIXO_IMG = 'https://importacao-notion.local/img/'

/* tem que ser igual à MARCA_DESTAQUE de src/main/notion.ts: "⟦destaque:💡⟧" no começo de
   uma citação = callout do Notion */
const MARCA_DESTAQUE = /^⟦destaque:([^⟧]*)⟧\s*/

/* tem que ser igual à MARCA_PAGINA de src/main/notion.ts: "⟦pagina:<chave em hex>⟧📄 Título"
   sozinho num parágrafo = link para uma subpágina da mesma exportação */
const MARCA_PAGINA = /^⟦pagina:([0-9a-f]+)⟧/

/** "6162" → "ab" (chave da página no zip, em UTF-8) */
function deHex(hex: string): string {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return new TextDecoder().decode(bytes)
}

/** parágrafos marcados (links para subpáginas do Notion) viram o bloco "Página" apontando para
 *  a página importada; se ela não estiver na importação, fica o texto "📄 Título" */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function converterLinksDePagina(blocos: any[], ids: Map<string, string>): void {
  for (const b of blocos ?? []) {
    const primeiro = Array.isArray(b?.content) ? b.content[0] : undefined
    const m = typeof primeiro?.text === 'string' ? MARCA_PAGINA.exec(primeiro.text) : null
    if (m) {
      const id = b.type === 'paragraph' ? ids.get(deHex(m[1])) : undefined
      if (id) {
        b.type = 'pagina'
        b.props = { pagina: id }
        delete b.content
      } else {
        primeiro.text = primeiro.text.slice(m[0].length)
        if (!primeiro.text) b.content.shift()
      }
    }
    if (Array.isArray(b?.children)) converterLinksDePagina(b.children, ids)
  }
}

/** citações marcadas (callouts do Notion) viram o bloco Destaque, com o emoji do Notion */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function converterDestaques(blocos: any[]): void {
  for (const b of blocos ?? []) {
    const primeiro = Array.isArray(b?.content) ? b.content[0] : undefined
    const m = typeof primeiro?.text === 'string' ? MARCA_DESTAQUE.exec(primeiro.text) : null
    if (m) {
      // a marca sai do texto em qualquer bloco; só a citação vira Destaque
      primeiro.text = primeiro.text.slice(m[0].length)
      if (!primeiro.text) b.content.shift()
      if (b.type === 'quote') {
        b.type = 'callout'
        b.props = {
          textColor: b.props?.textColor ?? 'default',
          backgroundColor: b.props?.backgroundColor ?? 'default',
          emoji: m[1] || '💡'
        }
      }
    }
    if (Array.isArray(b?.children)) converterDestaques(b.children)
  }
}

/* troca as imagens provisórias pelas imagens comprimidas no cofre */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function trocarImagens(blocos: any[]): Promise<void> {
  for (const b of blocos) {
    const url: unknown = b?.props?.url
    if (typeof url === 'string' && url.startsWith(PREFIXO_IMG)) {
      const img = await window.api.notionImagem(Number(url.slice(PREFIXO_IMG.length)))
      b.props.url = img
        ? await enviarArquivo(new File([new Uint8Array(img.dados)], img.nome, { type: img.tipo }))
        : ''
    }
    if (Array.isArray(b?.children)) await trocarImagens(b.children)
  }
}

/** Importa um .zip do Notion. Devolve quantas páginas foram criadas (0 se cancelou).
 *  Não lê nem grava o indice.json direto: cada página entra no índice do App por `alterar`,
 *  o mesmo caminho de "nova página". Assim nada se perde se o App salvar o índice no meio. */
export async function importarNotion(
  progresso: (msg: string) => void,
  alterar: AlterarIndice
): Promise<number> {
  progresso('Abrindo o arquivo…')
  const pacote = await window.api.notionAbrir()
  if (!pacote) return 0

  try {
    const editor = BlockNoteEditor.create()
    // caminho no zip → id da página nova (todos antes: uma página pode ter o link de uma
    // subpágina que só é criada depois dela)
    const ids = new Map<string, string>(pacote.paginas.map((p) => [p.chave, novoId()]))
    const total = pacote.paginas.length

    for (let n = 0; n < total; n++) {
      const p = pacote.paginas[n]
      progresso(`Importando ${n + 1} de ${total}: ${p.titulo}`)

      const id = ids.get(p.chave)!
      const pai = p.pai ? ids.get(p.pai) ?? null : null

      let blocos = p.md.trim() ? await editor.tryParseMarkdownToBlocks(p.md) : []
      if (!Array.isArray(blocos)) blocos = []
      await trocarImagens(blocos)
      converterDestaques(blocos)
      converterLinksDePagina(blocos, ids)
      await window.api.salvarPagina(id, blocos) // primeiro o arquivo, depois a entrada no índice

      alterar((i) => {
        // se o pai foi excluído durante a importação, a página vai para o nível principal
        const paiValido = pai && i.paginas[pai] ? pai : null
        i.paginas[id] = criarMeta(id, paiValido, p.titulo, '📄')
        if (paiValido) i.paginas[paiValido].filhos.push(id)
        else i.raiz.push(id)
      })
    }

    return total
  } finally {
    await window.api.notionFechar()
  }
}