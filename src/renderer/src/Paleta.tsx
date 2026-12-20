import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as TeclaReact } from 'react'
import { buscar, carregarBusca } from './busca'
import { usePrenderFoco } from './prenderFoco'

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
  /** abre a janela "Novidades da versão" */
  onNovidades: () => void
  /** abre "Medir desempenho" */
  onDesempenho: () => void
  /** abre "Restaurar uma página de um backup" */
  onRestaurarPagina: () => void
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
  onNovidades,
  onDesempenho,
  onRestaurarPagina,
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
      { tipo: 'acao', icone: '⌨', nome: 'Atalhos do teclado', executar: onAtalhos },
      { tipo: 'acao', icone: '✨', nome: 'Novidades da versão', executar: onNovidades },
      { tipo: 'acao', icone: '⏱', nome: 'Medir desempenho', executar: onDesempenho },
      {
        tipo: 'acao',
        icone: '↺',
        nome: 'Restaurar página de um backup',
        executar: onRestaurarPagina
      }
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
  // diálogo com foco preso (prenderFoco.ts); o campo é uma caixa de combinação (combobox) e o
  // resultado escolhido com ↑↓ é anunciado pelo leitor de tela (aria-activedescendant)
  const caixa = useRef<HTMLDivElement>(null)
  usePrenderFoco(caixa, onFechar)
  const idLista = useId()

  return (
    <div className="fundo-paleta" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div ref={caixa} className="paleta" role="dialog" aria-modal="true" aria-label="Buscar">
        <input
          data-foco-inicial
          className="paleta-campo"
          placeholder="Buscar em todas as páginas ou digitar um comando…"
          aria-label="Buscar em todas as páginas ou digitar um comando"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={idLista}
          aria-activedescendant={itens[sel] ? `${idLista}-${sel}` : undefined}
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          onKeyDown={teclas}
        />
        <div
          className="paleta-lista"
          ref={lista}
          id={idLista}
          role="listbox"
          aria-label="Resultados"
        >
          {!consulta.trim() && primeiraAcao !== 0 && (
            <div className="secao" role="presentation">
              Editadas recentemente
            </div>
          )}
          {consulta.trim() && primeiraAcao === 0 && (
            <div className="sutil pad" role="status">
              {pronto ? 'Nenhuma página encontrada.' : 'Carregando…'}
            </div>
          )}
          {itens.map((item, n) => {
            const cabecalho =
              n === primeiraAcao ? (
                <div className="secao" role="presentation">
                  Ações
                </div>
              ) : null
            if (item.tipo === 'acao') {
              return (
                <div key={'a' + n} role="none">
                  {cabecalho}
                  <div
                    className={'resultado' + (n === sel ? ' sel' : '')}
                    id={`${idLista}-${n}`}
                    role="option"
                    aria-selected={n === sel}
                    onMouseMove={() => setSel(n)}
                    onClick={() => escolher(item)}
                  >
                    <span className="res-icone" aria-hidden="true">
                      {item.icone}
                    </span>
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
                id={`${idLista}-${n}`}
                role="option"
                aria-selected={n === sel}
                onMouseMove={() => setSel(n)}
                onClick={() => escolher(item)}
              >
                <span className="res-icone" aria-hidden="true">
                  {p?.icone || '📄'}
                </span>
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
        <div className="paleta-rodape" aria-hidden="true">
          ↑↓ navegar · Enter abrir · Esc fechar
        </div>
      </div>
    </div>
  )
}
