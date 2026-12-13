import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { ReactNode, MouseEvent, DragEvent, KeyboardEvent, FocusEvent } from 'react'
import { caminhoAte, naLixeira } from './util'
import { useRecortadas } from './subpaginas'

export type PosicaoSoltar = 'antes' | 'depois' | 'dentro' | 'raiz'

export interface AcoesBarra {
  abrir: (id: string) => void
  novaPagina: (pai?: string | null) => void
  paraLixeira: (id: string) => void
  alternarFavorito: (id: string) => void
  alternarExpandido: (id: string) => void
  mover: (id: string, alvo: string | null, posicao: PosicaoSoltar) => void
  abrirBusca: () => void
  verLixeira: () => void
  abrirConfig: () => void
  /** Esc na árvore: volta para o editor da página aberta */
  voltarAoEditor: () => void
}

/** Ctrl+Shift+E (App.tsx) leva o foco para a árvore */
export interface BarraLateralRef {
  focarArvore: () => void
  /** foca o item da árvore com essa chave ("a-<id>" em Páginas, "f-<id>" em Favoritos), se ele
   *  estiver na tela; devolve se conseguiu (desfazer a criação devolve o foco para ele) */
  focarChave: (chave: string) => boolean
}

/** um item visível da árvore (Favoritos e Páginas), na ordem da tela */
interface Visivel {
  /** prefixo da seção + id: a mesma página pode estar nos Favoritos e nas Páginas */
  chave: string
  id: string
  nivel: number
  /** item da árvore Páginas (arrasta, tem filhos); os Favoritos são uma lista simples */
  arvore: boolean
  /** chave do item pai (← vai para ele) */
  pai: string | null
  filhos: number
  aberto: boolean
  pos: number
  total: number
}

/** "Início" e "inicio" casam: sem acentos e em minúsculas */
const normalizar = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

interface Props {
  indice: Indice
  atual: string | null
  expandidos: Set<string>
  vendoLixeira: boolean
  acoes: AcoesBarra
}

