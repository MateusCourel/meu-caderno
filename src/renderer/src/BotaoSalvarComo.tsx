import { useCallback } from 'react'
import { useBlockNoteEditor, useComponentsContext, useEditorState } from '@blocknote/react'
import { avisar, TEMPO_ERRO, TEMPO_MOVIDO } from './moverBlocos'

/* Botão ⬇ da barra da imagem e do bloco de arquivo: no lugar do padrão do BlockNote (que abria
   o arquivo com window.open), abre a janela "Salvar como…" do Windows e copia o anexo do cofre.
   O arquivo salvo nunca é aberto: no máximo, o aviso "Salvo em …" tem "Mostrar na pasta". */

interface BlocoComArquivo {
  id: string
  type: string
  props: { url?: unknown; name?: unknown }
}

/** nome sugerido: o nome do bloco; imagem sem nome = "imagem" (o processo principal põe a extensão) */
function nomeSugerido(b: BlocoComArquivo): string {
  const nome = typeof b.props.name === 'string' ? b.props.name.trim() : ''
  return nome || (b.type === 'image' ? 'imagem' : 'arquivo')
}

const QUALIDADE_JPEG = 0.92

/** converte a imagem do cofre para PNG (sem perda), JPEG (fundo branco onde era transparente)
 *  ou WebP, no mesmo tamanho em pixels. Só a cópia salva muda; o arquivo do cofre fica igual. */
async function converterImagem(
  url: string,
  formato: 'png' | 'jpeg' | 'webp'
): Promise<Uint8Array | null> {
  try {
    const lido = await window.api.anexoLer(url)
    if (!lido) return null
    const bmp = await createImageBitmap(new Blob([lido.dados as BlobPart], { type: lido.tipo }))
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    if (formato === 'jpeg') {
      ctx.fillStyle = '#ffffff' // JPEG não tem transparência
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(bmp, 0, 0)
    bmp.close()
    const qualidade = formato === 'jpeg' ? QUALIDADE_JPEG : formato === 'webp' ? 1 : undefined
    const blob = await new Promise<Blob | null>((ok) =>
      canvas.toBlob(ok, 'image/' + formato, qualidade)
    )
    return blob && blob.type === 'image/' + formato
      ? new Uint8Array(await blob.arrayBuffer())
      : null
  } catch {
    return null
  }
}

async function salvarComo(b: BlocoComArquivo): Promise<void> {
  const url = typeof b.props.url === 'string' ? b.props.url : ''
  if (!url.startsWith('cofre://anexo/')) {
    // imagem ainda na internet (endereço http/https): o navegador do sistema cuida dela
    if (/^https?:\/\//i.test(url)) window.open(url)
    return
  }
  let r = await window.api.anexoSalvarComo(url, nomeSugerido(b))
  if (r.resultado === 'converter') {
    // imagem em outro formato: converte aqui e o processo principal grava (no caminho escolhido)
    r = await window.api.anexoGravarConvertido(r.pedido, await converterImagem(url, r.formato))
  }
  if (r.resultado === 'salvo') {
    const aviso = {
      tipo: 'ok' as const,
      texto: 'Salvo em',
      depois: r.caminho,
      mostrarSalvo: r.caminho
    }
    avisar(aviso, TEMPO_MOVIDO)
  } else if (r.resultado === 'naoEncontrado') {
    avisar({ tipo: 'erro', texto: 'O arquivo deste bloco não está mais no cofre.' }, TEMPO_ERRO)
  } else if (r.resultado === 'erro') {
    avisar({ tipo: 'erro', texto: 'Não deu para salvar o arquivo nesse lugar.' }, TEMPO_ERRO)
  }
}

export default function BotaoSalvarComo(): React.JSX.Element | null {
  const C = useComponentsContext()!
  const editor = useBlockNoteEditor()
  const bloco = useEditorState({
    editor,
    selector: ({ editor }) => {
      const blocos = editor.getSelection()?.blocks || [editor.getTextCursorPosition().block]
      if (blocos.length !== 1) return undefined
      const b = blocos[0] as unknown as BlocoComArquivo
      return typeof b.props?.url === 'string' && b.props.url ? b : undefined
    }
  })
  const clicar = useCallback(() => {
    if (!bloco) return
    editor.focus()
    void salvarComo(bloco)
  }, [bloco, editor])
  if (!bloco) return null
  return (
    <C.FormattingToolbar.Button
      className="bn-button botao-salvar-como"
      label="Salvar como…"
      mainTooltip="Salvar como…"
      icon={
        <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
          <path d="M3 19h18v2H3v-2Zm10-5.83 6.07-6.07 1.42 1.41L12 17l-8.49-8.49L4.93 7.1 11 13.17V2h2v11.17Z" />
        </svg>
      }
      onClick={clicar}
    />
  )
}
