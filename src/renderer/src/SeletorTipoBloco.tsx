import { useMemo } from 'react'
import { editorHasBlockWithType } from '@blocknote/core'
import {
  blockTypeSelectItems,
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  usePortalElement,
  useUIMode
} from '@blocknote/react'
import { acaoConverterEmCodigo } from './converterEmCodigo'

/* ícone </> (mesmo desenho "code-s-slash" usado pelo BlockNote no menu "/") */
function IconeCodigo({ size = 16 }: { size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M24 12l-5.657 5.657-1.414-1.414L21.172 12l-4.243-4.243 1.414-1.414L24 12zM2.828 12l4.243 4.243-1.414 1.414L0 12l5.657-5.657L7.07 7.757 2.828 12zm6.96 9H7.66l6.552-18h2.128L9.788 21z" />
    </svg>
  )
}

/** "Parágrafo ▾" da barra de formatação: igual ao do BlockNote, + a opção "Código" depois das listas */
export default function SeletorTipoBloco(): React.JSX.Element | null {
  const Componentes = useComponentsContext()!
  const editor = useBlockNoteEditor<any, any, any>() // eslint-disable-line @typescript-eslint/no-explicit-any
  const modo = useUIMode()
  const portal = usePortalElement()
  const selecionados = useEditorState({
    editor,
    selector: ({ editor: e }) => e.getSelection()?.blocks || [e.getTextCursorPosition().block]
  })
  const primeiro = selecionados[0]

  // tipos padrão que existem no schema (parágrafo, títulos, citação, listas...)
  const padrao = useMemo(
    () =>
      blockTypeSelectItems(editor).filter((i) =>
        editorHasBlockWithType(
          editor,
          i.type,
          Object.fromEntries(
            Object.entries(i.props || {}).map(([k, v]) => [
              k,
              typeof v as 'boolean' | 'number' | 'string'
            ])
          )
        )
      ),
    [editor]
  )

  const itens = useMemo(() => {
    const lista = padrao.map((i) => {
      const Icone = i.icon
      return {
        text: i.name,
        icon: <Icone size={16} />,
        onClick: () => {
          editor.focus()
          editor.transact(() => {
            for (const b of selecionados) editor.updateBlock(b, { type: i.type, props: i.props })
          })
        },
        isSelected:
          primeiro.type === i.type &&
          Object.entries(i.props || {}).every(([k, v]) => primeiro.props[k] === v)
      }
    })
    const acao = acaoConverterEmCodigo(editor, selecionados)
    lista.push({
      text: 'Código',
      icon: <IconeCodigo size={16} />,
      onClick: acao ?? (() => undefined),
      isSelected: primeiro.type === 'codeBlock',
      // seleção com imagem/tabela etc.: não junta (opção desativada)
      ...(acao ? {} : { isDisabled: true })
    })
    return lista
  }, [editor, padrao, selecionados, primeiro])

  // como no BlockNote: some quando o bloco atual não é de nenhum desses tipos (ex.: imagem)
  if (!editor.isEditable || !itens.some((i) => i.isSelected)) return null
  return (
    <Componentes.FormattingToolbar.Select
      className="bn-select"
      items={itens}
      portalElement={portal}
      preventFocusOnOpen={modo === 'mobile'}
    />
  )
}
