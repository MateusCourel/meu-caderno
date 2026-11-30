import { useEffect, useMemo, useState } from 'react'
import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { editorHasBlockWithType } from '@blocknote/core'
import { SideMenuExtension } from '@blocknote/core/extensions'
import {
  BlockColorsItem,
  blockTypeSelectItems,
  useBlockNoteEditor,
  useComponentsContext,
  useExtensionState,
  usePortalElement
} from '@blocknote/react'
import { Menu } from '@mantine/core'
import { acaoConverterEmCodigo, textoDoBloco } from './converterEmCodigo'
import { blocosAlvo, duplicarBlocos, textoParaCopiar } from './acoesBloco'
import { pedirMoverPara } from './moverBlocos'
import {
  blocosSelecionados,
  copiarBlocos,
  focarDepoisDoMenu,
  recortarBlocos,
  selecionarBlocos
} from './selecaoBlocos'

/* =========================================================
   MENU DOS 6 PONTINHOS (⠿) — estilo Notion
   Pesquisar ações… · Transformar em ▸ · Duplicar · Mover para… · Copiar bloco · Recortar ·
   Copiar texto · Cores · Excluir
   - Ao abrir, o bloco (com os filhos) fica selecionado como bloco (selecaoBlocos.ts).
     Se o ⠿ for de um dos blocos já selecionados, a ação vale para todos eles.
   - Os atalhos (Ctrl+C, Ctrl+X, Ctrl+D, Del) são tratados em selecaoBlocos.ts.
   - Cada ação é UMA transação do editor = um passo no Ctrl+Z.
   - O arrastar continua no botão ⠿ do BlockNote (só trocamos o menu).
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/* ---------- opções de "Transformar em" ---------- */

interface Opcao {
  nome: string
  type: string
  props?: Record<string, boolean | number | string>
  /** título expansível: mantém o nível do título atual (2 → expansível 2) */
  manterNivel?: boolean
}

const OPCOES: Opcao[] = [
  { nome: 'Texto', type: 'paragraph' },
  { nome: 'Título 1', type: 'heading', props: { level: 1, isToggleable: false } },
  { nome: 'Título 2', type: 'heading', props: { level: 2, isToggleable: false } },
  { nome: 'Título 3', type: 'heading', props: { level: 3, isToggleable: false } },
  { nome: 'Título expansível', type: 'heading', props: { isToggleable: true }, manterNivel: true },
  { nome: 'Lista com marcadores', type: 'bulletListItem' },
  { nome: 'Lista numerada', type: 'numberedListItem' },
  { nome: 'Lista de tarefas', type: 'checkListItem' },
  { nome: 'Lista expansível', type: 'toggleListItem' },
  { nome: 'Citação', type: 'quote' }
]

function opcaoAtual(o: Opcao, b: Bloco): boolean {
  return b.type === o.type && Object.entries(o.props ?? {}).every(([k, v]) => b.props[k] === v)
}

/** troca o tipo dos blocos; saindo de um bloco de código, as linhas viram quebras de linha */
function transformar(editor: Editor, blocos: Bloco[], o: Opcao): void {
  editor.focus()
  editor.transact(() => {
    for (const b of blocos) {
      if (textoDoBloco(b) === null) continue // imagem, tabela, divisor... ficam como estão
      const props: Record<string, unknown> = { ...o.props }
      if (o.manterNivel) {
        const nivel = b.type === 'heading' ? Number(b.props.level) : 1
        props.level = nivel >= 1 && nivel <= 3 ? nivel : 1 // expansível só vai até o nível 3
      }
      const mudanca: Record<string, unknown> = { type: o.type, props }
      if (b.type === 'codeBlock') mudanca.content = textoDoBloco(b) ?? ''
      editor.updateBlock(b, mudanca as PartialBlock<any, any, any>)
    }
  })
}

/** blocos em que as ações valem: os selecionados como bloco, se o ⠿ for de um deles;
 *  senão a seleção de texto (se incluir o bloco do ⠿); senão só ele */
function alvosDoMenu(editor: Editor, bloco: Bloco): Bloco[] {
  const emBloco = blocosSelecionados(editor)
  return emBloco.some((b) => b.id === bloco.id) ? emBloco : blocosAlvo(editor, bloco)
}

/** "Título 1" e "titulo 1" casam; ignora acentos e maiúsculas */
function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

/* ---------- ícones (traço simples, seguem a cor do texto) ---------- */

