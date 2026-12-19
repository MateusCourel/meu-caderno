import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as MouseEventReact } from 'react'

/* a janela de escolher capa (galeria, enviar, link) só é carregada ao clicar em "Trocar capa":
   não pesa na abertura do app (SeletorCapa.tsx) */
const SeletorCapa = lazy(() => import('./SeletorCapa'))

function estiloCapa(c: Capa, posY: number): CSSProperties {
  if (c.tipo === 'gradiente') return { background: c.valor }
  return {
    backgroundImage: `url("${c.valor}")`,
    backgroundSize: 'cover',
    backgroundPosition: `center ${posY}%`
  }
}

interface Props {
  capa: Capa
  /** id da página (a Galeria lembra a última busca de cada página) */
  paginaId: string
  titulo: string
  onMudar: (c: Capa | undefined) => void
}

export default function CapaPagina({ capa, paginaId, titulo, onMudar }: Props): React.JSX.Element {
  const [seletor, setSeletor] = useState(false)
  const [reposicionando, setReposicionando] = useState(false)
  const [posY, setPosY] = useState(capa.posY ?? 50)
  const caixa = useRef<HTMLDivElement>(null)

  // eslint-disable-next-line react-hooks/set-state-in-effect -- acompanha a capa vinda de fora (ver ROADMAP, item 12)
  useEffect(() => setPosY(capa.posY ?? 50), [capa])

  // arrastar para cima/baixo para escolher qual parte da imagem aparece
  const iniciarArraste = (e: MouseEventReact): void => {
    if (!reposicionando) return
    e.preventDefault()
    const inicioY = e.clientY
    const inicioPos = posY
    const altura = caixa.current?.offsetHeight || 200
    const mover = (ev: MouseEvent): void => {
      const nova = inicioPos - ((ev.clientY - inicioY) / altura) * 100
      setPosY(Math.max(0, Math.min(100, nova)))
    }
    const soltar = (): void => {
      window.removeEventListener('mousemove', mover)
      window.removeEventListener('mouseup', soltar)
    }
    window.addEventListener('mousemove', mover)
    window.addEventListener('mouseup', soltar)
  }

  return (
    <div
      ref={caixa}
      className={'capa' + (reposicionando ? ' reposicionando' : '')}
      style={estiloCapa(capa, posY)}
      onMouseDown={iniciarArraste}
    >
      {reposicionando && <div className="capa-dica">Arraste a imagem para reposicionar</div>}
      <div className="capa-acoes" onMouseDown={(e) => e.stopPropagation()}>
        {reposicionando ? (
          <>
            <button
              onClick={() => {
                onMudar({ ...capa, posY: Math.round(posY) })
                setReposicionando(false)
              }}
            >
              Salvar posição
            </button>
            <button
              onClick={() => {
                setPosY(capa.posY ?? 50)
                setReposicionando(false)
              }}
            >
              Cancelar
            </button>
          </>
        ) : (
          <>
            <button onClick={() => setSeletor(!seletor)}>Trocar capa</button>
            {capa.tipo === 'imagem' && (
              <button onClick={() => setReposicionando(true)}>Reposicionar</button>
            )}
            <button onClick={() => onMudar(undefined)}>Remover</button>
          </>
        )}
      </div>
      {seletor && (
        <Suspense fallback={null}>
          <SeletorCapa
            paginaId={paginaId}
            titulo={titulo}
            onEscolher={(c) => {
              onMudar(c)
              setSeletor(false)
            }}
            onFechar={() => setSeletor(false)}
          />
        </Suspense>
      )}
    </div>
  )
}
