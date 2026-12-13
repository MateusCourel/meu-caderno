import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { TextSelection } from 'prosemirror-state'
import type { EditorDaPagina } from './historico'
import { PAINEIS_POR_CIMA } from './atalhos'
import {
  assinarProcura,
  estadoProcura,
  iniciarProcura,
  limparProcura,
  pedirProcura
} from './procurarNaPagina'

/* =========================================================
   BARRA DO PROCURAR NA PÁGINA (Ctrl+F), no topo da área do editor
   Campo, contador "3 de 12", anterior/próximo e ✕. Procura no título e no conteúdo da página
   aberta (não na barra lateral nem nos menus). Os resultados do título vêm primeiro.
   - Enter / F3 = próximo; Shift+Enter / Shift+F3 = anterior (F3 vale com o foco em qualquer lugar)
   - Esc (ou ✕) fecha e devolve o foco ao editor, com o cursor no fim do resultado atual (no
     título, se o atual for lá); sem resultado, o foco volta para onde estava no editor
   - trocar de página fecha a barra (o Editor é montado de novo para cada página)
   ========================================================= */

interface Props {
  editor: EditorDaPagina
  titulo: string
  consulta: string
  achadosTitulo: [number, number][]
  tituloAtual: number | null
  campoTitulo: RefObject<HTMLTextAreaElement | null>
  /** muda a cada Ctrl+F: o campo recebe o foco com o texto marcado */
  foco: number
  onMudar: (consulta: string, tituloAtual: number | null) => void
  onFechar: () => void
}

export default function BarraProcurar({
  editor,
  titulo,
  consulta,
  achadosTitulo,
  tituloAtual,
  campoTitulo,
  foco,
  onMudar,
  onFechar
}: Props): React.JSX.Element {
  const campo = useRef<HTMLInputElement>(null)
  const est = useSyncExternalStore(assinarProcura, () =>
    estadoProcura(editor.prosemirrorView?.state)
  )

  const nTitulo = achadosTitulo.length
  const noTitulo = tituloAtual !== null && tituloAtual < nTitulo ? tituloAtual : null
  const nEditor = est.consulta === consulta ? est.achados.length : 0
  const total = nTitulo + nEditor
  const atual = noTitulo ?? (est.atual >= 0 && nEditor ? nTitulo + est.atual : -1)

  // Ctrl+F (de novo): foco no campo, com o texto marcado
  useEffect(() => {
    campo.current?.focus()
    campo.current?.select()
  }, [foco])

  // ao fechar (✕, Esc, trocar de página): tira os destaques do editor
  useEffect(() => () => limparProcura(editor), [editor])

  const rolarTitulo = (): void =>
    campoTitulo.current?.scrollIntoView({ block: 'center', inline: 'nearest' })

  const mudar = (valor: string): void => {
    const t = iniciarProcura(editor.prosemirrorView, titulo, valor)
    onMudar(valor, t)
    if (t !== null) rolarTitulo()
  }

  const ir = (passo: 1 | -1): void => {
    if (!total) return
    const base = atual < 0 ? (passo > 0 ? -1 : 0) : atual
    const prox = (((base + passo) % total) + total) % total
    if (prox < nTitulo) {
      onMudar(consulta, prox)
      pedirProcura(editor.prosemirrorView, { atual: -1, noTitulo: true })
      rolarTitulo()
    } else {
      onMudar(consulta, null)
      pedirProcura(editor.prosemirrorView, { atual: prox - nTitulo, noTitulo: false })
    }
  }

  const fechar = (): void => {
    const view = editor.prosemirrorView
    const t = campoTitulo.current
    const a = est.atual >= 0 && nEditor ? est.achados[est.atual] : undefined
    const noTit = noTitulo !== null ? achadosTitulo[noTitulo] : undefined
    if (noTit && t) {
      t.focus()
      t.setSelectionRange(noTit[1], noTit[1])
    } else if (a && view && !view.isDestroyed) {
      // cursor no fim do resultado (sem marcar o texto: digitar não apaga o resultado sem querer)
      view.focus()
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, a.to)).scrollIntoView()
      )
    } else editor.focus()
    onFechar()
  }

  // F3 / Shift+F3 com o foco em qualquer lugar (editor, título, barra). Como o Ctrl+F, não age
  // com um painel ou caixa por cima (Configurações, Ctrl+K, Assistente, confirmação, atalhos)
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.key !== 'F3' || e.ctrlKey || e.altKey || e.metaKey) return
      e.preventDefault()
      if (document.querySelector(PAINEIS_POR_CIMA)) return
      ir(e.shiftKey ? -1 : 1)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const contador = !consulta.trim()
    ? ''
    : total
      ? `${atual >= 0 ? atual + 1 : 0} de ${total}`
      : 'Nenhum resultado'

  return (
    <div
      className="barra-procurar"
      role="search"
      aria-label="Procurar nesta página"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        // com um painel por cima (ex.: Ctrl+, com o foco ainda no campo), o Esc é do painel
        if (document.querySelector(PAINEIS_POR_CIMA)) return
        e.preventDefault()
        e.stopPropagation()
        fechar()
      }}
    >
      <input
        ref={campo}
        className="procura-campo"
        type="text"
        placeholder="Procurar nesta página"
        aria-label="Procurar nesta página"
        spellCheck={false}
        value={consulta}
        onChange={(e) => mudar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          if (document.querySelector(PAINEIS_POR_CIMA)) return
          ir(e.shiftKey ? -1 : 1)
        }}
      />
      <span className="procura-contador" aria-live="polite">
        {contador}
      </span>
      <button
        className="procura-anterior"
        title="Anterior (Shift+Enter)"
        aria-label="Resultado anterior"
        disabled={total < 1}
        onMouseDown={(e) => e.preventDefault()} // o foco fica no campo
        onClick={() => ir(-1)}
      >
        <span aria-hidden="true">↑</span>
      </button>
      <button
        className="procura-proximo"
        title="Próximo (Enter)"
        aria-label="Próximo resultado"
        disabled={total < 1}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => ir(1)}
      >
        <span aria-hidden="true">↓</span>
      </button>
      <button
        className="procura-fechar"
        title="Fechar (Esc)"
        aria-label="Fechar a busca"
        onClick={fechar}
      >
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  )
}

/** destaques dos resultados no título (por cima do campo, sem mexer nele) */
export function DestaquesTitulo({
  titulo,
  achados,
  atual
}: {
  titulo: string
  achados: [number, number][]
  atual: number | null
}): React.JSX.Element | null {
  if (!achados.length) return null
  const partes: React.ReactNode[] = []
  let k = 0
  achados.forEach(([ini, fim], i) => {
    partes.push(titulo.slice(k, ini))
    partes.push(
      <mark key={i} className={i === atual ? 'atual' : undefined}>
        {titulo.slice(ini, fim)}
      </mark>
    )
    k = fim
  })
  partes.push(titulo.slice(k))
  return (
    <div className="titulo-destaques" aria-hidden="true">
      {partes}
    </div>
  )
}
