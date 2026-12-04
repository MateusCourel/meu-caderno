import { cloneElement, isValidElement, useMemo } from 'react'
import type { Block, BlockNoteEditor } from '@blocknote/core'
import {
  getDefaultReactSlashMenuItems,
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary
} from '@blocknote/react'
import { aceitaCor, aplicarCor, CORES, ehDoTipo, opcoesComIcone, transformar } from './acoesBloco'
import type { TipoCor } from './acoesBloco'
import { acaoConverterEmCodigo, textoDoBloco } from './converterEmCodigo'
import { podeVirarPagina, transformarEmPagina } from './acoesPagina'
import { IconePagina } from './blocoPagina'
import { manterSelecao, selecaoEspalhada } from './selecaoBlocos'
import { motivoSemImagem, transformarEmImagem } from './transformarEmImagem'

/* =========================================================
   Peças usadas no menu dos ⠿ (MenuBloco) e na barra dos blocos selecionados (BarraSelecao):
   ícones, itens de cor e itens de "Transformar em". Valem para TODOS os blocos recebidos.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>
type Bloco = Block<any, any, any>

/* ---------- ícones (traço simples, seguem a cor do texto) ---------- */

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
  codigo: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  fechar: 'M6 6l12 12M18 6L6 18'
}

export function Icone({
  nome,
  size = 16
}: {
  nome: keyof typeof ICONES
  size?: number
}): React.JSX.Element {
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
      <path d={ICONES[nome]} />
    </svg>
  )
}

/** o ícone da imagem do menu "/" do BlockNote, no tamanho dos itens do "Transformar em" */
export function IconeImagem({ size = 16 }: { size?: number }): React.JSX.Element | null {
  const editor = useBlockNoteEditor<any, any, any>() as Editor
  const icone = useMemo(
    () =>
      getDefaultReactSlashMenuItems(editor).find((i) => (i as { key?: string }).key === 'image')
        ?.icon,
    [editor]
  )
  return isValidElement<{ size?: number }>(icone) ? cloneElement(icone, { size }) : null
}

/* ---------- cores (texto e fundo), com as amostras do BlockNote ---------- */

/** amostra "A" colorida, igual à do menu de cores do BlockNote */
function Amostra({ tipo, cor }: { tipo: TipoCor; cor: string }): React.JSX.Element {
  return (
    <div
      className="bn-color-icon"
      data-text-color={tipo === 'textColor' ? cor : 'default'}
      data-background-color={tipo === 'backgroundColor' ? cor : 'default'}
      style={{
        pointerEvents: 'none',
        fontSize: 13.5,
        height: 18,
        lineHeight: '18px',
        width: 18,
        textAlign: 'center'
      }}
    >
      A
    </div>
  )
}

/** itens "Cor do texto" e "Cor de fundo" (os que algum dos blocos aceita). A cor marcada é a
 *  que TODOS os blocos que aceitam já têm. Pinta todos num passo do Ctrl+Z. */
export function ItensCor({ blocos }: { blocos: Bloco[] }): React.JSX.Element {
  const M = useComponentsContext()!.Generic.Menu
  const editor = useBlockNoteEditor<any, any, any>() as Editor
  const dic = useDictionary()
  const grupo = (tipo: TipoCor, titulo: string): React.JSX.Element | null => {
    const aceitam = blocos.filter((b) => aceitaCor(b, tipo))
    if (!aceitam.length) return null
    const atual = aceitam.every((b) => b.props[tipo] === aceitam[0].props[tipo])
      ? String(aceitam[0].props[tipo] ?? 'default')
      : null
    return (
      <>
        <M.Label>{titulo}</M.Label>
        {CORES.map((cor) => (
          <M.Item
            key={tipo + cor}
            className="bn-menu-item"
            icon={<Amostra tipo={tipo} cor={cor} />}
            checked={atual === cor}
            onClick={() => manterSelecao(editor, () => aplicarCor(editor, blocos, tipo, cor))}
          >
            {dic.color_picker.colors[cor]}
          </M.Item>
        ))}
      </>
    )
  }
  return (
    <>
      {grupo('textColor', dic.color_picker.text_title)}
      {grupo('backgroundColor', dic.color_picker.background_title)}
    </>
  )
}

/* ---------- Transformar em ---------- */

/** opções de tipo; a marcada é a que todos os blocos com texto já têm. Blocos sem texto
 *  (imagem, tabela, divisor...) ficam como estão. */
export function ItensTransformar({ blocos }: { blocos: Bloco[] }): React.JSX.Element {
  const M = useComponentsContext()!.Generic.Menu
  const editor = useBlockNoteEditor<any, any, any>() as Editor
  const comTexto = blocos.filter((b) => textoDoBloco(b) !== null)
  const codigo = acaoConverterEmCodigo(editor, comTexto, selecaoEspalhada(editor))
  // Imagem: só com UM bloco de texto selecionado (motivo à direita quando desativada)
  const motivoImagem = motivoSemImagem(blocos)
  return (
    <>
      {opcoesComIcone(editor).map((o) => (
        <M.Item
          key={o.nome}
          className="bn-menu-item"
          icon={o.Icone ? <o.Icone size={16} /> : undefined}
          checked={!!comTexto.length && comTexto.every((b) => ehDoTipo(o, b))}
          onClick={() => manterSelecao(editor, () => transformar(editor, comTexto, o))}
        >
          {o.nome}
        </M.Item>
      ))}
      <M.Item
        className="bn-menu-item"
        icon={<Icone nome="codigo" />}
        checked={!!comTexto.length && comTexto.every((b) => b.type === 'codeBlock')}
        disabled={!codigo}
        onClick={() => codigo?.()}
      >
        Código
      </M.Item>
      <M.Item
        className="bn-menu-item"
        icon={<IconePagina size={16} />}
        disabled={!podeVirarPagina(comTexto)}
        onClick={() => void transformarEmPagina(editor, comTexto)}
      >
        Página
      </M.Item>
      <M.Item
        className="bn-menu-item"
        icon={<IconeImagem />}
        disabled={!!motivoImagem}
        onClick={() => transformarEmImagem(editor, blocos[0])}
      >
        {motivoImagem ? (
          <span className="menu-bloco-rotulo">
            <span>Imagem</span>
            <span className="menu-bloco-atalho">{motivoImagem}</span>
          </span>
        ) : (
          'Imagem'
        )}
      </M.Item>
    </>
  )
}
