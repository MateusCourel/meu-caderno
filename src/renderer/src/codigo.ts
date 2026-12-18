import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
  defaultStyleSpecs
} from '@blocknote/core'
import type { BlockNoteEditor } from '@blocknote/core'
import { codeBlockOptions, syntaxHighlighter } from '@blocknote/code-block'
import { abrirMenuLinguagem, fecharMenuLinguagem } from './menuLinguagem'
import { blocoDivisor } from './divisor'
import { criarBlocoDestaque } from './destaque'
import { criarBlocoPagina } from './pagina'
import { blocoImagem } from './imagemIndisponivel'
import { estiloFundo } from './coresFundo'
import type { OpcaoLinguagem } from './menuLinguagem'

/* =========================================================
   BLOCO DE CÓDIGO COM CORES (pacote oficial @blocknote/code-block)
   - Só uma lista curta de linguagens no seletor (as gramáticas são
     carregadas sob demanda, só quando um bloco daquela linguagem aparece)
   - Padrão: Texto (sem cores)
   ========================================================= */

/* ordem do seletor; os ids são os do pacote oficial */
const ORDEM = [
  'text',
  'python',
  'javascript',
  'typescript',
  'html',
  'css',
  'json',
  'shellscript',
  'sql',
  'java',
  'c',
  'cpp',
  'csharp'
] as const

const NOMES: Record<string, string> = { text: 'Texto', shellscript: 'Bash' }

/* o pacote oficial não tem PowerShell: esses nomes viram "Texto" (sem cores) */
const EXTRAS_TEXTO = ['plaintext', 'plain text', 'powershell', 'pwsh', 'ps1', 'ps']

const oficiais: Record<string, { name: string; aliases?: string[] }> =
  codeBlockOptions.supportedLanguages

export const linguagens: Record<string, { name: string; aliases: string[] }> = Object.fromEntries(
  ORDEM.map((id) => [
    id,
    {
      name: NOMES[id] ?? oficiais[id].name,
      aliases: [...(oficiais[id].aliases ?? []), ...(id === 'text' ? EXTRAS_TEXTO : [])]
    }
  ])
)

/** id da lista acima para um nome/apelido qualquer ("py" → "python"); desconhecido → "text" */
export function idLinguagem(nome: unknown): string {
  const n = typeof nome === 'string' ? nome.trim().toLowerCase() : ''
  if (!n) return 'text'
  for (const [id, l] of Object.entries(linguagens)) if (id === n || l.aliases.includes(n)) return id
  return 'text'
}

/* opções do menu de linguagem, na ordem do seletor */
const opcoesMenu: OpcaoLinguagem[] = Object.entries(linguagens).map(([id, l]) => ({
  id,
  nome: l.name,
  apelidos: l.aliases
}))

/* Não passamos a lista de linguagens ao BlockNote: assim ele NÃO cria o <select> nativo dele.
   Esse <select> não abria dentro do editor — o ProseMirror trata o mousedown do bloco
   (o node view não tinha stopEvent) e cancela o clique antes de a lista nativa abrir.
   No lugar dele usamos um menu próprio (menuLinguagem.ts). Blocos vindos de Markdown,
   do Notion ou do assistente guardam o nome da linguagem como veio ("py", "rust"...):
   para mostrar e colorir usamos sempre o id da lista (idLinguagem); o dado salvo não muda. */
const base = createCodeBlockSpec({ defaultLanguage: 'text' })

/* Remove a regra de digitação ``` + espaço (que criava bloco de código). O bloco continua
   no menu "/"; colar/importar Markdown com ``` continua virando bloco de código. */
for (const ext of base.extensions ?? []) {
  const obj: unknown = typeof ext === 'function' ? (ext as () => unknown)() : ext
  const regras = obj as { inputRules?: { find: RegExp }[] } | null
  if (regras?.inputRules)
    regras.inputRules = regras.inputRules.filter((r) => !String(r.find).includes('```'))
}