function Icone({ d, size = 16 }: { d: string; size?: number }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}
const ICONES = {
  transformar: 'M4 9h13l-4-4M20 15H7l4 4',
  duplicar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  moverPara: 'M5 12h14M13 6l6 6-6 6',
  copiarBloco: 'M8 8h12v12H8zM4 16V4h12',
  recortar:
    'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
  copiar: 'M8 4h8v3H8zM16 5h3v16H5V5h3M9 12h6M9 16h4',
  cores:
    'M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-1.5 1-2 2.2-2H18a3 3 0 0 0 3-3c0-5-4-8.5-9-8.5zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01',
  excluir: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  codigo: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16'
}

/** texto do item + atalho (ou grupo) à direita, como no Notion */
function Rotulo({ texto, atalho }: { texto: string; atalho?: string }): React.JSX.Element {
  return (
    <span className="menu-bloco-rotulo">
      <span>{texto}</span>
      {atalho && <span className="menu-bloco-atalho">{atalho}</span>}
    </span>
  )
}

/** substitui o DragHandleMenu padrão do BlockNote.
 *  O conteúdo só existe com o menu aberto (o Mantine desmonta o menu fechado). */
export default function MenuBloco(): React.JSX.Element | null {
  const Componentes = useComponentsContext()!
  const editor = useBlockNoteEditor<any, any, any>()
  const bloco = useExtensionState(SideMenuExtension, { editor, selector: (s) => s?.block })
  if (!bloco) return null
  const M = Componentes.Generic.Menu
  return (
    <M.Dropdown className="bn-menu-dropdown bn-drag-handle-menu menu-bloco">
      <ConteudoMenu bloco={bloco} />
    </M.Dropdown>
  )
}

/** uma ação do menu (usada na lista normal e no resultado da pesquisa) */
interface Acao {
  chave: string
  nome: string
  /** palavras extras para a pesquisa */
  busca?: string
  /** à direita: atalho ou o grupo ("Transformar em") */
  dica?: string
  icone: React.ReactNode
  classe?: string
  checked?: boolean
  disabled?: boolean
  executar: () => void
}

