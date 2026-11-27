import { useState } from 'react'
import type { ReactNode, MouseEvent } from 'react'
import { naLixeira } from './util'

export interface AcoesBarra {
  abrir: (id: string) => void
  novaPagina: (pai?: string | null) => void
  paraLixeira: (id: string) => void
  alternarFavorito: (id: string) => void
  alternarExpandido: (id: string) => void
  verLixeira: () => void
  abrirConfig: () => void
}

interface Props {
  indice: Indice
  atual: string | null
  expandidos: Set<string>
  vendoLixeira: boolean
  acoes: AcoesBarra
}

export default function BarraLateral({ indice, atual, expandidos, vendoLixeira, acoes }: Props) {
  const [filtro, setFiltro] = useState('')
  const vivas = (ids: string[]): string[] =>
    ids.filter((id) => indice.paginas[id] && !indice.paginas[id].lixeira)
  const paginas = Object.values(indice.paginas)
  const favoritos = paginas.filter((p) => p.favorito && !naLixeira(indice, p.id))
  const qtdLixeira = paginas.filter((p) => p.lixeira).length

  const parar = (e: MouseEvent, f: () => unknown): void => {
    e.stopPropagation()
    f()
  }

  const item = (id: string, nivel: number, arvore: boolean, prefixo: string): ReactNode => {
    const p = indice.paginas[id]
    if (!p) return null
    const filhos = arvore ? vivas(p.filhos) : []
    const aberto = expandidos.has(id)
    return (
      <div key={prefixo + id}>
        <div
          className={'item' + (id === atual && !vendoLixeira ? ' ativo' : '')}
          style={{ paddingLeft: 6 + nivel * 14 }}
          onClick={() => acoes.abrir(id)}
        >
          <button
            className="seta"
            onClick={(e) => parar(e, () => filhos.length && acoes.alternarExpandido(id))}
          >
            {filhos.length ? (aberto ? '▾' : '▸') : ''}
          </button>
          <span className="ic">{p.icone}</span>
          <span className="tt">{p.titulo || 'Sem título'}</span>
          <span className="acoes">
            <button
              title={p.favorito ? 'Tirar dos favoritos' : 'Favoritar'}
              onClick={(e) => parar(e, () => acoes.alternarFavorito(id))}
            >
              {p.favorito ? '★' : '☆'}
            </button>
            <button title="Nova subpágina" onClick={(e) => parar(e, () => acoes.novaPagina(id))}>
              ＋
            </button>
            <button
              title="Mover para a lixeira"
              onClick={(e) => parar(e, () => acoes.paraLixeira(id))}
            >
              🗑
            </button>
          </span>
        </div>
        {arvore && aberto && filhos.map((f) => item(f, nivel + 1, true, prefixo))}
      </div>
    )
  }

  const busca = filtro.trim().toLowerCase()
  const encontrados = busca
    ? paginas.filter(
        (p) => !naLixeira(indice, p.id) && (p.titulo || 'sem título').toLowerCase().includes(busca)
      )
    : []

  return (
    <aside className="lateral">
      <div className="logo">📓 Meu Caderno</div>
      <input
        className="busca"
        placeholder="🔍 Buscar página..."
        value={filtro}
        onChange={(e) => setFiltro(e.target.value)}
      />
      <button className="lat-botao" onClick={() => acoes.novaPagina(null)}>
        ＋ Nova página
      </button>

      <div className="lista">
        {busca ? (
          encontrados.length ? (
            encontrados.map((p) => item(p.id, 0, false, 'b-'))
          ) : (
            <div className="sutil pad">Nada encontrado</div>
          )
        ) : (
          <>
            {favoritos.length > 0 && (
              <>
                <div className="secao">Favoritos</div>
                {favoritos.map((p) => item(p.id, 0, false, 'f-'))}
              </>
            )}
            <div className="secao">Páginas</div>
            {vivas(indice.raiz).map((id) => item(id, 0, true, 'a-'))}
          </>
        )}
      </div>

      <div className="rodape-lateral">
        <button className={'lat-botao' + (vendoLixeira ? ' ativo' : '')} onClick={acoes.verLixeira}>
          🗑 Lixeira {qtdLixeira > 0 && <span className="contador">{qtdLixeira}</span>}
        </button>
        <button className="lat-botao" onClick={acoes.abrirConfig}>
          ⚙ Configurações
        </button>
      </div>
    </aside>
  )
}
