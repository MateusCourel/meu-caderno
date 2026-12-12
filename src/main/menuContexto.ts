import { app, clipboard, Menu } from 'electron'
import type {
  BrowserWindow,
  ContextMenuParams,
  MenuItemConstructorOptions,
  Session,
  WebContents
} from 'electron'
import { abrirNoNavegador, linkExterno, ouvir } from './seguranca'

/* =========================================================
   MENU DO BOTÃO DIREITO (evento 'context-menu' da janela principal)
   - palavra sublinhada pelo corretor: até 5 sugestões (trocam a palavra), "Nenhuma sugestão"
     (desativado) e "Adicionar ao dicionário"
   - link: "Abrir link" (só http, https e mailto, no navegador: o mesmo caminho seguro da janela)
     e "Copiar endereço do link"
   - imagem do cofre: "Salvar imagem como…" (o mesmo fluxo do botão ⬇) e "Copiar imagem"
   - texto editável: Desfazer, Refazer | Recortar, Copiar, Colar, Colar sem formatação |
     Selecionar tudo. No editor de blocos, Desfazer/Refazer vão para a interface e usam o mesmo
     histórico dos botões ↶ ↷ e do Ctrl+Z (o desfazer nativo do Chromium não conhece o histórico
     do editor); nos outros campos (título, buscas) são os do próprio campo
   - texto selecionado que não é editável: Copiar e Selecionar tudo
   - nunca "Inspecionar elemento"
   CORRETOR: no Windows o Electron usa o corretor do próprio Windows (nada é baixado). O idioma
   fica em português do Brasil, e o endereço de download de dicionários (Hunspell, só usado
   para idiomas que o Windows não tem) aponta para um lugar que não existe: o app nunca baixa
   dicionários da internet.
   ========================================================= */

/** SÓ PARA OS TESTES (fora do app empacotado): o modelo do último menu montado fica em
 *  globalThis.__menuTeste (rótulos, ordem, ativo/desativado), com `clicar(rotulo)` para acionar
 *  um item. Com MEU_CADERNO_TESTE_MENU, o menu não aparece na tela e "Adicionar ao dicionário"
 *  só anota a palavra (nada é gravado no dicionário do Windows). No app empacotado nunca vale. */
const TESTE = !app.isPackaged
const TESTE_SEM_MENU = TESTE && !!process.env.MEU_CADERNO_TESTE_MENU

interface ItemDoModelo {
  rotulo: string
  ativo: boolean
  separador?: true
}
interface MenuTeste {
  /** MEU_CADERNO_TESTE_MENU ligado: o menu não aparece e o dicionário do Windows não é tocado */
  semMenu: boolean
  ultimo: ItemDoModelo[] | null
  vezes: number
  dicionario: string[]
  clicar: (rotulo: string) => boolean
}
const menuTeste: MenuTeste | null = TESTE
  ? { semMenu: TESTE_SEM_MENU, ultimo: null, vezes: 0, dicionario: [], clicar: () => false }
  : null
if (menuTeste) (globalThis as { __menuTeste?: MenuTeste }).__menuTeste = menuTeste

/* ---------- o que a interface sabe do lugar clicado (editor de blocos, histórico) ---------- */
interface EstadoDaTela {
  /** o clique foi no editor de blocos da página aberta */
  noEditor: boolean
  podeDesfazer: boolean
  podeRefazer: boolean
}
const ESPERA_TELA = 400 // ms; sem resposta, o menu sai com o que o Chromium informou
let pedido = 0
const esperando = new Map<number, (e: EstadoDaTela | null) => void>()
let ouvindo = false

function perguntarTela(wc: WebContents): Promise<EstadoDaTela | null> {
  const n = ++pedido
  return new Promise((ok) => {
    const t = setTimeout(() => {
      esperando.delete(n)
      ok(null)
    }, ESPERA_TELA)
    esperando.set(n, (e) => {
      clearTimeout(t)
      esperando.delete(n)
      ok(e)
    })
    wc.send('menu:perguntar', n)
  })
}

/* ---------- montar o menu ---------- */
const separador: MenuItemConstructorOptions = { type: 'separator' }

