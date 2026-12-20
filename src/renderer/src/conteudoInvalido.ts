import { BlockNoteEditor, blockToNode } from '@blocknote/core'
import type { BlockNoteEditorOptions } from '@blocknote/core'
import type { Documento } from './salvamento'

/* =========================================================
   PÁGINA COM CONTEÚDO QUE O EDITOR NÃO ACEITA (1.3, rodada 1)
   Um bloco que o BlockNote não entende (tipo ou estilo desconhecido, conteúdo ou filhos
   malformados, bloco que nem é objeto...) fazia a criação do editor falhar, e o erro derrubava a
   tela inteira. Agora, quando a criação falha:
   - os blocos são testados um por um (com o schema do próprio editor); só os que não dá para
     mostrar ficam de fora, com um aviso na página, e o resto abre normalmente;
   - os que ficaram de fora são GUARDADOS como estavam, com o lugar deles (pai e vizinhos), e
     voltam para o mesmo lugar em toda gravação desta página: ficam no próprio arquivo da página,
     e não numa cópia ao lado, para o arquivo continuar sendo a única fonte (o backup, a
     restauração, mover blocos e uma versão futura que os entenda veem tudo junto) e para não
     haver um arquivo novo no cofre que o índice não conhece;
   - nada é gravado só por abrir: o arquivo só muda quando a pessoa edita (como sempre);
   - o registro de erros recebe só o tipo do problema e a quantidade, nunca o texto.
   Páginas boas não pagam nada: o teste bloco por bloco só roda depois de uma falha.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Record<string, unknown>

/** blocos seguidos que ficaram de fora, e onde estavam */
export interface Guardado {
  /** id do bloco pai (null: no primeiro nível) */
  pai: string | null
  /** id do bloco mostrado logo antes / logo depois deles (null: nenhum) */
  antes: string | null
  depois: string | null
  /** posição na lista original (se os vizinhos sumirem) */
  indice: number
  blocos: unknown[]
}

/** o que ficou de fora de cada página aberta (pelo id da página) */
const guardadosDaPagina = new Map<string, Guardado[]>()

export const guardadosDe = (pagina: string): Guardado[] | undefined => guardadosDaPagina.get(pagina)
export const quantosGuardados = (pagina: string): number =>
  (guardadosDaPagina.get(pagina) ?? []).reduce((n, g) => n + g.blocos.length, 0)

/** a página foi lida de novo do disco (ou excluída): esquece o que estava guardado */
export function esquecerGuardados(pagina: string): void {
  guardadosDaPagina.delete(pagina)
}

/* ---------- por que um bloco não entra (só o tipo do problema, para o registro) ---------- */

function motivo(b: unknown, editor: Editor): string {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'bloco que não é objeto'
  const bloco = b as Bloco
  const tipos = editor.schema.blockSchema as Record<string, { propSchema?: Record<string, any> }>
  const tipo = bloco.type ?? 'paragraph'
  if (typeof tipo !== 'string' || !tipos[tipo]) return 'tipo de bloco desconhecido'
  if (bloco.children !== undefined && !Array.isArray(bloco.children)) return 'filhos malformados'
  const estilos = editor.schema.styleSchema as Record<string, unknown>
  const conteudo = bloco.content
  const itens: unknown[] = []
  const juntar = (l: unknown): void => {
    if (!Array.isArray(l)) return
    for (const i of l) {
      itens.push(i)
      if (i && typeof i === 'object' && Array.isArray((i as Bloco).content))
        juntar((i as Bloco).content)
    }
  }
  juntar(conteudo)
  for (const i of itens)
    if (
      i &&
      typeof i === 'object' &&
      (i as Bloco).styles &&
      typeof (i as Bloco).styles === 'object'
    )
      for (const k of Object.keys((i as Bloco).styles as object))
        if (!estilos[k]) return 'estilo desconhecido'
  if (conteudo !== undefined && typeof conteudo !== 'string' && !Array.isArray(conteudo)) {
    if (!(conteudo && typeof conteudo === 'object' && (conteudo as Bloco).type === 'tableContent'))
      return 'conteúdo malformado'
    if (!Array.isArray((conteudo as Bloco).rows)) return 'tabela malformada'
  }
  if (itens.some((i) => typeof i !== 'string' && (!i || typeof i !== 'object')))
    return 'conteúdo malformado'
  const props = bloco.props
  if (props !== undefined && (typeof props !== 'object' || props === null || Array.isArray(props)))
    return 'prop inválida'
  for (const [k, v] of Object.entries((props as Bloco) ?? {})) {
    const def = tipos[tipo].propSchema?.[k]
    if (!def) continue
    if (def.values && !def.values.includes(v)) return 'prop inválida'
    if (def.default !== undefined && v !== undefined && typeof v !== typeof def.default)
      return 'prop inválida'
  }
  return 'conteúdo malformado'
}