function ConteudoMenu({ bloco }: { bloco: Bloco }): React.JSX.Element {
  const Componentes = useComponentsContext()!
  const editor = useBlockNoteEditor<any, any, any>()
  const portal = usePortalElement()
  const [busca, setBusca] = useState('')
  const idBloco = bloco.id

  // ao abrir: seleciona o(s) bloco(s) como bloco; ao fechar: o foco volta ao editor
  useEffect(() => {
    const b = editor.getBlock(idBloco)
    if (b) selecionarBlocos(editor, alvosDoMenu(editor, b))
    return () => focarDepoisDoMenu(editor)
  }, [editor, idBloco])

  // tipos que existem no schema, com o ícone que o BlockNote usa no menu de tipo
  const opcoes = useMemo(() => {
    const padrao = blockTypeSelectItems(editor)
    return OPCOES.filter((o) =>
      editorHasBlockWithType(
        editor,
        o.type,
        Object.fromEntries(
          Object.entries(o.props ?? {}).map(([k, v]) => [
            k,
            typeof v as 'boolean' | 'number' | 'string'
          ])
        )
      )
    ).map((o) => {
      const igual = padrao.find(
        (p) =>
          p.type === o.type &&
          Object.entries(o.props ?? {}).every(([k, v]) => p.props?.[k] === v) &&
          (!o.manterNivel || p.props?.level === 1)
      )
      return { ...o, Icone: igual?.icon }
    })
  }, [editor])

  const M = Componentes.Generic.Menu
  const temTexto = textoDoBloco(bloco) !== null
  const alvos = (): Bloco[] => alvosDoMenu(editor, bloco)

  const copiarTexto = (): void => {
    const texto = textoParaCopiar(alvos())
    if (texto !== null) navigator.clipboard.writeText(texto).catch(() => {})
  }

  const transformacoes: Acao[] = temTexto
    ? [
        ...opcoes.map((o) => ({
          chave: 'tipo-' + o.nome,
          nome: o.nome,
          busca: 'transformar em virar tipo',
          dica: 'Transformar em',
          icone: o.Icone ? <o.Icone size={16} /> : undefined,
          checked: opcaoAtual(o, bloco),
          executar: () => transformar(editor, alvos(), o)
        })),
        {
          chave: 'tipo-codigo',
          nome: 'Código',
          busca: 'transformar em virar tipo bloco de codigo',
          dica: 'Transformar em',
          icone: <Icone d={ICONES.codigo} />,
          checked: bloco.type === 'codeBlock',
          disabled: !acaoConverterEmCodigo(editor, alvos()),
          executar: () => acaoConverterEmCodigo(editor, alvos())?.()
        }
      ]
    : []

  const acoes: Acao[] = [
    {
      chave: 'duplicar',
      nome: 'Duplicar',
      dica: 'Ctrl+D',
      icone: <Icone d={ICONES.duplicar} />,
      executar: () => {
        const novos = duplicarBlocos(editor, alvos())
        if (novos.length) selecionarBlocos(editor, novos)
      }
    },
    {
      // abre a janelinha com as páginas; os blocos vão para o FIM da escolhida (moverBlocos.ts)
      chave: 'mover-para',
      nome: 'Mover para…',
      busca: 'mover outra pagina levar transferir',
      dica: 'Ctrl+Shift+P',
      icone: <Icone d={ICONES.moverPara} />,
      executar: () => pedirMoverPara(editor, alvos())
    },
    {
      chave: 'copiar-bloco',
      nome: 'Copiar bloco',
      dica: 'Ctrl+C',
      icone: <Icone d={ICONES.copiarBloco} />,
      executar: () => copiarBlocos(editor)
    },
    {
      // como no Explorador: só marca; o bloco sai do lugar quando for colado (Ctrl+V)
      chave: 'recortar',
      nome: 'Recortar',
      busca: 'cortar mover',
      dica: 'Ctrl+X',
      icone: <Icone d={ICONES.recortar} />,
      executar: () => recortarBlocos(editor)
    },
    ...(temTexto
      ? [
          {
            chave: 'copiar-texto',
            nome: 'Copiar texto',
            busca: 'texto puro',
            icone: <Icone d={ICONES.copiar} />,
            executar: copiarTexto
          }
        ]
      : [])
  ]

  const excluir: Acao = {
    chave: 'excluir',
    nome: 'Excluir',
    busca: 'apagar remover deletar',
    dica: 'Del',
    icone: <Icone d={ICONES.excluir} />,
    classe: 'menu-bloco-excluir',
    executar: () => editor.transact(() => editor.removeBlocks(alvos()))
  }

  const item = (a: Acao): React.JSX.Element => (
    <M.Item
      key={a.chave}
      className={'bn-menu-item' + (a.classe ? ' ' + a.classe : '')}
      icon={a.icone}
      checked={a.checked}
      disabled={a.disabled}
      onClick={a.executar}
    >
      {a.dica ? <Rotulo texto={a.nome} atalho={a.dica} /> : a.nome}
    </M.Item>
  )

  // submenu de cores de texto/fundo do próprio BlockNote (some em blocos sem cor)
  const cores = (
    <BlockColorsItem key="cores">
      <span className="menu-bloco-com-icone">
        <Icone d={ICONES.cores} />
        Cores
      </span>
    </BlockColorsItem>
  )

  const pesquisa = (
    <Menu.Search
      className="menu-bloco-pesquisa"
      placeholder="Pesquisar ações…"
      value={busca}
      onChange={(e) => setBusca(e.currentTarget.value)}
    />
  )

  // com texto na pesquisa: lista única com tudo que casar (inclusive os tipos do "Transformar em")
  const termo = normalizar(busca)
  if (termo) {
    const casa = (a: Acao): boolean =>
      normalizar(`${a.nome} ${a.busca ?? ''} ${a.dica ?? ''}`).includes(termo)
    const achadas = [...transformacoes, ...acoes, excluir].filter(casa)
    const comCores = normalizar('cores cor fundo texto colorir').includes(termo)
    return (
      <>
        {pesquisa}
        {achadas.map(item)}
        {comCores && cores}
        {!achadas.length && !comCores && (
          <div className="menu-bloco-vazio">Nenhuma ação encontrada</div>
        )}
      </>
    )
  }

  return (
    <>
      {pesquisa}
      {temTexto && (
        <M.Root position="right" sub={true} portalElement={portal}>
          <M.Trigger sub={true}>
            <M.Item
              className="bn-menu-item"
              subTrigger={true}
              icon={<Icone d={ICONES.transformar} />}
            >
              Transformar em
            </M.Item>
          </M.Trigger>
          <M.Dropdown sub={true} className="bn-menu-dropdown menu-bloco">
            {transformacoes.map((a) => item({ ...a, dica: undefined }))}
          </M.Dropdown>
        </M.Root>
      )}
      {acoes.map(item)}
      {cores}
      <M.Divider className="bn-menu-divider" />
      {item(excluir)}
    </>
  )
}
