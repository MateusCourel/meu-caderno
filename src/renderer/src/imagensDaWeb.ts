import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { Node as NoPM } from 'prosemirror-model'
import { avisar, TEMPO_ERRO } from './moverBlocos'
import { enviarArquivo } from './anexos'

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
   - "Copiar imagem" do navegador põe no colar o HTML (<img src="https://...">) E o arquivo da
     imagem. O BlockNote cola o HTML (o link); o original vem pelo download do link (GIF
     continua animado). Se o download falhar (403 de site que bloqueia, sem internet...) e o
     arquivo veio junto, guarda os bytes desse arquivo (enviarArquivo, como um upload) e NÃO
     avisa. O arquivo só é usado se casar sem dúvida: UM link de imagem no HTML e UM arquivo
     de imagem no colar. Ele fica só na memória até o resultado do download.
   ========================================================= */

const EH_WEB = /^https?:\/\//i

/** links já guardados nesta sessão: link → cofre://anexo/... (refazer, colar de novo) */
const guardadas = new Map<string, string>()
/** downloads em andamento (o mesmo link colado duas vezes espera o mesmo) */
const emAndamento = new Map<string, Promise<string | null>>()

/* ---------- o que veio no colar ---------- */
export interface Colagem {
  /** o colar tem text/html */
  html: boolean
  /** links http/https das imagens do HTML, sem repetir */
  links: string[]
  /** o HTML é só UMA imagem (sem texto, sem outras imagens) */
  soUmaImagem: boolean
  /** todos os arquivos do colar e só os de imagem */
  arquivos: File[]
  imagens: File[]
}

const normalizar = (url: string): string => {
  try {
    return new URL(url).href
  } catch {
    return url
  }
}

export function lerColagem(dados: DataTransfer): Colagem {
  const arquivos = Array.from(dados.items ?? [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.getAsFile())
    .filter((f): f is File => !!f)
  const imagens = arquivos.filter((f) => f.type.startsWith('image/'))
  const texto = dados.types.includes('text/html') ? dados.getData('text/html') : ''
  if (!texto) return { html: false, links: [], soUmaImagem: false, arquivos, imagens }
  const doc = new DOMParser().parseFromString(texto, 'text/html')
  const imgs = Array.from(doc.querySelectorAll('img'))
  const links = [
    ...new Set(
      imgs
        .map((i) => i.getAttribute('src') ?? '')
        .filter((u) => EH_WEB.test(u))
        .map(normalizar)
    )
  ]
  const soUmaImagem =
    imgs.length === 1 &&
    !(doc.body?.textContent ?? '').trim() &&
    !doc.querySelector('video, audio, iframe, object, embed, table')
  return { html: true, links, soUmaImagem, arquivos, imagens }
}

/* ---------- arquivo do colar, para quando o download do link falhar ---------- */
/** link (normalizado) → arquivo que veio junto no mesmo colar. Só na memória: sai no
 *  resultado do download (deu certo ou não) ou, se o link nunca for baixado, em 2 minutos */
const alternativas = new Map<string, { arquivo: File; ate: number }>()
const VALIDADE_ALTERNATIVA = 120_000
let faxina: number | undefined

export function registrarAlternativa(url: string, arquivo: File): void {
  alternativas.set(normalizar(url), { arquivo, ate: Date.now() + VALIDADE_ALTERNATIVA })
  if (faxina === undefined) faxina = window.setInterval(limparAlternativas, 30_000)
}

function limparAlternativas(): void {
  if (emAndamento.size) return // espera os downloads terminarem
  for (const [url, a] of alternativas) if (a.ate < Date.now()) alternativas.delete(url)
  if (!alternativas.size) {
    window.clearInterval(faxina)
    faxina = undefined
  }
}

function tirarAlternativa(url: string): File | undefined {
  const k = normalizar(url)
  const a = alternativas.get(k)
  alternativas.delete(k)
  return a?.arquivo
}

/** colar no editor: o arquivo vai junto com o link se casar sem dúvida (UM link de imagem no
 *  HTML e UM arquivo, de imagem). Várias imagens ou vários arquivos: cada uma tenta o link */
function lembrarArquivoDoColar(dados: DataTransfer): void {
  const c = lerColagem(dados)
  if (c.links.length === 1 && c.arquivos.length === 1 && c.imagens.length === 1)
    registrarAlternativa(c.links[0], c.imagens[0])
}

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

/** baixa o link para o cofre (uma vez por link ao mesmo tempo). Se falhar e o arquivo da
 *  imagem veio junto no colar, guarda esse arquivo (sem aviso). null = falhou (aviso mostrado) */
export function guardarLink(url: string): Promise<string | null> {
  const ja = guardadas.get(url)
  if (ja) {
    tirarAlternativa(url)
    return Promise.resolve(ja)
  }
  let p = emAndamento.get(url)
  if (!p) {
    p = window.api
      .guardarImagemDaWeb(url)
      .catch(() => ({ ok: false as const, motivo: 'falha inesperada' }))
      .then(async (r) => {
        // o arquivo do colar só fica na memória até aqui
        const alternativa = tirarAlternativa(url)
        if (r.ok) {
          guardadas.set(url, r.url)
          return r.url
        }
        if (alternativa) {
          try {
            // os bytes que vieram no colar, como um upload (mesmas conferências)
            return await enviarArquivo(alternativa)
          } catch {
            // não deu também: cai no aviso abaixo
          }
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
    view: (v) => {
      // colar no editor: guarda o arquivo da imagem para o caso de o link falhar (antes do
      // BlockNote tratar o colar)
      const aoColar = (e: ClipboardEvent): void => {
        if (!e.clipboardData || !(e.target instanceof Node) || !v.dom.contains(e.target)) return
        lembrarArquivoDoColar(e.clipboardData)
      }
      document.addEventListener('paste', aoColar, true)
      return {
        destroy: () => document.removeEventListener('paste', aoColar, true),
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
      }
    }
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