/* No Windows, Ctrl+Alt = AltGr. No teclado ABNT2, AltGr+C digita "₢", AltGr+Q digita "/"
   (o jeito de digitar "/" em notebooks), AltGr+1/2/3 digitam ¹²³ etc. Por isso tiramos TODOS os
   atalhos Ctrl+Alt dos blocos do BlockNote: Ctrl+Alt+0 (parágrafo), Ctrl+Alt+1 a 6 (títulos),
   Ctrl+Alt+Q (citação) e Ctrl+Alt+C (código). Os outros atalhos (Tab, Enter, Ctrl+Shift+7/8/9
   das listas...) e o Markdown (#, ##, ###, >, ```) continuam. */
export const PREFIXO_ATALHO_REMOVIDO = 'Mod-Alt-'
function removerAtalhosCtrlAlt(specs: Record<string, { extensions?: unknown[] }>): void {
  for (const spec of Object.values(specs)) {
    for (const ext of spec.extensions ?? []) {
      // as extensões de teclado dos blocos são fábricas que devolvem sempre o mesmo objeto
      const obj: unknown = typeof ext === 'function' ? (ext as () => unknown)() : ext
      const atalhos = (obj as { keyboardShortcuts?: Record<string, unknown> } | null)
        ?.keyboardShortcuts
      if (!atalhos) continue
      for (const tecla of Object.keys(atalhos))
        if (tecla.startsWith(PREFIXO_ATALHO_REMOVIDO)) delete atalhos[tecla]
    }
  }
}

/* botão "Copiar" no canto do bloco: copia o texto atual e mostra "Copiado ✓" por 2 s */
function criarBotaoCopiar(texto: () => string): { dom: HTMLButtonElement; destroy: () => void } {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'codigo-copiar'
  b.textContent = 'Copiar'
  b.title = 'Copiar código'
  let timer: number | undefined
  // não deixa o clique mexer na seleção do editor
  const segurar = (e: MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
  }
  const clicar = async (e: MouseEvent): Promise<void> => {
    segurar(e)
    try {
      await navigator.clipboard.writeText(texto())
      b.textContent = 'Copiado ✓'
    } catch {
      b.textContent = 'Não consegui copiar'
    }
    b.classList.add('copiado')
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      b.textContent = 'Copiar'
      b.classList.remove('copiado')
    }, 2000)
  }
  const aoClicar = (e: MouseEvent): void => void clicar(e)
  b.addEventListener('mousedown', segurar)
  b.addEventListener('click', aoClicar)
  return {
    dom: b,
    destroy: () => {
      window.clearTimeout(timer)
      b.removeEventListener('mousedown', segurar)
      b.removeEventListener('click', aoClicar)
    }
  }
}

/* botão com o nome da linguagem: abre o menu de linguagem */
function criarBotaoLinguagem(
  idBloco: string,
  linguagem: unknown,
  editor: BlockNoteEditor<any, any, any> // eslint-disable-line @typescript-eslint/no-explicit-any
): { dom: HTMLButtonElement; destroy: () => void } {
  const atual = idLinguagem(linguagem)
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'codigo-linguagem'
  b.textContent = linguagens[atual].name
  b.title = 'Escolher linguagem'
  b.setAttribute('aria-haspopup', 'listbox')
  b.setAttribute('aria-expanded', 'false')
  b.disabled = !editor.isEditable
  let aberto = false
  // não deixa o clique mexer na seleção/cursor do editor
  const segurar = (e: MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
  }
  const clicar = (e: MouseEvent): void => {
    segurar(e)
    if (!editor.isEditable) return
    if (aberto) {
      fecharMenuLinguagem() // segundo clique no botão fecha
      editor.focus()
      return
    }
    aberto = true
    abrirMenuLinguagem({
      ancora: b,
      opcoes: opcoesMenu,
      atual,
      escolher: (id) => editor.updateBlock(idBloco, { props: { language: id } }),
      aoFechar: (devolverFoco) => {
        aberto = false
        if (devolverFoco) editor.focus() // volta o cursor para onde estava
      }
    })
  }
  b.addEventListener('mousedown', segurar)
  b.addEventListener('click', clicar)
  return {
    dom: b,
    destroy: () => {
      if (aberto) fecharMenuLinguagem() // o bloco foi redesenhado/removido com o menu aberto
      b.removeEventListener('mousedown', segurar)
      b.removeEventListener('click', clicar)
    }
  }
}

