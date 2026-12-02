import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { BlockNoteEditor } from '@blocknote/core'
import { useBlockNoteEditor, useComponentsContext, usePortalElement } from '@blocknote/react'
import { aceitaCor } from './acoesBloco'
import { useSaidaAnimada } from './animacao'
import { textoDoBloco } from './converterEmCodigo'
import { Icone, ItensCor, ItensTransformar } from './itensBloco'
import { pedirMoverPara, useAvisoMover } from './moverBlocos'
import {
  assinarSelecao,
  blocosSelecionados,
  copiarBlocos,
  duplicarSelecao,
  excluirBlocos,
  limparSelecao,
  quantosSelecionados,
  recortarBlocos
} from './selecaoBlocos'

/* =========================================================
   BARRA DOS BLOCOS SELECIONADOS (2 ou mais, seguidos ou espalhados)
   "3 blocos selecionados · Mover para… · Duplicar · Copiar · Recortar · Cor ▸ ·
    Transformar em ▸ · Excluir · ×"
   - Flutua embaixo, centralizada na área da página; sobe se o aviso "Movido para…"
     estiver na tela (nunca o cobre).
   - Cada ação vale para todos os blocos selecionados, na ordem do documento (as mesmas
     funções dos atalhos e do menu dos ⠿).
   - Clicar nela não tira o foco do editor (mousedown sem efeito padrão), então os atalhos
     continuam funcionando; clicar nela não desfaz a seleção.
   ========================================================= */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Editor = BlockNoteEditor<any, any, any>

export default function BarraSelecao(): React.JSX.Element | null {
  const editor = useBlockNoteEditor<any, any, any>() as Editor
  const assinar = useCallback((o: () => void) => assinarSelecao(editor, o), [editor])
  const qtd = useSyncExternalStore(assinar, () => quantosSelecionados(editor))
  if (qtd < 2) return null
  return <Barra editor={editor} qtd={qtd} />
}

function Barra({ editor, qtd }: { editor: Editor; qtd: number }): React.JSX.Element {
  const M = useComponentsContext()!.Generic.Menu
  const portal = usePortalElement()
  const aviso = useAvisoMover()
  const [lugar, setLugar] = useState<{ left: number; bottom: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useSaidaAnimada(ref, 'barra-selecao') // some com a mesma animação dos avisos

  // centralizada na área da página; acima do aviso do canto, se ele estiver aberto
  useLayoutEffect(() => {
    const medir = (): void => {
      const area = document.querySelector('.principal')?.getBoundingClientRect()
      // offsetTop: o lugar final do aviso, sem o deslize da animação de entrada
      const av = document.querySelector<HTMLElement>('.aviso-mover')
      setLugar({
        left: area ? area.left + area.width / 2 : window.innerWidth / 2,
        bottom: av ? window.innerHeight - av.offsetTop + 10 : 20
      })
    }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [aviso])

  const blocos = (): ReturnType<typeof blocosSelecionados> => blocosSelecionados(editor)
  const voltarAoEditor = (): void => editor.prosemirrorView?.focus()

  const botao = (
    nome: string,
    icone: React.ComponentProps<typeof Icone>['nome'],
    dica: string,
    acao: () => void,
    classe = ''
  ): React.JSX.Element => (
    <button
      className={'barra-selecao-botao ' + classe}
      title={dica ? `${nome} (${dica})` : nome}
      onClick={() => {
        acao()
        voltarAoEditor()
      }}
    >
      <Icone nome={icone} />
      <span>{nome}</span>
    </button>
  )

  const sub = (
    nome: string,
    icone: React.ComponentProps<typeof Icone>['nome'],
    disponivel: boolean,
    conteudo: () => React.ReactNode
  ): React.JSX.Element => (
    // ao fechar o submenu, o foco volta ao editor (Ctrl+Z, Esc... seguem funcionando)
    <M.Root
      position="top"
      portalElement={portal}
      onOpenChange={(aberto) => {
        if (!aberto) window.setTimeout(voltarAoEditor, 0)
      }}
    >
      <M.Trigger>
        <button className="barra-selecao-botao" disabled={!disponivel}>
          <Icone nome={icone} />
          <span>{nome}</span>
          <span className="barra-selecao-seta">▸</span>
        </button>
      </M.Trigger>
      <M.Dropdown className="bn-menu-dropdown bn-color-picker-dropdown menu-bloco">
        <Conteudo render={conteudo} />
      </M.Dropdown>
    </M.Root>
  )

  const atuais = blocos()
  const temCor = atuais.some((b) => aceitaCor(b, 'textColor') || aceitaCor(b, 'backgroundColor'))
  const temTexto = atuais.some((b) => textoDoBloco(b) !== null)

  return (
    <div
      ref={ref}
      className="barra-selecao"
      role="toolbar"
      aria-label="Ações dos blocos selecionados"
      style={lugar ? { left: lugar.left, bottom: lugar.bottom } : { visibility: 'hidden' }}
      onMouseDown={(e) => e.preventDefault()} // o foco fica no editor
    >
      <span className="barra-selecao-qtd">{qtd} blocos selecionados</span>
      <span className="barra-selecao-sep" />
      {botao('Mover para…', 'moverPara', 'Ctrl+Shift+P', () => pedirMoverPara(editor, blocos()))}
      {botao('Duplicar', 'duplicar', 'Ctrl+D', () => duplicarSelecao(editor))}
      {botao('Copiar', 'copiarBloco', 'Ctrl+C', () => copiarBlocos(editor))}
      {botao('Recortar', 'recortar', 'Ctrl+X', () => recortarBlocos(editor))}
      {sub('Cor', 'cores', temCor, () => (
        <ItensCor blocos={blocos()} />
      ))}
      {sub('Transformar em', 'transformar', temTexto, () => (
        <ItensTransformar blocos={blocos()} />
      ))}
      {botao('Excluir', 'excluir', 'Del', () => excluirBlocos(editor), 'barra-selecao-excluir')}
      <span className="barra-selecao-sep" />
      <button
        className="barra-selecao-botao barra-selecao-fechar"
        title="Tirar a seleção (Esc)"
        aria-label="Tirar a seleção"
        onClick={() => {
          limparSelecao(editor)
          voltarAoEditor()
        }}
      >
        <Icone nome="fechar" size={14} />
      </button>
    </div>
  )
}

/** conteúdo do submenu, montado só quando ele abre (pega os blocos selecionados na hora) */
function Conteudo({ render }: { render: () => React.ReactNode }): React.JSX.Element {
  return <>{render()}</>
}
