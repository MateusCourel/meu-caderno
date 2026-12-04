import { useEffect, useMemo, useState } from 'react'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import { SideMenuExtension } from '@blocknote/core/extensions'
import {
  useBlockNoteEditor,
  useComponentsContext,
  useExtensionState,
  usePortalElement
} from '@blocknote/react'
import { Menu } from '@mantine/core'
import { acaoConverterEmCodigo, textoDoBloco } from './converterEmCodigo'
import {
  aceitaCor,
  blocosAlvo,
  ehDoTipo,
  opcoesComIcone,
  textoParaCopiar,
  transformar
} from './acoesBloco'
import { Icone, IconeImagem, ItensCor } from './itensBloco'
import { motivoSemImagem, transformarEmImagem } from './transformarEmImagem'
import { pedirMoverPara } from './moverBlocos'
import { excluirBlocosEPaginas, podeVirarPagina, transformarEmPagina } from './acoesPagina'
import { IconePagina } from './blocoPagina'
import {
  blocosSelecionados,
  copiarBlocos,
  duplicarSelecao,
  focarDepoisDoMenu,
  manterSelecao,
  recortarBlocos,
  selecaoEspalhada,
  selecionarBlocos
} from './selecaoBlocos'

/* =========================================================
   MENU DOS 6 PONTINHOS (⠿) — estilo Notion
   Pesquisar ações… · Transformar em ▸ · Duplicar · Mover para… · Copiar bloco · Recortar ·
   Copiar texto · Cores · Excluir
   - Ao abrir, o bloco (com os filhos) fica selecionado como bloco (selecaoBlocos.ts).
     Se o ⠿ for de um dos blocos já selecionados (seguidos ou espalhados, com Ctrl/Shift+
     clique), a seleção fica como está e a ação vale para todos eles.
   - Os atalhos (Ctrl+C, Ctrl+X, Ctrl+D, Del) são tratados em selecaoBlocos.ts.
   - Cada ação é UMA transação do editor = um passo no Ctrl+Z.
   - O arrastar continua no botão ⠿ do BlockNote (só trocamos o menu).
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/** blocos em que as ações valem: os selecionados como bloco, se o ⠿ for de um deles (o ⠿ de
 *  um bloco FORA da seleção de blocos vale só para ele: o fim da seleção encosta no começo do
 *  bloco seguinte e não pode puxá-lo junto); senão a seleção de texto (se incluir o bloco do
 *  ⠿); senão só ele */
function alvosDoMenu(editor: Editor, bloco: Bloco): Bloco[] {
  const emBloco = blocosSelecionados(editor)
  if (emBloco.length) return emBloco.some((b) => b.id === bloco.id) ? emBloco : [bloco]
  return blocosAlvo(editor, bloco)
}

