import { useCallback } from 'react'
import {
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  usePortalElement
} from '@blocknote/react'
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

type Formato = 'png' | 'jpeg' | 'webp'

/** imagens do cofre que dá para converter (as mesmas do processo principal); GIF (pode ser
 *  animado), SVG e o resto: sem menu, só o formato original */
const EXT_CONVERTIVEL = /^cofre:\/\/anexo\/[^/]+\.(png|jpe?g|webp|bmp|avif)$/i

const FORMATO_ORIGINAL: Record<string, Formato> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp'
}

/** opções do menu do ⬇ da imagem, PNG primeiro (o padrão) */
function opcoesDeFormato(url: string): { formato: Formato; nome: string; descricao: string }[] {
  const original = FORMATO_ORIGINAL[/\.([a-z0-9]+)$/i.exec(url)?.[1]?.toLowerCase() ?? '']
  const noCaderno = (f: Formato, texto: string): string =>
    original === f ? `${texto} (como está no caderno)` : texto
  return [
    { formato: 'png', nome: 'PNG', descricao: noCaderno('png', 'funciona em qualquer lugar') },
    { formato: 'jpeg', nome: 'JPEG', descricao: noCaderno('jpeg', 'arquivo menor') },
    {
      formato: 'webp',
      nome: 'WebP',
      descricao: original === 'webp' ? 'como está no caderno' : 'arquivo leve'
    }
  ]
}

async function salvarComo(b: BlocoComArquivo, formato?: Formato): Promise<void> {
  const url = typeof b.props.url === 'string' ? b.props.url : ''
  if (!url.startsWith('cofre://anexo/')) {
    // imagem ainda na internet (endereço http/https): o navegador do sistema cuida dela
    if (/^https?:\/\//i.test(url)) window.open(url)
    return
  }
  let r = await window.api.anexoSalvarComo(url, nomeSugerido(b), formato)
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

const ICONE_BAIXAR = (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
    <path d="M3 19h18v2H3v-2Zm10-5.83 6.07-6.07 1.42 1.41L12 17l-8.49-8.49L4.93 7.1 11 13.17V2h2v11.17Z" />
  </svg>
)

export default function BotaoSalvarComo(): React.JSX.Element | null {
  const C = useComponentsContext()!
  const editor = useBlockNoteEditor()
  const portal = usePortalElement()
  const bloco = useEditorState({
    editor,
    selector: ({ editor }) => {
      const blocos = editor.getSelection()?.blocks || [editor.getTextCursorPosition().block]
      if (blocos.length !== 1) return undefined
      const b = blocos[0] as unknown as BlocoComArquivo
      return typeof b.props?.url === 'string' && b.props.url ? b : undefined
    }
  })
  const salvar = useCallback(
    (formato?: Formato) => {
      if (!bloco) return
      editor.focus()
      void salvarComo(bloco, formato)
    },
    [bloco, editor]
  )
  if (!bloco) return null
  const url = String(bloco.props.url)
  // anexo que não é imagem, GIF, SVG...: o ⬇ abre direto a janela, no formato original
  const comMenu = bloco.type === 'image' && EXT_CONVERTIVEL.test(url)
  const botao = (
    <C.FormattingToolbar.Button
      className="bn-button botao-salvar-como"
      label="Salvar como…"
      mainTooltip="Salvar como…"
      icon={ICONE_BAIXAR}
      onClick={comMenu ? undefined : () => salvar()}
    />
  )
  if (!comMenu) return botao
  // imagem: menu "PNG / JPEG / WebP" (setas + Enter; Esc ou clique fora fecha). key = bloco:
  // trocar de bloco fecha o menu
  return (
    <C.Generic.Menu.Root
      key={bloco.id}
      position="bottom-start"
      portalElement={portal}
      onOpenChange={(aberto) => {
        if (!aberto) window.setTimeout(() => editor.focus(), 0)
      }}
    >
      <C.Generic.Menu.Trigger>{botao}</C.Generic.Menu.Trigger>
      <C.Generic.Menu.Dropdown className="bn-menu-dropdown menu-formato-imagem">
        <C.Generic.Menu.Label>Salvar imagem como</C.Generic.Menu.Label>
        {opcoesDeFormato(url).map((o) => (
          <C.Generic.Menu.Item
            key={o.formato}
            className={'formato-' + o.formato + (o.formato === 'png' ? ' formato-padrao' : '')}
            onClick={() => salvar(o.formato)}
          >
            <b>{o.nome}</b> — {o.descricao}
          </C.Generic.Menu.Item>
        ))}
      </C.Generic.Menu.Dropdown>
    </C.Generic.Menu.Root>
  )
}
