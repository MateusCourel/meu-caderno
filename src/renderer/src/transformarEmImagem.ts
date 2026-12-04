import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { FilePanelExtension } from '@blocknote/core/extensions'
import { closeHistory } from '@tiptap/pm/history'
import { textoDoBloco } from './converterEmCodigo'
import { guardarLink, trocarUrl } from './imagensDaWeb'

/* =========================================================
   "TRANSFORMAR EM → IMAGEM" (menu dos ⠿ e barra dos blocos selecionados)
   - texto que é só um endereço http/https: vira imagem com esse endereço, que é guardada no
     cofre com o download seguro, como no "inserir por link" (se não for imagem ou falhar,
     aparece o aviso e o cartão "Imagem indisponível"; Ctrl+Z devolve o texto);
   - outro texto: imagem vazia com o painel do BlockNote (Upload/Incorporar) já aberto, e o
     texto vira a legenda;
   - bloco vazio: imagem vazia (painel aberto), sem legenda.
   Os filhos continuam filhos. Um passo só no Ctrl+Z (a troca da url pelo endereço do cofre
   fica fora do histórico). Só vale para UM bloco de texto: com vários blocos, ou num bloco
   de código, a opção aparece desativada com o motivo.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

const SO_ENDERECO = /^https?:\/\/\S+$/i

/** por que a opção "Imagem" está desativada para esses blocos (null = disponível) */
export function motivoSemImagem(blocos: Bloco[]): string | null {
  if (blocos.length !== 1) return 'Só para um bloco'
  // código: o texto tem várias linhas e é código, não legenda (e não é um endereço solto)
  if (blocos[0].type === 'codeBlock') return 'Não vale para código'
  if (textoDoBloco(blocos[0]) === null) return 'Só para bloco de texto'
  return null
}

/** nome do arquivo no endereço ("…/fotos/gato.png" → "gato.png"), como no inserir por link */
export function nomeDoEndereco(url: string): string {
  try {
    const u = new URL(url)
    const ultimo = u.pathname.split('/').filter(Boolean).pop()
    return ultimo ? decodeURIComponent(ultimo) : u.hostname
  } catch {
    return ''
  }
}

export function transformarEmImagem(editor: Editor, alvo: Bloco): void {
  // o bloco como está agora (o menu pode ter guardado uma cópia de quando abriu)
  const bloco = editor.getBlock(alvo.id) as Bloco | undefined
  if (!bloco || motivoSemImagem([bloco])) return
  const texto = (textoDoBloco(bloco) ?? '').trim()
  const endereco = SO_ENDERECO.test(texto) ? texto : null
  const props = endereco
    ? { url: endereco, name: nomeDoEndereco(endereco), caption: '' }
    : { url: '', name: '', caption: texto }
  editor.transact((tr) => {
    closeHistory(tr) // passo próprio no Ctrl+Z (não junta com o que foi digitado antes)
    editor.updateBlock(bloco.id, { type: 'image', props } as PartialBlock<any, any, any>)
  })
  if (endereco) {
    // guarda no cofre e troca a url (fora do histórico); se falhar, o aviso já aparece
    void guardarLink(endereco).then((novo) => {
      if (novo && editor.prosemirrorView)
        trocarUrl(editor.prosemirrorView, bloco.id, endereco, novo)
    })
    return
  }
  // depois que o menu fecha (ele devolve o foco ao editor): abre o painel Upload/Incorporar
  window.setTimeout(() => editor.getExtension(FilePanelExtension)?.showMenu(bloco.id), 0)
}
