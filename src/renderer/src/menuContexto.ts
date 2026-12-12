import {
  desfazerNaPagina,
  podeDesfazerNaPagina,
  podeRefazerNaPagina,
  refazerNaPagina
} from './historico'
import type { EditorDaPagina } from './historico'
import { nomeDoBloco, salvarAnexoDoCofre } from './salvarComo'
import type { Formato } from './salvarComo'

/* =========================================================
   MENU DO BOTÃO DIREITO — lado da interface
   O menu é montado pelo processo principal (src/main/menuContexto.ts). Aqui:
   - responde o que há no lugar clicado: se é o editor de blocos da página aberta e se dá para
     desfazer/refazer (o Desfazer/Refazer nativo do Chromium não conhece o histórico do editor)
   - faz as ações que precisam da interface: Desfazer/Refazer no editor (o mesmo caminho dos
     botões ↶ ↷ e do Ctrl+Z) e "Salvar imagem como" (o mesmo fluxo do botão ⬇, com o formato
     escolhido no submenu; sem formato = GIF, SVG...: o original)
   ========================================================= */

let alvo: Node | null = null // onde foi o último clique com o botão direito
let aberto: { editor: EditorDaPagina; pagina: string } | null = null

/** a página aberta avisa qual é o editor dela; devolve a função que tira o registro */
export function registrarEditorDoMenu(editor: EditorDaPagina, pagina: string): () => void {
  const eu = { editor, pagina }
  aberto = eu
  return () => {
    if (aberto === eu) aberto = null
  }
}

/** nome do bloco de imagem com essa url na página aberta (para sugerir no "Salvar como") */
function nomeDaImagem(url: string): string {
  const procurar = (blocos: unknown[]): string | null => {
    for (const b of blocos as {
      type: string
      props?: Record<string, unknown>
      children?: unknown[]
    }[]) {
      if (b.props?.url === url) return nomeDoBloco(b.type, b.props.name)
      const achado = procurar(b.children ?? [])
      if (achado) return achado
    }
    return null
  }
  return (aberto && procurar(aberto.editor.document)) || 'imagem'
}

/** formato escolhido no submenu "Salvar imagem como" (só os três que o ⬇ oferece) */
const formatoDoMenu = (f: string | undefined): Formato | undefined =>
  f === 'png' || f === 'jpeg' || f === 'webp' ? f : undefined

let instalado = false
export function instalarMenuContexto(): void {
  if (instalado) return
  instalado = true
  // o evento do DOM chega antes do menu ser montado no processo principal
  document.addEventListener(
    'contextmenu',
    (e) => {
      alvo = e.target instanceof Node ? e.target : null
    },
    true
  )
  window.api.aoPerguntarMenu(() => {
    const a = aberto
    const dom = a?.editor.prosemirrorView?.dom
    if (!a || !dom || !alvo || !dom.contains(alvo))
      return { noEditor: false, podeDesfazer: false, podeRefazer: false }
    return {
      noEditor: true,
      podeDesfazer: podeDesfazerNaPagina(a.editor, a.pagina),
      podeRefazer: podeRefazerNaPagina(a.editor)
    }
  })
  window.api.aoAcaoDoMenu((acao, dado, extra) => {
    const a = aberto
    if (acao === 'desfazer' && a) desfazerNaPagina(a.editor, a.pagina)
    else if (acao === 'refazer' && a) refazerNaPagina(a.editor)
    else if (acao === 'salvarImagem' && dado?.startsWith('cofre://anexo/'))
      void salvarAnexoDoCofre(dado, nomeDaImagem(dado), formatoDoMenu(extra))
  })
}