/** "Título 1" e "titulo 1" casam; ignora acentos e maiúsculas */
function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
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
  /** à direita, no lugar da dica, com a ação desativada: o motivo ("Só para um bloco") */
  motivo?: string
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

  // ao abrir: seleciona o(s) bloco(s) como bloco (se o ⠿ é de um bloco já selecionado, a
  // seleção — seguida ou espalhada — fica como está); ao fechar: o foco volta ao editor
  useEffect(() => {
    const b = editor.getBlock(idBloco)
    if (b && !blocosSelecionados(editor).some((x) => x.id === b.id))
      selecionarBlocos(editor, alvosDoMenu(editor, b))
    return () => focarDepoisDoMenu(editor)
  }, [editor, idBloco])

  // tipos que existem no schema, com o ícone que o BlockNote usa no menu de tipo
  const opcoes = useMemo(() => opcoesComIcone(editor), [editor])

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
          busca: 'transformar em virar tipo ' + (o.busca ?? ''),
          dica: 'Transformar em',
          icone: o.Icone ? <o.Icone size={16} /> : undefined,
          checked: ehDoTipo(o, bloco),
          executar: () => manterSelecao(editor, () => transformar(editor, alvos(), o))
        })),
        {
          chave: 'tipo-codigo',
          nome: 'Código',
          busca: 'transformar em virar tipo bloco de codigo',
          dica: 'Transformar em',
          icone: <Icone nome="codigo" />,
          checked: bloco.type === 'codeBlock',
          disabled: !acaoConverterEmCodigo(editor, alvos(), selecaoEspalhada(editor)),
          executar: () => acaoConverterEmCodigo(editor, alvos(), selecaoEspalhada(editor))?.()
        },
        {
          // cada bloco de texto vira uma subpágina; no lugar fica o bloco "Página"
          chave: 'tipo-pagina',
          nome: 'Página',
          busca: 'transformar em virar tipo pagina subpagina',
          dica: 'Transformar em',
          icone: <IconePagina size={16} />,
          disabled: !podeVirarPagina(alvos()),
          executar: () => void transformarEmPagina(editor, alvos())
        },
        {
          // um bloco de texto vira imagem (o texto vira a legenda ou o endereço da imagem)
          chave: 'tipo-imagem',
          nome: 'Imagem',
          busca: 'transformar em virar tipo imagem foto figura',
          dica: 'Transformar em',
          icone: <IconeImagem />,
          motivo: motivoSemImagem(alvos()) ?? undefined,
          disabled: !!motivoSemImagem(alvos()),
          executar: () => transformarEmImagem(editor, bloco)
        }
      ]
    : []

  const acoes: Acao[] = [
    {
      chave: 'duplicar',
      nome: 'Duplicar',
      dica: 'Ctrl+D',
      icone: <Icone nome="duplicar" />,
      // os alvos já estão selecionados (ver o useEffect acima); espalhados: cada um ganha
      // a cópia logo abaixo de si
      executar: () => duplicarSelecao(editor)
    },
    {
      // abre a janelinha com as páginas; os blocos vão para o FIM da escolhida (moverBlocos.ts)
      chave: 'mover-para',
      nome: 'Mover para…',
      busca: 'mover outra pagina levar transferir',
      dica: 'Ctrl+Shift+P',
      icone: <Icone nome="moverPara" />,
      executar: () => pedirMoverPara(editor, alvos())
    },
    {
      chave: 'copiar-bloco',
      nome: 'Copiar bloco',
      dica: 'Ctrl+C',
      icone: <Icone nome="copiarBloco" />,
      executar: () => copiarBlocos(editor)
    },
    {
      // como no Explorador: só marca; o bloco sai do lugar quando for colado (Ctrl+V)
      chave: 'recortar',
      nome: 'Recortar',
      busca: 'cortar mover',
      dica: 'Ctrl+X',
      icone: <Icone nome="recortar" />,
      executar: () => recortarBlocos(editor)
    },
    ...(temTexto
      ? [
          {
            chave: 'copiar-texto',
            nome: 'Copiar texto',
            busca: 'texto puro',
            icone: <Icone nome="copiar" />,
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
    icone: <Icone nome="excluir" />,
    classe: 'menu-bloco-excluir',
    // bloco "Página": a subpágina vai para a Lixeira (com "Desfazer"), acoesPagina.ts
    executar: () => excluirBlocosEPaginas(editor, alvos())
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
      {a.disabled && a.motivo ? (
        <Rotulo texto={a.nome} atalho={a.motivo} />
      ) : a.dica ? (
        <Rotulo texto={a.nome} atalho={a.dica} />
      ) : (
        a.nome
      )}
    </M.Item>
  )

  // submenu de cores de texto/fundo (some se nenhum bloco aceita cor); vale para todos
  const comCor = alvos().some((b) => aceitaCor(b, 'textColor') || aceitaCor(b, 'backgroundColor'))
  const cores = comCor ? (
    <M.Root key="cores" position="right" sub={true} portalElement={portal}>
      <M.Trigger sub={true}>
        <M.Item className="bn-menu-item" subTrigger={true} icon={<Icone nome="cores" />}>
          Cores
        </M.Item>
      </M.Trigger>
      <M.Dropdown sub={true} className="bn-menu-dropdown bn-color-picker-dropdown menu-bloco">
        <ItensCor blocos={alvos()} />
      </M.Dropdown>
    </M.Root>
  ) : null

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
            <M.Item className="bn-menu-item" subTrigger={true} icon={<Icone nome="transformar" />}>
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