/* ---------- separar ---------- */

let contador = 0
const novoId = (): string => `recuperado-${Date.now().toString(36)}-${(contador++).toString(36)}`

/** o bloco sozinho (sem os filhos) entra no editor? */
function blocoAceito(b: unknown, editor: Editor): boolean {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return false
  const bloco = b as Bloco
  if (bloco.children !== undefined && !Array.isArray(bloco.children)) return false
  try {
    blockToNode(
      { ...bloco, children: [] } as any,
      editor.pmSchema,
      editor.schema.styleSchema
    ).check()
    return true
  } catch {
    return false
  }
}

export interface Separacao {
  limpo: Documento
  guardados: Guardado[]
  /** quantos blocos por tipo de problema */
  tipos: Record<string, number>
}

/** testa os blocos um por um; os que não entram ficam de fora (com os filhos deles) */
export function separar(blocos: unknown[], editor: Editor): Separacao {
  const guardados: Guardado[] = []
  const tipos: Record<string, number> = {}
  const lista = (itens: unknown[], pai: string | null): Bloco[] => {
    const saida: Bloco[] = []
    let aberto: Guardado | null = null
    itens.forEach((b, indice) => {
      if (!blocoAceito(b, editor)) {
        const t = motivo(b, editor)
        tipos[t] = (tipos[t] ?? 0) + 1
        if (aberto) aberto.blocos.push(b)
        else {
          const anterior = saida[saida.length - 1]
          aberto = {
            pai,
            antes: (anterior?.id as string) ?? null,
            depois: null,
            indice,
            blocos: [b]
          }
          guardados.push(aberto)
        }
        return
      }
      const bloco = b as Bloco
      // sem id, o editor inventaria um e o lugar dos guardados não teria a quem se prender
      const id = typeof bloco.id === 'string' && bloco.id ? bloco.id : novoId()
      if (aberto) aberto.depois = id
      aberto = null
      const filhos = Array.isArray(bloco.children) ? lista(bloco.children, id) : []
      saida.push({ ...bloco, id, children: filhos })
    })
    return saida
  }
  const limpo = lista(blocos, null) as Documento
  return { limpo, guardados, tipos }
}

/* ---------- devolver ao gravar ---------- */

/** o documento a gravar: o do editor com os blocos guardados de volta no lugar deles. Não põe de
 *  novo o que já estiver lá (um documento lido do disco já os tem: mover blocos de uma página
 *  fechada, por exemplo). Nenhum bloco que o editor produz é igual a um guardado, porque estes
 *  nem entram no editor */
