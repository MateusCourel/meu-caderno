import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { GradeEmojis } from './SeletorEmoji'
import { coresDoDestaque, EMOJI_PADRAO } from './destaqueBase'

/* =========================================================
   Peças visuais do bloco Destaque (o bloco em si está em destaque.ts)
   ========================================================= */

/** ícone dos menus ("Transformar em", "/" e barra de formatação): lâmpada em traço simples */
export function IconeDestaque({ size = 16 }: { size?: number | string }): React.JSX.Element {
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
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.3 1 2.2h5.2c0-.9.4-1.7 1-2.2A6 6 0 0 0 12 3z" />
    </svg>
  )
}

/** janelinha da grade de emojis, presa embaixo do botão do emoji.
 *  Fica no <body> (fora do editor): o ProseMirror não mexe nos cliques nem no campo de texto. */
function JanelaEmoji({
  ancora,
  onEscolher,
  onFechar
}: {
  ancora: HTMLElement
  onEscolher: (emoji: string) => void
  onFechar: () => void
}): React.JSX.Element {
  const caixa = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  // posição: logo abaixo do emoji (ou acima, se não couber), sem sair da janela
  useLayoutEffect(() => {
    const r = ancora.getBoundingClientRect()
    const larg = caixa.current?.offsetWidth ?? 330
    const alt = caixa.current?.offsetHeight ?? 260
    let top = r.bottom + 4
    if (top + alt > window.innerHeight - 8) top = Math.max(8, r.top - alt - 4)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - larg - 8))
    setPos({ top, left })
  }, [ancora])

  // fecha com Esc, clique fora ou rolagem da página
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onFechar()
    }
    const fora = (e: MouseEvent): void => {
      const alvo = e.target as Node
      if (!caixa.current?.contains(alvo) && !ancora.contains(alvo)) onFechar()
    }
    const rolar = (e: Event): void => {
      if (!caixa.current?.contains(e.target as Node)) onFechar()
    }
    window.addEventListener('keydown', tecla, true)
    document.addEventListener('mousedown', fora, true)
    window.addEventListener('scroll', rolar, true)
    window.addEventListener('resize', onFechar)
    return () => {
      window.removeEventListener('keydown', tecla, true)
      document.removeEventListener('mousedown', fora, true)
      window.removeEventListener('scroll', rolar, true)
      window.removeEventListener('resize', onFechar)
    }
  }, [ancora, onFechar])

  return createPortal(
    <div
      ref={caixa}
      className="popover popover-emoji"
      role="dialog"
      aria-label="Escolher emoji"
      style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}
      // clicar na grade não tira o foco do editor (só o campo de colar recebe foco)
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
      }}
    >
      <GradeEmojis onEscolher={onEscolher} />
    </div>,
    document.body
  )
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface PropsDestaque {
  block: { id: string; props: { emoji?: string; backgroundColor?: string; textColor?: string } }
  editor: any
  contentRef: (node: HTMLElement | null) => void
}

/** o emoji a mostrar: um texto; qualquer outra coisa (arquivo feito à mão) mostra o padrão, e o
 *  valor do arquivo continua como está até a pessoa trocar o emoji (1.3, rodada 1) */
const emojiDe = (e: unknown): string => (typeof e === 'string' && e ? e : EMOJI_PADRAO)

/** o bloco dentro do editor: [emoji] texto */
export function Destaque({ block, editor, contentRef }: PropsDestaque): React.JSX.Element {
  // com a janelinha aberta, guarda o botão em que ela fica presa
  const [ancora, setAncora] = useState<HTMLElement | null>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const idBloco = block.id

  // eventos nativos no botão: o ProseMirror (que escuta no editor) não vê o clique,
  // então o cursor e a seleção não mudam
  useEffect(() => {
    const b = botao.current
    if (!b) return
    const segurar = (e: MouseEvent): void => {
      e.preventDefault()
      e.stopPropagation()
    }
    const clicar = (e: MouseEvent): void => {
      segurar(e)
      if (editor.isEditable) setAncora((a) => (a ? null : b))
    }
    b.addEventListener('mousedown', segurar)
    b.addEventListener('click', clicar)
    return () => {
      b.removeEventListener('mousedown', segurar)
      b.removeEventListener('click', clicar)
    }
  }, [editor])

  const fechar = useCallback(() => {
    setAncora(null)
    editor.focus()
  }, [editor])

  const escolher = (emoji: string): void => {
    setAncora(null)
    // uma transação = um passo no Ctrl+Z
    if (editor.getBlock(idBloco)) editor.updateBlock(idBloco, { props: { emoji } })
    editor.focus()
  }

  return (
    <div className="destaque">
      <button
        ref={botao}
        type="button"
        className="destaque-emoji"
        contentEditable={false}
        title="Trocar emoji"
        aria-label="Trocar emoji do destaque"
        aria-haspopup="dialog"
        aria-expanded={!!ancora}
      >
        <span aria-hidden="true">{emojiDe(block.props.emoji)}</span>
      </button>
      <div className="destaque-texto" ref={contentRef} />
      {ancora && <JanelaEmoji ancora={ancora} onEscolher={escolher} onFechar={fechar} />}
    </div>
  )
}

/** fora do editor: citação com fundo e o emoji no começo (Markdown: "> 💡 texto") */
export function DestaqueExterno({ block, contentRef }: PropsDestaque): React.JSX.Element {
  const p = block.props
  const cores = coresDoDestaque(p.backgroundColor, p.textColor)
  return (
    <blockquote
      data-destaque=""
      style={{
        background: cores.fundo,
        color: cores.texto,
        border: 'none',
        borderRadius: 6,
        padding: '12px 14px',
        margin: '8px 0'
      }}
    >
      <p style={{ margin: 0 }}>
        <span>{emojiDe(p.emoji) + ' '}</span>
        <span ref={contentRef} />
      </p>
    </blockquote>
  )
}