function montarItens(
  wc: WebContents,
  p: ContextMenuParams,
  tela: EstadoDaTela | null
): MenuItemConstructorOptions[] {
  const itens: MenuItemConstructorOptions[] = []
  const grupo = (lista: MenuItemConstructorOptions[]): void => {
    if (!lista.length) return
    if (itens.length) itens.push(separador)
    itens.push(...lista)
  }
  const f = p.editFlags

  // 1. palavra errada (só em texto editável)
  if (p.isEditable && p.misspelledWord) {
    const sugestoes = p.dictionarySuggestions.slice(0, 5)
    const palavra = p.misspelledWord
    grupo([
      ...(sugestoes.length
        ? sugestoes.map((s) => ({ label: s, click: () => wc.replaceMisspelling(s) }))
        : [{ label: 'Nenhuma sugestão', enabled: false }]),
      { label: 'Adicionar ao dicionário', click: () => adicionarAoDicionario(wc.session, palavra) }
    ])
  }

  // 2. link
  if (p.linkURL) {
    const url = p.linkURL
    const email = url.toLowerCase().startsWith('mailto:')
    grupo([
      { label: 'Abrir link', enabled: linkExterno(url), click: () => abrirNoNavegador(url) },
      {
        label: email ? 'Copiar endereço de e-mail' : 'Copiar endereço do link',
        click: () => clipboard.writeText(email ? url.slice(7).split('?')[0] : url)
      }
    ])
  }

  // 3. imagem (Salvar como… só para as do cofre, pelo mesmo fluxo do botão ⬇)
  if (p.mediaType === 'image' && p.srcURL) {
    const src = p.srcURL
    const x = p.x
    const y = p.y
    grupo([
      ...(src.startsWith('cofre://anexo/')
        ? [{ label: 'Salvar imagem como…', click: () => wc.send('menu:acao', 'salvarImagem', src) }]
        : []),
      { label: 'Copiar imagem', enabled: p.hasImageContents, click: () => wc.copyImageAt(x, y) }
    ])
  }

  // 4. edição
  if (p.isEditable) {
    const noEditor = !!tela?.noEditor
    grupo([
      noEditor
        ? {
            label: 'Desfazer',
            enabled: !!tela?.podeDesfazer,
            click: () => wc.send('menu:acao', 'desfazer')
          }
        : { label: 'Desfazer', role: 'undo', enabled: f.canUndo },
      noEditor
        ? {
            label: 'Refazer',
            enabled: !!tela?.podeRefazer,
            click: () => wc.send('menu:acao', 'refazer')
          }
        : { label: 'Refazer', role: 'redo', enabled: f.canRedo }
    ])
    grupo([
      { label: 'Recortar', role: 'cut', enabled: f.canCut },
      { label: 'Copiar', role: 'copy', enabled: f.canCopy },
      { label: 'Colar', role: 'paste', enabled: f.canPaste },
      { label: 'Colar sem formatação', role: 'pasteAndMatchStyle', enabled: f.canPaste }
    ])
    grupo([{ label: 'Selecionar tudo', role: 'selectAll', enabled: f.canSelectAll }])
  } else if (p.selectionText.trim()) {
    grupo([
      { label: 'Copiar', role: 'copy', enabled: f.canCopy },
      { label: 'Selecionar tudo', role: 'selectAll', enabled: f.canSelectAll }
    ])
  }
  return itens
}

function adicionarAoDicionario(sessao: Session, palavra: string): void {
  if (TESTE_SEM_MENU && menuTeste) {
    menuTeste.dicionario.push(palavra) // teste: só anota, o dicionário do Windows fica igual
    return
  }
  sessao.addWordToSpellCheckerDictionary(palavra)
}

/** guarda o modelo para os testes (fora do app empacotado) */
function anotarParaTeste(itens: MenuItemConstructorOptions[]): void {
  if (!menuTeste) return
  menuTeste.vezes++
  menuTeste.ultimo = itens.map((i) =>
    i.type === 'separator'
      ? { rotulo: '—', ativo: false, separador: true }
      : { rotulo: String(i.label ?? ''), ativo: i.enabled !== false }
  )
  menuTeste.clicar = (rotulo) => {
    const item = itens.find((i) => i.label === rotulo)
    if (!item || item.enabled === false || !item.click) return false // roles (área de transferência): nunca pelo teste
    ;(item.click as () => void)()
    return true
  }
}

/* ---------- corretor ortográfico ---------- */
export function configurarCorretor(sessao: Session): void {
  // nunca baixa dicionários (o Windows já tem o corretor; o Hunspell não é usado)
  sessao.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/dicionarios-desligados/')
  sessao.on('spellcheck-dictionary-download-begin', (_e, idioma) =>
    console.warn('[corretor] tentativa de baixar dicionário recusada:', idioma)
  )
  try {
    if (sessao.availableSpellCheckerLanguages.includes('pt-BR'))
      sessao.setSpellCheckerLanguages(['pt-BR'])
    else console.warn('[corretor] português do Brasil não está disponível no Windows')
  } catch (e) {
    console.warn('[corretor] não deu para escolher o idioma:', (e as Error).message)
  }
  sessao.setSpellCheckerEnabled(true)
}

/* ---------- ligar na janela ---------- */
export function instalarMenuContexto(win: BrowserWindow): void {
  if (!ouvindo) {
    ouvindo = true
    ouvir('menu:estado', (_e, n, estado) => {
      if (typeof n !== 'number') return
      const e = (estado ?? {}) as Partial<EstadoDaTela>
      esperando.get(n)?.({
        noEditor: e.noEditor === true,
        podeDesfazer: e.podeDesfazer === true,
        podeRefazer: e.podeRefazer === true
      })
    })
  }
  const wc = win.webContents
  wc.on('context-menu', (_e, params) => {
    void (async () => {
      const tela = params.isEditable ? await perguntarTela(wc) : null
      if (win.isDestroyed()) return
      const itens = montarItens(wc, params, tela)
      anotarParaTeste(itens)
      if (!itens.length || TESTE_SEM_MENU) return
      Menu.buildFromTemplate(itens).popup({ window: win })
    })()
  })
}
