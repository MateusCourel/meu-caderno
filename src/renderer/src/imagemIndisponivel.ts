import { defaultBlockSpecs } from '@blocknote/core'
import { closeHistory } from '@tiptap/pm/history'
import { guardarLink, trocarUrl } from './imagensDaWeb'

/* =========================================================
   IMAGEM INDISPONÍVEL: cartão no lugar do ícone de imagem quebrada
   Imagem que não carrega (link sem internet, download para o cofre que falhou, ou arquivo do
   cofre que sumiu do disco) mostra um cartão discreto: "🖼 Imagem indisponível", o motivo e
   os botões "Tentar de novo" (só link http/https: guarda no cofre com o download seguro e
   troca a url fora do histórico do Desfazer) e "Remover" (apaga o bloco; Ctrl+Z traz de
   volta). O endereço completo fica só na dica do mouse (title), nunca como link.
   O bloco continua sendo uma imagem normal: seleção, ⠿, mover e exportar não mudam.
   ========================================================= */

const base = defaultBlockSpecs.image
type Render = NonNullable<typeof base.implementation.render>
const renderOriginal = base.implementation.render as Render

/** atributo no wrapper do bloco enquanto a imagem está indisponível (o CSS esconde a <img>) */
export const ATRIBUTO_INDISPONIVEL = 'data-imagem-indisponivel'

const EH_WEB = /^https?:\/\//i

function motivo(url: string): string {
  if (!EH_WEB.test(url)) return 'O arquivo não está mais no caderno'
  return navigator.onLine ? 'Não deu para guardar no caderno' : 'Sem internet'
}

export const blocoImagem: typeof base = {
  ...base,
  implementation: {
    ...base.implementation,
    // function (não arrow) para repassar o "this" que o BlockNote usa por dentro
    render: function (this: ThisParameterType<Render>, bloco, editor) {
      const r = renderOriginal.call(this, bloco, editor)
      const url = typeof bloco.props.url === 'string' ? bloco.props.url : ''
      const img = r.dom instanceof HTMLElement ? r.dom.querySelector('img.bn-visual-media') : null
      if (!url || !(r.dom instanceof HTMLElement) || !(img instanceof HTMLImageElement)) return r
      const dom = r.dom

      let cartao: HTMLDivElement | null = null
      const botoes: HTMLButtonElement[] = []
      // nos botões o ProseMirror não mexe na seleção; o resto do cartão seleciona o bloco
      const segurar = (e: Event): void => {
        e.preventDefault()
        e.stopPropagation()
      }
      const criarBotao = (
        texto: string,
        classe: string,
        acao: (b: HTMLButtonElement) => void
      ): HTMLButtonElement => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = classe
        b.textContent = texto
        b.disabled = !editor.isEditable
        b.addEventListener('mousedown', segurar)
        b.addEventListener('click', (e) => {
          segurar(e)
          if (!b.disabled) acao(b)
        })
        botoes.push(b)
        return b
      }

      const mostrarCartao = (): void => {
        if (cartao) return
        cartao = document.createElement('div')
        cartao.className = 'imagem-indisponivel'
        cartao.contentEditable = 'false'
        cartao.title = url // endereço completo só como dica (nunca como link)
        const titulo = document.createElement('div')
        titulo.className = 'imagem-indisponivel-titulo'
        titulo.textContent = '🖼 Imagem indisponível'
        const sub = document.createElement('div')
        sub.className = 'imagem-indisponivel-motivo'
        sub.textContent = motivo(url)
        const acoes = document.createElement('div')
        acoes.className = 'imagem-indisponivel-acoes'
        if (EH_WEB.test(url)) {
          acoes.append(
            criarBotao('Tentar de novo', 'imagem-indisponivel-tentar', (b) => {
              b.disabled = true
              b.textContent = 'Tentando…'
              void guardarLink(url).then((novo) => {
                // deu certo: a url do bloco vira cofre://anexo/... (o bloco é redesenhado)
                if (novo && editor.prosemirrorView)
                  trocarUrl(editor.prosemirrorView, bloco.id, url, novo)
                if (b.isConnected) {
                  b.disabled = !editor.isEditable
                  b.textContent = 'Tentar de novo'
                }
              })
            })
          )
        }
        acoes.append(
          criarBotao('Remover', 'imagem-indisponivel-remover', () => {
            // passo normal do histórico: Ctrl+Z traz a imagem de volta
            if (!editor.getBlock(bloco.id)) return
            // passo próprio no Desfazer (não junta com o que foi feito logo antes)
            editor.transact((tr) => {
              closeHistory(tr)
              editor.removeBlocks([bloco.id])
            })
          })
        )
        cartao.append(titulo, sub, acoes)
        dom.setAttribute(ATRIBUTO_INDISPONIVEL, '')
        dom.prepend(cartao)
      }
      const aoFalhar = (): void => mostrarCartao()
      img.addEventListener('error', aoFalhar)
      // já falhou antes de ouvir (cache de erro do navegador)
      if (img.complete && img.naturalWidth === 0 && img.getAttribute('src'))
        queueMicrotask(aoFalhar)

      // o resultado do render é o próprio node view do ProseMirror (aceita stopEvent; o tipo
      // do BlockNote não declara)
      const rr = r as typeof r & { stopEvent?: (e: Event) => boolean }
      return {
        ...r,
        // clique nos botões do cartão: o ProseMirror não trata (não move o cursor nem seleciona)
        stopEvent: (e: Event) =>
          (e.target instanceof Node && botoes.some((b) => b.contains(e.target as Node))) ||
          (rr.stopEvent?.(e) ?? false),
        // pôr/tirar o cartão não pode fazer o ProseMirror redesenhar o bloco
        ignoreMutation: (m) =>
          (m.type === 'attributes' && m.attributeName === ATRIBUTO_INDISPONIVEL) ||
          (!!cartao &&
            m.target instanceof Node &&
            (cartao === m.target || cartao.contains(m.target))) ||
          (m.type === 'childList' &&
            [...m.addedNodes, ...m.removedNodes].some((n) => n === cartao)) ||
          // sem ignoreMutation do BlockNote vale o padrão do ProseMirror para bloco sem
          // conteúdo editável: ignora tudo menos a seleção (senão o bloco seria redesenhado a
          // cada mudança no DOM da imagem, e o menu do ⬇ se perdia)
          (r.ignoreMutation ? r.ignoreMutation(m) : m.type !== 'selection'),
        destroy: () => {
          img.removeEventListener('error', aoFalhar)
          r.destroy?.()
        }
      } as typeof r
    }
  }
}
