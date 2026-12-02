import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  abrirPagina,
  lerIndice,
  linkDoArquivo,
  restaurarDaLixeira,
  situacaoDaPagina,
  useIndice
} from './subpaginas'
import { esquecerAvisoDaLixeira } from './moverBlocos'

/* =========================================================
   BLOCO "PÁGINA" (página dentro da página, como no Notion) — tipo "pagina"
   - guarda só o id da página (prop "pagina"); ícone e título vêm do índice e mudam na hora
   - clicar abre a página
   - página na Lixeira: "Na Lixeira" + Restaurar; excluída de vez: "Página excluída" apagado
   - fora do editor (exportar, colar em outro programa): "📄 Título" com link para
     "Título.md" (no HTML exportado o link vai para "Título.html")
   A definição do bloco está em pagina.ts; as ações (criar pelo "/", Transformar em Página,
   Excluir → Lixeira) em acoesPagina.ts.
   ========================================================= */

/** ícone dos menus ("/", "Transformar em"): folha com a ponta dobrada */
export function IconePagina({ size = 16 }: { size?: number | string }): React.JSX.Element {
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
      <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h4" />
    </svg>
  )
}

export interface PropsPagina {
  block: { id: string; props: { pagina?: string } }
}

/** eventos nativos (mousedown/click) no elemento: o ProseMirror não vê o clique, então o
 *  cursor e a seleção não mudam (como no emoji do Destaque) */
function useClique(acao: () => void): React.RefObject<HTMLButtonElement | null> {
  const ref = useRef<HTMLButtonElement>(null)
  const acaoRef = useRef(acao)
  useLayoutEffect(() => {
    acaoRef.current = acao
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const segurar = (e: MouseEvent): void => {
      if (e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
    }
    const clicar = (e: MouseEvent): void => {
      if (e.button !== 0) return
      segurar(e)
      acaoRef.current()
    }
    el.addEventListener('mousedown', segurar)
    el.addEventListener('click', clicar)
    return () => {
      el.removeEventListener('mousedown', segurar)
      el.removeEventListener('click', clicar)
    }
  }, [])
  return ref
}

/** o bloco dentro do editor */
export function BlocoPagina({ block }: PropsPagina): React.JSX.Element {
  const indice = useIndice()
  const id = block.props.pagina ?? ''
  const s = situacaoDaPagina(indice, id)
  const abrir = useClique(() => {
    if (s.estado === 'ok') abrirPagina(id)
  })
  const restaurar = useClique(() => {
    restaurarDaLixeira([id])
    esquecerAvisoDaLixeira([id]) // o "Desfazer" do aviso não tem mais o que desfazer
  })

  if (s.estado === 'excluida')
    return (
      <div className="bloco-pagina excluida" contentEditable={false}>
        <span className="bloco-pagina-link">
          <span className="bloco-pagina-icone">📄</span>
          <span className="bloco-pagina-titulo">Página excluída</span>
        </span>
      </div>
    )

  const { icone, titulo } = s.meta
  return (
    <div
      className={'bloco-pagina' + (s.estado === 'lixeira' ? ' na-lixeira' : '')}
      contentEditable={false}
    >
      <button
        ref={abrir}
        type="button"
        className="bloco-pagina-link"
        title={s.estado === 'ok' ? 'Abrir a página' : undefined}
        disabled={s.estado !== 'ok'}
      >
        <span className="bloco-pagina-icone">{icone || '📄'}</span>
        <span className="bloco-pagina-titulo">{titulo || 'Sem título'}</span>
      </button>
      {s.estado === 'lixeira' && (
        <>
          <span className="bloco-pagina-aviso">Na Lixeira</span>
          <button ref={restaurar} type="button" className="bloco-pagina-restaurar">
            Restaurar
          </button>
        </>
      )}
    </div>
  )
}

/** fora do editor (exportar, colar em outro programa): "📄 Título" com link para o arquivo */
export function PaginaExterna({ block }: PropsPagina): React.JSX.Element {
  const s = situacaoDaPagina(lerIndice(), block.props.pagina ?? '')
  if (s.estado === 'excluida') return <p>📄 Página excluída</p>
  const titulo = s.meta.titulo || 'Sem título'
  return (
    <p>
      <a href={linkDoArquivo(titulo)} data-subpagina="">
        {'📄 ' + titulo}
      </a>
    </p>
  )
}
