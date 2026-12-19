import type { BlockNoteEditor } from '@blocknote/core'
import {
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useEditorState,
  usePortalElement,
  useUIMode
} from '@blocknote/react'
import { useEffect, useRef } from 'react'
import { CORES_BASE, CORES_FORTES } from './coresFundo'
import { mostrarPrevia, tirarPrevia } from './previaCor'
import type { TipoPrevia } from './previaCor'

/* =========================================================
   SELETOR DE COR (barra de formatação, menu dos ⠿ e barra dos blocos selecionados)
   Três colunas lado a lado: Texto, Fundo (claro, como sempre) e Fundo forte. Cabem todas na
   janela sem rolar; em janela estreita as colunas descem.
   Prévia (previaCor.ts): mouse em cima de uma cor, ou as setas do teclado, mostram a cor na hora;
   tirar o mouse da lista ou fechar o menu volta como estava. Só o clique aplica.
   ========================================================= */

type TipoAmostra = 'textColor' | 'backgroundColor'
/** a cor atual (null = os blocos têm cores diferentes) e o que fazer ao escolher outra */
export interface CorAtual {
  atual: string | null
  escolher: (cor: string) => void
}

/** amostra "A" colorida, igual à do menu de cores do BlockNote */
function Amostra({
  texto = 'default',
  fundo = 'default',
  tamanho = 18
}: {
  texto?: string
  fundo?: string
  tamanho?: number
}): React.JSX.Element {
  return (
    <div
      className="bn-color-icon"
      data-text-color={texto}
      data-background-color={fundo}
      style={{
        pointerEvents: 'none',
        fontSize: tamanho * 0.75,
        height: tamanho,
        lineHeight: tamanho + 'px',
        width: tamanho,
        textAlign: 'center'
      }}
    >
      A
    </div>
  )
}

/** prévia de uma cor (null tira) */
export type MostrarPrevia = (p: { tipo: TipoPrevia; cor: string } | null) => void

export function ListaCores({
  texto,
  fundo,
  previa
}: {
  texto?: CorAtual
  fundo?: CorAtual
  previa?: MostrarPrevia
}): React.JSX.Element {
  const M = useComponentsContext()!.Generic.Menu
  const ver = (alvo: EventTarget): void => {
    const chave = (alvo as Element).closest?.('[data-previa-cor]')?.getAttribute('data-previa-cor')
    if (!chave || !previa) return
    const [tipo, cor] = chave.split(' ')
    previa({ tipo: tipo as TipoPrevia, cor })
  }
  const tirar = (): void => previa?.(null)
  // o menu fechou (clique fora, Esc, a barra sumiu, trocou de página): a prévia sai
  const previaRef = useRef(previa)
  useEffect(() => {
    previaRef.current = previa
  })
  useEffect(() => () => previaRef.current?.(null), [])
  const dic = useDictionary().color_picker
  const nome = (cor: string): string =>
    dic.colors[cor.replace('-forte', '') as keyof typeof dic.colors]

  const coluna = (
    titulo: string,
    tipo: TipoAmostra,
    cores: readonly string[],
    c: CorAtual,
    /** nome inteiro para o leitor de tela: "Fundo vermelho forte" */
    rotulo: (cor: string) => string
  ): React.JSX.Element => (
    <div className="cores-coluna" role="group" aria-label={titulo}>
      <M.Label>{titulo}</M.Label>
      {cores.map((cor) => (
        <M.Item
          key={cor}
          className="bn-menu-item"
          data-test={`${tipo === 'textColor' ? 'text' : 'background'}-color-${cor}`}
          data-previa-cor={`${tipo} ${cor}`}
          aria-label={rotulo(cor)}
          icon={tipo === 'textColor' ? <Amostra texto={cor} /> : <Amostra fundo={cor} />}
          checked={c.atual === cor}
          onClick={() => {
            tirar() // a prévia sai antes: a cor de verdade entra no lugar dela
            c.escolher(cor)
          }}
        >
          {nome(cor)}
        </M.Item>
      ))}
    </div>
  )
  const minusculo = (cor: string): string => nome(cor).toLowerCase()
  const padraoECores = ['default', ...CORES_BASE]
  return (
    <div
      className="cores-colunas"
      onMouseOver={(e) => ver(e.target)}
      onFocus={(e) => ver(e.target)}
      onMouseLeave={tirar}
    >
      {texto &&
        coluna(dic.text_title, 'textColor', padraoECores, texto, (c) => `Texto ${minusculo(c)}`)}
      {fundo &&
        coluna(dic.background_title, 'backgroundColor', padraoECores, fundo, (c) =>
          c === 'default' ? `Fundo ${minusculo(c)}` : `Fundo ${minusculo(c)} claro`
        )}
      {fundo &&
        coluna(
          'Fundo forte',
          'backgroundColor',
          CORES_FORTES,
          fundo,
          (c) => `Fundo ${minusculo(c)} forte`
        )}
    </div>
  )
}

/** botão "A" da barra de formatação: o do BlockNote, com a nossa lista de cores */
export function BotaoCor(): React.JSX.Element | null {
  const C = useComponentsContext()!
  const dic = useDictionary()
  const modo = useUIMode()
  const portal = usePortalElement()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editor = useBlockNoteEditor<any, any, any>() as BlockNoteEditor<any, any, any>
  const cores = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const blocos = e.getSelection()?.blocks || [e.getTextCursorPosition().block]
      if (!e.isEditable || !blocos.some((b) => b.content !== undefined)) return undefined
      const estilos = e.getActiveStyles() as Record<string, string | undefined>
      return {
        texto: estilos.textColor || 'default',
        fundo: estilos.backgroundColor || 'default'
      }
    }
  })
  if (!cores) return null

  const aplicar = (tipo: TipoAmostra, cor: string): void => {
    if (cor === 'default') editor.removeStyles({ [tipo]: cor })
    else editor.addStyles({ [tipo]: cor })
    editor.focus()
  }
  return (
    <C.Generic.Menu.Root portalElement={portal} preventFocusOnOpen={modo === 'mobile'}>
      <C.Generic.Menu.Trigger>
        <C.FormattingToolbar.Button
          className="bn-button"
          data-test="colors"
          label={dic.formatting_toolbar.colors.tooltip}
          mainTooltip={dic.formatting_toolbar.colors.tooltip}
          icon={<Amostra texto={cores.texto} fundo={cores.fundo} tamanho={20} />}
        />
      </C.Generic.Menu.Trigger>
      <C.Generic.Menu.Dropdown className="bn-menu-dropdown bn-color-picker-dropdown">
        <ListaCores
          texto={{ atual: cores.texto, escolher: (c) => aplicar('textColor', c) }}
          fundo={{ atual: cores.fundo, escolher: (c) => aplicar('backgroundColor', c) }}
          previa={(p) => (p ? mostrarPrevia(editor, p) : tirarPrevia(editor))}
        />
      </C.Generic.Menu.Dropdown>
    </C.Generic.Menu.Root>
  )
}
