import { useCallback, useEffect } from 'react'
import {
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  usePortalElement
} from '@blocknote/react'
import type { EditorView } from 'prosemirror-view'
import { guardarLink, trocarUrl } from './imagensDaWeb'
import { nomeDoBloco, salvarAnexoDoCofre } from './salvarComo'
import type { Formato } from './salvarComo'

/* Botão ⬇ da barra da imagem e do bloco de arquivo: no lugar do padrão do BlockNote (que abria
   o arquivo com window.open), abre a janela "Salvar como…" do Windows e copia o anexo do cofre.
   O arquivo salvo nunca é aberto: no máximo, o aviso "Salvo em …" tem "Mostrar na pasta". */

interface BlocoComArquivo {
  id: string
  type: string
  props: { url?: unknown; name?: unknown }
}

/** nome sugerido: o nome do bloco; imagem sem nome = "imagem" (o processo principal põe a extensão) */
const nomeSugerido = (b: BlocoComArquivo): string => nomeDoBloco(b.type, b.props.name)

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

/** imagem que acabou de ir para o cofre pelo ⬇ e tem menu de formato: o menu abre sozinho
 *  quando o botão voltar a aparecer com a url nova (id do bloco) */
let abrirMenuDe: string | null = null

async function salvarComo(
  b: BlocoComArquivo,
  view: EditorView | undefined,
  formato?: Formato
): Promise<void> {
  let url = typeof b.props.url === 'string' ? b.props.url : ''
  if (b.type === 'image' && /^https?:\/\//i.test(url)) {
    // imagem ainda na internet (página antiga, ou o download do colar falhou): guarda no cofre
    // primeiro (download seguro), troca a url do bloco e segue o caminho normal. Nunca abre o
    // navegador; se não der, o aviso explica o motivo.
    const novo = await guardarLink(url)
    if (!novo) return
    if (EXT_CONVERTIVEL.test(novo)) {
      // PNG/JPEG/WebP: o menu de formato abre quando o botão aparecer com a url nova. Marca
      // ANTES de trocar: a troca já redesenha o botão
      abrirMenuDe = b.id
      if (!view || !trocarUrl(view, b.id, url, novo)) abrirMenuDe = null
      return
    }
    if (view) trocarUrl(view, b.id, url, novo)
    url = novo // GIF, SVG...: direto para a janela, no formato original
  }
  if (!url.startsWith('cofre://anexo/')) {
    // arquivo (não imagem) ainda na internet: o navegador do sistema cuida dele
    if (/^https?:\/\//i.test(url)) window.open(url)
    return
  }
  await salvarAnexoDoCofre(url, nomeSugerido(b), formato)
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
      void salvarComo(bloco, editor.prosemirrorView, formato)
    },
    [bloco, editor]
  )
  const url = bloco ? String(bloco.props.url) : ''
  // anexo que não é imagem, GIF, SVG...: o ⬇ abre direto a janela, no formato original
  const comMenu = !!bloco && bloco.type === 'image' && EXT_CONVERTIVEL.test(url)
  // imagem que o ⬇ acabou de guardar no cofre: abre o menu de formato (clique no próprio botão)
  useEffect(() => {
    if (!comMenu || !bloco || abrirMenuDe !== bloco.id) return
    abrirMenuDe = null
    const t = window.setTimeout(
      () => document.querySelector<HTMLButtonElement>('button.botao-salvar-como')?.click(),
      0
    )
    return () => window.clearTimeout(t)
  }, [comMenu, bloco])
  if (!bloco) return null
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