export default forwardRef<BarraLateralRef, Props>(function BarraLateral(
  { indice, atual, expandidos, vendoLixeira, acoes },
  ref
): React.JSX.Element {
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<{ id: string; pos: PosicaoSoltar } | null>(null)
  // subpáginas recortadas (Ctrl+X) e ainda não coladas: tracejado sutil, como no editor
  const recortadas = useRecortadas()
  const lista = useRef<HTMLDivElement>(null)
  // item com o foco do teclado (null = o foco está fora da árvore: Tab entra na página aberta)
  const [focado, setFocado] = useState<string | null>(null)
  const focarDepois = useRef<string | null>(null)
  const digitado = useRef<{ texto: string; timer?: number }>({ texto: '' })
  useImperativeHandle(ref, () => ({
    focarArvore: () =>
      lista.current?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')?.focus(),
    focarChave: (chave) => {
      const el = lista.current?.querySelector<HTMLElement>(`[data-chave="${CSS.escape(chave)}"]`)
      if (!el) return false
      setFocado(chave)
      el.focus()
      return document.activeElement === el
    }
  }))
  const sairDaArvore = (e: FocusEvent): void => {
    if (!(e.relatedTarget instanceof Node && lista.current?.contains(e.relatedTarget)))
      setFocado(null)
  }

  const vivas = (ids: string[]): string[] =>
    ids.filter((id) => indice.paginas[id] && !indice.paginas[id].lixeira)
  const paginas = Object.values(indice.paginas)
  const favoritos = paginas.filter((p) => p.favorito && !naLixeira(indice, p.id))
  const qtdLixeira = paginas.filter((p) => p.lixeira).length

  const parar = (e: MouseEvent, f: () => unknown): void => {
    e.stopPropagation()
    f()
  }

  // não deixa soltar uma página dentro dela mesma ou de uma subpágina dela
  const podeSoltarEm = (id: string): boolean =>
    !!arrastando && !caminhoAte(indice, id).some((p) => p.id === arrastando)

  const fimArraste = (): void => {
    setArrastando(null)
    setAlvo(null)
  }

  const sobre = (e: DragEvent, id: string): void => {
    if (!podeSoltarEm(id)) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - r.top
    const pos: PosicaoSoltar =
      y < r.height * 0.28 ? 'antes' : y > r.height * 0.72 ? 'depois' : 'dentro'
    if (alvo?.id !== id || alvo.pos !== pos) setAlvo({ id, pos })
  }

  const soltar = (e: DragEvent): void => {
    e.preventDefault()
    if (arrastando && alvo) acoes.mover(arrastando, alvo.id, alvo.pos)
    fimArraste()
  }

  /* ---------- árvore pelo teclado (1.1, rodada 3) ----------
     Os itens visíveis numa lista só, na ordem da tela (Favoritos e depois Páginas). Foco
     "itinerante": só um item tem tabIndex=0 (o último focado ou, chegando de fora, o da página
     aberta ou o primeiro); as setas andam entre eles. Cada item é um treeitem com aria-level,
     aria-setsize e aria-posinset (a árvore é desenhada "achatada", sem grupos aninhados). */
  const visiveis: Visivel[] = []
  const juntar = (
    ids: string[],
    nivel: number,
    arvore: boolean,
    prefixo: string,
    pai: string | null
  ): void => {
    ids.forEach((id, n) => {
      const p = indice.paginas[id]
      if (!p) return
      const filhos = arvore ? vivas(p.filhos) : []
      const aberto = filhos.length > 0 && expandidos.has(id)
      const chave = prefixo + id
      visiveis.push({
        chave,
        id,
        nivel,
        arvore,
        pai,
        filhos: filhos.length,
        aberto,
        pos: n + 1,
        total: ids.length
      })
      if (aberto) juntar(filhos, nivel + 1, true, prefixo, chave)
    })
  }
  juntar(
    favoritos.map((p) => p.id),
    0,
    false,
    'f-',
    null
  )
  const qtdFavoritos = visiveis.length
  juntar(vivas(indice.raiz), 0, true, 'a-', null)
  const daAtual =
    atual && !vendoLixeira
      ? (visiveis.find((v) => v.chave === 'a-' + atual) ?? visiveis.find((v) => v.id === atual))
      : undefined
  const chaveComTab =
    (focado && visiveis.some((v) => v.chave === focado) ? focado : null) ??
    daAtual?.chave ??
    visiveis[0]?.chave

  const elementoDo = (chave: string): HTMLElement | null =>
    lista.current?.querySelector<HTMLElement>(`[data-chave="${CSS.escape(chave)}"]`) ?? null
  const focar = (chave: string | undefined): void => {
    if (!chave) return
    setFocado(chave)
    elementoDo(chave)?.focus()
  }
  // depois de mandar para a Lixeira (ou de recolher), o foco vai para o item guardado
  useEffect(() => {
    const k = focarDepois.current
    if (!k) return
    focarDepois.current = null
    elementoDo(k)?.focus()
  })

  /** letras: pula para a próxima página cujo título começa com o que foi digitado */
  const pularPelasLetras = (letra: string, de: number): void => {
    const r = digitado.current
    window.clearTimeout(r.timer)
    r.texto = r.texto === letra ? letra : r.texto + letra // a mesma letra de novo: a próxima
    r.timer = window.setTimeout(() => (r.texto = ''), 700)
    const alvo = normalizar(r.texto)
    const inicio = r.texto.length > 1 ? de : de + 1 // continua no item atual enquanto digita
    for (let k = 0; k < visiveis.length; k++) {
      const v = visiveis[(inicio + k) % visiveis.length]
      if (normalizar(indice.paginas[v.id]?.titulo || 'Sem título').startsWith(alvo))
        return focar(v.chave)
    }
  }

  const teclaNoItem = (e: KeyboardEvent<HTMLDivElement>, v: Visivel): void => {
    if (e.target !== e.currentTarget || e.nativeEvent.isComposing) return // nas ações (☆ ＋ 🗑): o padrão
    const i = visiveis.findIndex((x) => x.chave === v.chave)
    const semMod = !e.ctrlKey && !e.altKey && !e.metaKey
    const agir = (f: () => void): void => {
      e.preventDefault()
      e.stopPropagation()
      f()
    }
    if (e.key === 'ArrowDown' && semMod) agir(() => focar(visiveis[i + 1]?.chave))
    else if (e.key === 'ArrowUp' && semMod) agir(() => focar(visiveis[i - 1]?.chave))
    else if (e.key === 'Home' && semMod) agir(() => focar(visiveis[0]?.chave))
    else if (e.key === 'End' && semMod) agir(() => focar(visiveis[visiveis.length - 1]?.chave))
    else if (e.key === 'ArrowRight' && semMod)
      agir(() => {
        if (!v.filhos) return
        if (!v.aberto) acoes.alternarExpandido(v.id)
        else focar(visiveis[i + 1]?.chave) // o primeiro filho
      })
    else if (e.key === 'ArrowLeft' && semMod)
      agir(() => {
        if (v.aberto) acoes.alternarExpandido(v.id)
        else if (v.pai) focar(v.pai)
      })
    else if ((e.key === 'Enter' || e.key === ' ') && semMod) agir(() => acoes.abrir(v.id))
    else if (e.key === 'Delete' && semMod && !e.shiftKey)
      agir(() => {
        // o foco vai para o próximo item que continua na tela (ou o anterior)
        const fica = (x: Visivel): boolean =>
          x.id !== v.id && !caminhoAte(indice, x.id).some((c) => c.id === v.id)
        const prox = visiveis.slice(i + 1).find(fica) ?? visiveis.slice(0, i).reverse().find(fica)
        focarDepois.current = prox?.chave ?? null
        setFocado(prox?.chave ?? null)
        acoes.paraLixeira(v.id)
      })
    else if (e.key === 'Escape' && semMod) agir(() => acoes.voltarAoEditor())
    else if (e.key === 'Tab' && !e.shiftKey && semMod) {
      // Tab: passa pelas ações deste item (☆ ＋ 🗑) antes de sair da barra lateral
      const primeira = e.currentTarget.querySelector<HTMLElement>('.acoes button')
      if (!primeira) return
      e.currentTarget.dataset.acoesTeclado = '1'
      agir(() => primeira.focus())
    } else if (e.key.length === 1 && e.key !== ' ' && semMod) agir(() => pularPelasLetras(e.key, i))
  }

  const item = (v: Visivel): ReactNode => {
    const { id, nivel, arvore, chave } = v
    const p = indice.paginas[id]
    if (!p) return null
    const marcado = arvore && alvo?.id === id ? ' soltar-' + alvo.pos : ''
    const recortada = recortadas.has(id)
    const nome = p.titulo || 'Sem título'
    const comTab = chave === chaveComTab
    return (
      <div
        key={chave}
        data-chave={chave}
        role="treeitem"
        aria-label={nome}
        aria-level={nivel + 1}
        aria-setsize={v.total}
        aria-posinset={v.pos}
        aria-expanded={v.filhos ? v.aberto : undefined}
        aria-selected={id === atual && !vendoLixeira}
        aria-describedby={recortada ? 'dica-recortada' : undefined}
        tabIndex={comTab ? 0 : -1}
        className={
          'item' +
          (id === atual && !vendoLixeira ? ' ativo' : '') +
          (arrastando === id ? ' arrastando' : '') +
          (recortada ? ' recortada' : '') +
          marcado
        }
        title={recortada ? 'Recortada — cole para mover' : undefined}
        style={{ paddingLeft: 6 + nivel * 14 }}
        onClick={() => acoes.abrir(id)}
        onFocus={(e) => e.target === e.currentTarget && setFocado(chave)}
        onBlur={(e) => {
          // saiu do item e das ações dele: as ações voltam a aparecer só com o mouse
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
            delete e.currentTarget.dataset.acoesTeclado
        }}
        onKeyDown={(e) => teclaNoItem(e, v)}
        draggable={arvore}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', id)
          e.dataTransfer.effectAllowed = 'move'
          setArrastando(id)
        }}
        onDragEnd={fimArraste}
        onDragOver={arvore ? (e) => sobre(e, id) : undefined}
        onDragLeave={() => alvo?.id === id && setAlvo(null)}
        onDrop={arvore ? soltar : undefined}
      >
        {/* a seta é só para o mouse: pelo teclado, → e ← (e o leitor de tela lê aria-expanded) */}
        <button
          className="seta"
          tabIndex={-1}
          aria-hidden="true"
          onClick={(e) => parar(e, () => v.filhos && acoes.alternarExpandido(id))}
        >
          {v.filhos ? (v.aberto ? '▾' : '▸') : ''}
        </button>
        <span className="ic" aria-hidden="true">
          {p.icone}
        </span>
        {/* nome cortado com "…": o inteiro aparece na dica (a da recortada fica no item) */}
        <span className="tt" title={recortada ? undefined : nome}>
          {nome}
        </span>
        <span className="acoes">
          <button
            tabIndex={comTab ? 0 : -1}
            title={p.favorito ? 'Tirar dos favoritos' : 'Favoritar'}
            aria-label={(p.favorito ? 'Tirar dos favoritos: ' : 'Favoritar: ') + nome}
            onClick={(e) => parar(e, () => acoes.alternarFavorito(id))}
          >
            <span aria-hidden="true">{p.favorito ? '★' : '☆'}</span>
          </button>
          <button
            tabIndex={comTab ? 0 : -1}
            title="Nova subpágina"
            aria-label={'Nova subpágina em ' + nome}
            onClick={(e) => parar(e, () => acoes.novaPagina(id))}
          >
            <span aria-hidden="true">＋</span>
          </button>
          <button
            tabIndex={comTab ? 0 : -1}
            title="Mover para a lixeira"
            aria-label={'Mover para a lixeira: ' + nome}
            onClick={(e) => parar(e, () => acoes.paraLixeira(id))}
          >
            <span aria-hidden="true">🗑</span>
          </button>
        </span>
      </div>
    )
  }

  return (
    <aside className="lateral" aria-label="Barra lateral">
      <div className="logo">
        <span aria-hidden="true">📓</span> Meu Caderno
      </div>
      <button
        className="busca botao-busca"
        onClick={acoes.abrirBusca}
        aria-keyshortcuts="Control+K"
      >
        <span aria-hidden="true">🔍</span> Buscar <kbd>Ctrl+K</kbd>
      </button>
      <button
        className="lat-botao"
        onClick={() => acoes.novaPagina(null)}
        aria-keyshortcuts="Control+N"
      >
        <span aria-hidden="true">＋</span> Nova página
      </button>

      <div className="lista" ref={lista} onBlur={sairDaArvore}>
        {qtdFavoritos > 0 && (
          <>
            <div className="secao" id="secao-favoritos">
              Favoritos
            </div>
            <div role="tree" aria-labelledby="secao-favoritos">
              {visiveis.slice(0, qtdFavoritos).map((v) => item(v))}
            </div>
          </>
        )}
        <div
          id="secao-paginas"
          className={'secao' + (arrastando ? ' soltar-raiz' : '')}
          title={arrastando ? 'Solte aqui para mover para o nível principal' : undefined}
          onDragOver={(e) => arrastando && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (arrastando) acoes.mover(arrastando, null, 'raiz')
            fimArraste()
          }}
        >
          Páginas
        </div>
        <div role="tree" aria-labelledby="secao-paginas">
          {visiveis.slice(qtdFavoritos).map((v) => item(v))}
        </div>
        <span id="dica-recortada" hidden>
          Recortada — cole para mover
        </span>
      </div>

      <div className="rodape-lateral">
        <button
          className={'lat-botao' + (vendoLixeira ? ' ativo' : '')}
          onClick={acoes.verLixeira}
          aria-current={vendoLixeira ? 'page' : undefined}
        >
          <span aria-hidden="true">🗑</span> Lixeira{' '}
          {qtdLixeira > 0 && (
            <span className="contador" aria-label={`(${qtdLixeira} na lixeira)`}>
              {qtdLixeira}
            </span>
          )}
        </button>
        <button className="lat-botao" onClick={acoes.abrirConfig} aria-keyshortcuts="Control+,">
          <span aria-hidden="true">⚙</span> Configurações
        </button>
      </div>
    </aside>
  )
})
