import { useMemo } from 'react'
import {
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  usePortalElement,
  useUIMode
} from '@blocknote/react'
import { acaoConverterEmCodigo, textoDoBloco } from './converterEmCodigo'
import { ehDoTipo, opcoesComIcone, transformar } from './acoesBloco'
import { Icone } from './itensBloco'
import { podeVirarPagina, transformarEmPagina } from './acoesPagina'
import { IconePagina } from './blocoPagina'

/** "Parágrafo ▾" da barra de formatação: a MESMA lista do "Transformar em" do menu dos ⠿
 *  (Texto, Título 1–4, Título expansível 1–4, listas, Citação, Destaque, Código e Página), com o ✓ no
 *  tipo atual. Cada troca é um passo no Ctrl+Z. */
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

  // tipos que existem no schema, com o ícone (os mesmos do "Transformar em")
  const opcoes = useMemo(() => opcoesComIcone(editor), [editor])

  const itens = useMemo(() => {
    const comTexto = selecionados.filter((b) => textoDoBloco(b) !== null)
    const lista = opcoes.map((o) => ({
      text: o.nome,
      icon: o.Icone ? <o.Icone size={16} /> : <span />,
      onClick: () => transformar(editor, comTexto, o),
      isSelected: ehDoTipo(o, primeiro)
    }))
    const acao = acaoConverterEmCodigo(editor, selecionados)
    lista.push({
      text: 'Código',
      icon: <Icone nome="codigo" />,
      onClick: acao ?? (() => undefined),
      isSelected: primeiro.type === 'codeBlock',
      // seleção com imagem/tabela etc.: não junta (opção desativada)
      ...(acao ? {} : { isDisabled: true })
    })
    // Página: cada bloco de texto vira uma subpágina (acoesPagina.ts)
    lista.push({
      text: 'Página',
      icon: <IconePagina size={16} />,
      onClick: () => void transformarEmPagina(editor, comTexto),
      isSelected: false,
      ...(podeVirarPagina(comTexto) ? {} : { isDisabled: true })
    })
    // tipo com texto que não está na lista (título 5 ou 6 de páginas antigas): aparece
    // marcado no fim, só para mostrar o que é; escolher outro tipo troca normalmente
    if (
      !lista.some((i) => i.isSelected) &&
      primeiro.type === 'heading' &&
      textoDoBloco(primeiro) !== null
    )
      lista.push({
        text: `Título ${primeiro.props.level}`,
        icon: <span />,
        onClick: () => editor.focus(),
        isSelected: true
      })
    return lista
  }, [editor, opcoes, selecionados, primeiro])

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
