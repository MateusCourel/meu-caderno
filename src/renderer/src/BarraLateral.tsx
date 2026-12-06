import { useState } from 'react'
import type { ReactNode, MouseEvent, DragEvent } from 'react'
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
}

interface Props {
  indice: Indice
  atual: string | null
  expandidos: Set<string>
  vendoLixeira: boolean
  acoes: AcoesBarra
}

export default function BarraLateral({
  indice,
  atual,
  expandidos,
  vendoLixeira,
  acoes
}: Props): React.JSX.Element {
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<{ id: string; pos: PosicaoSoltar } | null>(null)
  // subpáginas recortadas (Ctrl+X) e ainda não coladas: tracejado sutil, como no editor
  const recortadas = useRecortadas()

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

  const item = (id: string, nivel: number, arvore: boolean, prefixo: string): ReactNode => {
    const p = indice.paginas[id]
    if (!p) return null
    const filhos = arvore ? vivas(p.filhos) : []
    const aberto = expandidos.has(id)
    const marcado = arvore && alvo?.id === id ? ' soltar-' + alvo.pos : ''
    const recortada = recortadas.has(id)
    return (
      <div key={prefixo + id}>
        <div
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
          <button
            className="seta"
            onClick={(e) => parar(e, () => filhos.length && acoes.alternarExpandido(id))}
          >
            {filhos.length ? (aberto ? '▾' : '▸') : ''}
          </button>
          <span className="ic">{p.icone}</span>
          {/* nome cortado com "…": o inteiro aparece na dica (a da recortada fica no item) */}
          <span className="tt" title={recortada ? undefined : p.titulo || 'Sem título'}>
            {p.titulo || 'Sem título'}
          </span>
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

  return (
    <aside className="lateral">
      <div className="logo">📓 Meu Caderno</div>
      <button className="busca botao-busca" onClick={acoes.abrirBusca}>
        🔍 Buscar <kbd>Ctrl+K</kbd>
      </button>
      <button className="lat-botao" onClick={() => acoes.novaPagina(null)}>
        ＋ Nova página
      </button>

      <div className="lista">
        {favoritos.length > 0 && (
          <>
            <div className="secao">Favoritos</div>
            {favoritos.map((p) => item(p.id, 0, false, 'f-'))}
          </>
        )}
        <div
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
        {vivas(indice.raiz).map((id) => item(id, 0, true, 'a-'))}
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
