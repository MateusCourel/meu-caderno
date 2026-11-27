import { BlockNoteEditor } from '@blocknote/core'
import { enviarArquivo } from './anexos'
import { criarMeta, indiceVazio, novoId } from './util'

/* tem que ser igual ao PREFIXO_IMG de src/main/notion.ts */
const PREFIXO_IMG = 'https://importacao-notion.local/img/'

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

/** Importa um .zip do Notion. Devolve quantas páginas foram criadas (0 se cancelou). */
export async function importarNotion(progresso: (msg: string) => void): Promise<number> {
  progresso('Abrindo o arquivo…')
  const pacote = await window.api.notionAbrir()
  if (!pacote) return 0

  try {
    const editor = BlockNoteEditor.create()
    const indice = (await window.api.lerIndice()) ?? indiceVazio()
    const ids = new Map<string, string>() // caminho no zip → id da página nova
    const total = pacote.paginas.length

    for (let n = 0; n < total; n++) {
      const p = pacote.paginas[n]
      progresso(`Importando ${n + 1} de ${total}: ${p.titulo}`)

      const id = novoId()
      ids.set(p.chave, id)
      const pai = p.pai ? ids.get(p.pai) ?? null : null

      let blocos = p.md.trim() ? await editor.tryParseMarkdownToBlocks(p.md) : []
      await trocarImagens(blocos)
      if (!Array.isArray(blocos)) blocos = []
      await window.api.salvarPagina(id, blocos)

      indice.paginas[id] = criarMeta(id, pai, p.titulo, '📄')
      if (pai && indice.paginas[pai]) indice.paginas[pai].filhos.push(id)
      else indice.raiz.push(id)
    }

    progresso('Salvando…')
    await window.api.salvarIndice(indice)
    return total
  } finally {
    await window.api.notionFechar()
  }
}