export function devolverGuardados(pagina: string, doc: Documento): Documento {
  const gs = guardadosDaPagina.get(pagina)
  if (!gs?.length) return doc
  const raiz = JSON.parse(JSON.stringify(doc)) as Bloco[]
  const jaTem = new Set<string>()
  const andar = (l: unknown[]): void => {
    for (const b of l) {
      jaTem.add(JSON.stringify(b))
      if (b && typeof b === 'object' && Array.isArray((b as Bloco).children))
        andar((b as Bloco).children as unknown[])
    }
  }
  andar(raiz)
  const achar = (l: Bloco[], id: string): Bloco | null => {
    for (const b of l) {
      if (b.id === id) return b
      const f = Array.isArray(b.children) ? achar(b.children as Bloco[], id) : null
      if (f) return f
    }
    return null
  }
  for (const g of gs) {
    const faltam = g.blocos.filter((b) => !jaTem.has(JSON.stringify(b)))
    if (!faltam.length) continue
    const pai = g.pai === null ? null : achar(raiz, g.pai)
    if (pai && !Array.isArray(pai.children)) pai.children = []
    const l = (pai ? pai.children : raiz) as unknown[]
    let pos: number
    const iAntes = g.antes ? l.findIndex((b) => (b as Bloco)?.id === g.antes) : -1
    const iDepois = g.depois ? l.findIndex((b) => (b as Bloco)?.id === g.depois) : -1
    if (g.pai !== null && !pai)
      pos = l.length // o pai sumiu: vão para o fim da página
    else if (iAntes >= 0) pos = iAntes + 1
    else if (iDepois >= 0) pos = iDepois
    else pos = Math.min(g.indice, l.length)
    l.splice(pos, 0, ...faltam)
  }
  return raiz as Documento
}

/* ---------- criar o editor sem derrubar a tela ---------- */

/** cria o editor da página. Se o conteúdo não entra, separa bloco por bloco (ver acima); se nem
 *  assim, abre vazio com TUDO guardado (a gravação devolve tudo). Página lida do disco:
 *  `doDisco` (o que estava guardado antes é esquecido e calculado de novo) */
export function criarEditor(
  pagina: string,
  opcoes: Partial<BlockNoteEditorOptions<any, any, any>>,
  inicial: Documento | undefined,
  doDisco: boolean
): Editor {
  try {
    const editor = BlockNoteEditor.create({ ...opcoes, initialContent: inicial }) as Editor
    if (doDisco) esquecerGuardados(pagina)
    return editor
  } catch (erro) {
    const teste = BlockNoteEditor.create({ ...opcoes, initialContent: undefined }) as Editor
    const sep = separar(inicial ?? [], teste)
    let editor: Editor
    let guardados = sep.guardados
    try {
      editor = BlockNoteEditor.create({
        ...opcoes,
        initialContent: sep.limpo.length ? sep.limpo : undefined
      }) as Editor
    } catch {
      // o teste bloco por bloco deixou passar algo: nada é mostrado e tudo fica guardado
      guardados = [
        { pai: null, antes: null, depois: null, indice: 0, blocos: [...(inicial ?? [])] }
      ]
      sep.tipos = { 'página inteira': (inicial ?? []).length }
      editor = teste
    }
    if (editor !== teste)
      try {
        teste._tiptapEditor.destroy()
      } catch {
        /* o editor de teste nunca foi mostrado: segue */
      }
    if (doDisco || guardados.length) esquecerGuardados(pagina)
    if (!guardados.length) return editor // nenhum bloco ruim (só faltavam ids, por exemplo)
    guardadosDaPagina.set(pagina, guardados)
    registrarProblema(sep.tipos, erro)
    return editor
  }
}

/** registro de erros: só o tipo do problema e a quantidade (nada do texto da página) */
function registrarProblema(tipos: Record<string, number>, erro: unknown): void {
  const total = Object.values(tipos).reduce((a, b) => a + b, 0)
  const lista = Object.entries(tipos)
    .map(([t, n]) => `${t}: ${n}`)
    .join(', ')
  try {
    window.api.registrarErroTela({
      tipo: 'erro',
      mensagem: `página com conteúdo que o editor não aceita: ${total} bloco(s) deixado(s) de fora e guardado(s) no arquivo (${lista})`,
      pilha: erro instanceof Error ? erro.stack?.slice(0, 3000) : undefined,
      onde: 'abrir página'
    })
  } catch {
    /* sem registro: segue */
  }
}
