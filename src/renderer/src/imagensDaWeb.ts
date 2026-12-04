import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { Node as NoPM } from 'prosemirror-model'
import { avisar, TEMPO_ERRO } from './moverBlocos'

/* =========================================================
   IMAGEM DA INTERNET VAI PARA O COFRE
   Imagem colada, arrastada ou inserida por link com endereço http/https: o processo principal
   baixa com o download seguro (download.ts) e grava no cofre; aqui a url do bloco é trocada
   por cofre://anexo/... Enquanto baixa, a imagem aparece pelo link. Se falhar, o link fica e
   aparece o aviso "Não deu para guardar a imagem no caderno: <motivo>".
   - Só imagens NOVAS: coladas/soltas (uiEvent "paste"/"drop") ou um bloco de imagem cuja url
     mudou (inserir por link, "Substituir"). Abrir página antiga, mover, duplicar, Desfazer e
     Refazer não baixam nada (páginas antigas: o ⬇ guarda no cofre, ver BotaoSalvarComo).
   - Desfazer: a troca da url NÃO entra no histórico (addToHistory: false). O Ctrl+Z do colar
     continua sendo um passo só e tira a imagem inteira (o passo do colar é "remapeado" pela
     troca, que não muda posições). O Refazer devolve o bloco como estava ao desfazer (já com o
     endereço do cofre); se voltar com o link, a troca já conhecida é refeita na hora, sem baixar.
   ========================================================= */

const EH_WEB = /^https?:\/\//i

/** links já guardados nesta sessão: link → cofre://anexo/... (refazer, colar de novo) */
const guardadas = new Map<string, string>()
/** downloads em andamento (o mesmo link colado duas vezes espera o mesmo) */
const emAndamento = new Map<string, Promise<string | null>>()

/** id do bloco → url, de todos os blocos de imagem do documento */
function imagensDo(doc: NoPM): Map<string, string> {
  const m = new Map<string, string>()
  doc.descendants((no) => {
    if (no.type.name !== 'blockContainer') return !no.isTextblock // não entra no texto
    const c = no.firstChild
    if (c?.type.name === 'image' && typeof no.attrs.id === 'string')
      m.set(no.attrs.id, typeof c.attrs.url === 'string' ? c.attrs.url : '')
    return true // filhos (blocos dentro de blocos)
  })
  return m
}

/** troca a url do bloco de imagem (só se ainda for `de`), fora do histórico do Desfazer */
export function trocarUrl(view: EditorView, id: string, de: string, para: string): boolean {
  if (view.isDestroyed) return false
  let pos = -1
  view.state.doc.descendants((no, p) => {
    if (pos >= 0) return false
    if (no.type.name === 'blockContainer' && no.attrs.id === id) {
      pos = p
      return false
    }
    return !no.isTextblock
  })
  const conteudo = pos >= 0 ? view.state.doc.nodeAt(pos + 1) : null
  if (!conteudo || conteudo.type.name !== 'image' || conteudo.attrs.url !== de) return false
  view.dispatch(view.state.tr.setNodeAttribute(pos + 1, 'url', para).setMeta('addToHistory', false))
  return true
}

/** baixa o link para o cofre (uma vez por link ao mesmo tempo). null = falhou (aviso já mostrado) */
export function guardarLink(url: string): Promise<string | null> {
  const ja = guardadas.get(url)
  if (ja) return Promise.resolve(ja)
  let p = emAndamento.get(url)
  if (!p) {
    p = window.api
      .guardarImagemDaWeb(url)
      .catch(() => ({ ok: false as const, motivo: 'falha inesperada' }))
      .then((r) => {
        if (r.ok) {
          guardadas.set(url, r.url)
          return r.url
        }
        avisar(
          { tipo: 'erro', texto: 'Não deu para guardar a imagem no caderno: ' + r.motivo },
          TEMPO_ERRO
        )
        return null
      })
      .finally(() => emAndamento.delete(url))
    emAndamento.set(url, p)
  }
  return p
}

function pluginImagensDaWeb(chaveHistorico: () => PluginKey | undefined): Plugin {
  // o que as transações de um mesmo dispatch fizeram (o view.update vem depois de todas elas,
  // inclusive as anexadas, como a que dá id aos blocos colados)
  let colouOuSoltou = false
  let historico = false
  const olhar = (trs: readonly Transaction[]): void => {
    const chave = chaveHistorico()
    for (const tr of trs) {
      if (!tr.docChanged) continue
      if (['paste', 'drop'].includes(tr.getMeta('uiEvent') as string)) colouOuSoltou = true
      if (chave && tr.getMeta(chave)) historico = true
    }
  }

  return new Plugin({
    key: new PluginKey('imagensDaWeb'),
    appendTransaction: (trs) => {
      olhar(trs)
      return null
    },
    view: () => ({
      update: (view: EditorView, antes: EditorState) => {
        const colou = colouOuSoltou
        const desfeito = historico
        colouOuSoltou = historico = false
        if (antes.doc === view.state.doc) return
        const velhas = imagensDo(antes.doc)
        for (const [id, url] of imagensDo(view.state.doc)) {
          if (!EH_WEB.test(url) || velhas.get(id) === url) continue
          const conhecida = guardadas.get(url)
          if (conhecida) {
            // já guardado nesta sessão (refazer, colar de novo): troca sem baixar
            window.setTimeout(() => trocarUrl(view, id, url, conhecida), 0)
            continue
          }
          if (desfeito) continue // Desfazer/Refazer não baixa nada
          const urlMudou = velhas.has(id) // inserir por link, "Substituir"
          if (!colou && !urlMudou) continue // mover, duplicar, página antiga
          void guardarLink(url).then((novo) => {
            if (novo) trocarUrl(view, id, url, novo)
          })
        }
      }
    })
  })
}

export const imagensDaWeb = createExtension(({ editor }) => ({
  key: 'imagensDaWeb',
  prosemirrorPlugins: [
    pluginImagensDaWeb(
      () =>
        (editor.getExtension('history') as unknown as { prosemirrorPlugins?: Plugin[] } | undefined)
          ?.prosemirrorPlugins?.[0]?.spec.key
    )
  ]
}))
