import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as TeclaReact } from 'react'
import { buscar, carregarBusca } from './busca'

/* =========================================================
   BUSCA RÁPIDA / CENTRAL DE COMANDOS (Ctrl+K)
   ========================================================= */
interface Props {
  indice: Indice
  onAbrir: (id: string) => void
  onNova: (titulo: string) => void
  onConfig: () => void
  /** abre o painel "Atalhos do teclado" */
  onAtalhos: () => void
  onAlternarTema: () => void
  onFechar: () => void
}

type Item =
  | { tipo: 'pagina'; id: string; caminho: string; trecho: [string, string, string] | null }
  | { tipo: 'acao'; icone: string; nome: string; executar: () => void }

export default function Paleta({
  indice,
  onAbrir,
  onNova,
  onConfig,
  onAtalhos,
  onAlternarTema,
  onFechar
}: Props): React.JSX.Element {
  const [consulta, setConsulta] = useState('')
  const [sel, setSel] = useState(0)
  const [pronto, setPronto] = useState(false)
  const lista = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void carregarBusca().then(() => setPronto(true))
  }, [])

  const itens = useMemo<Item[]>(() => {
    const paginas: Item[] = buscar(indice, consulta).map((r) => ({ tipo: 'pagina', ...r }))
    const q = consulta.trim()
    const acoes: Item[] = [
      {
        tipo: 'acao',
        icone: '＋',
        nome: q ? `Criar página "${q}"` : 'Nova página',
        executar: () => onNova(q)
      },
      { tipo: 'acao', icone: '🌓', nome: 'Alternar tema claro/escuro', executar: onAlternarTema },
      { tipo: 'acao', icone: '⚙', nome: 'Abrir configurações', executar: onConfig },
      { tipo: 'acao', icone: '⌨', nome: 'Atalhos do teclado', executar: onAtalhos }
    ]
    const acoesFiltradas = q
      ? acoes.filter(
          (a, i) => i === 0 || (a.tipo === 'acao' && a.nome.toLowerCase().includes(q.toLowerCase()))
        )
      : acoes
    return [...paginas, ...acoesFiltradas]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indice, consulta, pronto])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- volta a seleção ao topo quando a busca muda (ver ROADMAP, item 12)
  useEffect(() => setSel(0), [consulta])
  useEffect(() => {
    lista.current?.querySelector('.resultado.sel')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const escolher = (item: Item | undefined): void => {
    if (!item) return
    onFechar()
    if (item.tipo === 'pagina') onAbrir(item.id)
    else item.executar()
  }

  const teclas = (e: TeclaReact): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(itens.length - 1, s + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(0, s - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      escolher(itens[sel])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onFechar()
    }
  }

  const primeiraAcao = itens.findIndex((i) => i.tipo === 'acao')

  return (
    <div className="fundo-paleta" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="paleta">
        <input
          autoFocus
          className="paleta-campo"
          placeholder="Buscar em todas as páginas ou digitar um comando…"
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          onKeyDown={teclas}
        />
        <div className="paleta-lista" ref={lista}>
          {!consulta.trim() && primeiraAcao !== 0 && (
            <div className="secao">Editadas recentemente</div>
          )}
          {consulta.trim() && primeiraAcao === 0 && (
            <div className="sutil pad">{pronto ? 'Nenhuma página encontrada.' : 'Carregando…'}</div>
          )}
          {itens.map((item, n) => {
            const cabecalho = n === primeiraAcao ? <div className="secao">Ações</div> : null
            if (item.tipo === 'acao') {
              return (
                <div key={'a' + n}>
                  {cabecalho}
                  <div
                    className={'resultado' + (n === sel ? ' sel' : '')}
                    onMouseMove={() => setSel(n)}
                    onClick={() => escolher(item)}
                  >
                    <span className="res-icone">{item.icone}</span>
                    <span className="res-titulo">{item.nome}</span>
                  </div>
                </div>
              )
            }
            const p = indice.paginas[item.id]
            return (
              <div
                key={item.id}
                className={'resultado' + (n === sel ? ' sel' : '')}
                onMouseMove={() => setSel(n)}
                onClick={() => escolher(item)}
              >
                <span className="res-icone">{p?.icone || '📄'}</span>
                <span className="res-corpo">
                  <span className="res-titulo">
                    {p?.titulo || 'Sem título'}
                    {item.caminho && <small> — {item.caminho}</small>}
                  </span>
                  {item.trecho && (
                    <span className="res-trecho">
                      {item.trecho[0]}
                      <mark>{item.trecho[1]}</mark>
                      {item.trecho[2]}
                    </span>
                  )}
                </span>
              </div>
            )
          })}
        </div>
        <div className="paleta-rodape">↑↓ navegar · Enter abrir · Esc fechar</div>
      </div>
    </div>
  )
}