type Render = NonNullable<typeof base.implementation.render>
const renderOriginal = base.implementation.render as Render // o bloco de código sempre tem render
const highlightOriginal = base.implementation.meta?.highlight

const blocoCodigo: typeof base = {
  ...base,
  implementation: {
    ...base.implementation,
    meta: {
      ...base.implementation.meta,
      highlight: (b) => (highlightOriginal ? idLinguagem(highlightOriginal(b)) : undefined)
    },
    // function (não arrow) para repassar o "this" que o BlockNote usa por dentro
    render: function (this: ThisParameterType<Render>, bloco, editor) {
      const r = renderOriginal.call(this, bloco, editor)
      const codigo = r.contentDOM
      if (!(r.dom instanceof HTMLElement) || !codigo) return r

      // barrinha do canto superior direito: [linguagem ▾] [Copiar]
      const acoes = document.createElement('div')
      acoes.className = 'codigo-acoes'
      acoes.contentEditable = 'false'
      const linguagem = criarBotaoLinguagem(bloco.id, bloco.props.language, editor)
      const copiar = criarBotaoCopiar(() => codigo.textContent ?? '')
      acoes.append(linguagem.dom, copiar.dom)
      r.dom.prepend(acoes)

      const naBarra = (alvo: EventTarget | Node | null): boolean =>
        alvo instanceof Node && acoes.contains(alvo)
      return {
        ...r,
        // o ProseMirror ignora cliques/teclas na barrinha (era isso que travava o <select>)
        stopEvent: (e: Event) => naBarra(e.target),
        // trocar o texto dos botões ("Copiado ✓") não pode fazer o ProseMirror redesenhar o bloco
        ignoreMutation: (m) => naBarra(m.target) || (r.ignoreMutation?.(m) ?? false),
        destroy: () => {
          linguagem.destroy()
          copiar.destroy()
          r.destroy?.()
        }
      }
    }
  }
}

const blocos = {
  ...defaultBlockSpecs,
  codeBlock: blocoCodigo,
  image: blocoImagem, // imagem que não carrega vira um cartão (imagemIndisponivel.ts)
  divider: blocoDivisor, // "---" só vira divisor numa linha vazia (divisor.ts)
  callout: criarBlocoDestaque(), // Destaque (callout do Notion), destaque.tsx
  pagina: criarBlocoPagina() // Página (subpágina), pagina.ts
}
removerAtalhosCtrlAlt(blocos)

/* schema do editor: blocos padrão + bloco de código com cores + Destaque + Página, sem atalhos
   Ctrl+Alt. Só ACRESCENTA tipos: páginas antigas (sem "callout"/"pagina") abrem iguais. */
export const schema = BlockNoteSchema.create({
  blockSpecs: blocos,
  // fundo forte do texto fora do editor (coresFundo.ts); no editor, igual ao do BlockNote
  styleSpecs: { ...defaultStyleSpecs, backgroundColor: estiloFundo }
})

/* itens do menu "/" que mostravam a dica de um atalho Ctrl+Alt (agora desativado) */
export const ITENS_SEM_DICA = new Set([
  'paragraph',
  'heading',
  'heading_2',
  'heading_3',
  'heading_4',
  'heading_5',
  'heading_6',
  'code_block'
])

/* extensão que pinta o código (temas github claro/escuro, seguem o tema do app) */
export const extensoesCodigo = [syntaxHighlighter]
