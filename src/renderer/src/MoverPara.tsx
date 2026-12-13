import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as TeclaReact } from 'react'
import { caminhoAte, naLixeira } from './util'
import { useSaidaAnimada } from './animacao'
import { CaixaAviso } from './CaixaAviso'
import { usePrenderFoco } from './prenderFoco'
import type { AvisoMover } from './moverBlocos'
import {
  desfazerDoAviso,
  fecharAviso,
  fecharMoverPara,
  moverPara,
  pausarAviso,
  retomarAviso,
  useAvisoMover,
  useMoverPara
} from './moverBlocos'

/* =========================================================
   JANELINHA "MOVER PARA…" (menu dos ⠿ ou Ctrl+Shift+P) e o AVISO "Movido para … — Abrir"
   ========================================================= */

/** "Configuração" e "configuracao" casam: sem acentos e em minúsculas */
const normalizar = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

interface Opcao {
  id: string
  icone: string
  titulo: string
  caminho: string
}

/** páginas na ordem da barra lateral, sem a de origem e sem as que estão na Lixeira */
function opcoesDeDestino(indice: Indice, origem: string): Opcao[] {
  const saida: Opcao[] = []
  const visitar = (id: string): void => {
    const p = indice.paginas[id]
    if (!p || p.lixeira) return // na lixeira: some com as subpáginas
    if (id !== origem) {
      saida.push({
        id,
        icone: p.icone || '📄',
        titulo: p.titulo || 'Sem título',
        caminho: caminhoAte(indice, id)
          .slice(0, -1)
          .map((c) => c.titulo || 'Sem título')
          .join(' / ')
      })
    }
    p.filhos.forEach(visitar)
  }
  indice.raiz.forEach(visitar)
  return saida.filter((o) => !naLixeira(indice, o.id))
}

export function JanelaMoverPara({ indice }: { indice: Indice }): React.JSX.Element | null {
  const pedido = useMoverPara()
  if (!pedido) return null
  return <Janela key={pedido.origem + pedido.ids.join()} indice={indice} />
}

function Janela({ indice }: { indice: Indice }): React.JSX.Element | null {
  const pedido = useMoverPara()
  const [consulta, setConsulta] = useState('')
  const [sel, setSel] = useState(0)
  const lista = useRef<HTMLDivElement>(null)

  const opcoes = useMemo(() => {
    if (!pedido) return []
    const termos = normalizar(consulta).split(/\s+/).filter(Boolean)
    return opcoesDeDestino(indice, pedido.origem).filter((o) => {
      const alvo = normalizar(o.titulo + ' ' + o.caminho)
      return termos.every((t) => alvo.includes(t))
    })
  }, [indice, pedido, consulta])

  useEffect(() => {
    lista.current?.querySelector('.resultado.sel')?.scrollIntoView({ block: 'nearest' })
  }, [sel])
  // diálogo com foco preso (prenderFoco.ts), como a busca Ctrl+K
  const caixa = useRef<HTMLDivElement>(null)
  usePrenderFoco(caixa, fecharMoverPara)
  const idLista = useId()

  if (!pedido) return null

  const escolher = (o: Opcao | undefined): void => {
    if (!o) return
    fecharMoverPara()
    void moverPara(pedido, o.id)
  }

  const teclas = (e: TeclaReact): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(opcoes.length - 1, s + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(0, s - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      escolher(opcoes[sel])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      fecharMoverPara()
    }
  }

  const qtd = pedido.ids.length
  return (
    <div
      className="fundo-paleta"
      onMouseDown={(e) => e.target === e.currentTarget && fecharMoverPara()}
    >
      <div
        ref={caixa}
        className="paleta mover-para"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idLista + '-titulo'}
      >
        <div className="mover-para-titulo" id={idLista + '-titulo'}>
          Mover {qtd === 1 ? 'bloco' : `${qtd} blocos`} para…
        </div>
        <input
          data-foco-inicial
          className="paleta-campo"
          placeholder="Buscar página…"
          aria-label="Buscar página de destino"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={idLista}
          aria-activedescendant={opcoes[sel] ? `${idLista}-${sel}` : undefined}
          value={consulta}
          onChange={(e) => {
            setConsulta(e.target.value)
            setSel(0) // nova busca: volta para o primeiro resultado
          }}
          onKeyDown={teclas}
        />
        <div className="paleta-lista" ref={lista} id={idLista} role="listbox" aria-label="Páginas">
          {!opcoes.length && (
            <div className="sutil pad" role="status">
              Nenhuma página encontrada.
            </div>
          )}
          {opcoes.map((o, n) => (
            <div
              key={o.id}
              className={'resultado' + (n === sel ? ' sel' : '')}
              id={`${idLista}-${n}`}
              role="option"
              aria-selected={n === sel}
              onMouseMove={() => setSel(n)}
              onClick={() => escolher(o)}
            >
              <span className="res-icone" aria-hidden="true">
                {o.icone}
              </span>
              <span className="res-corpo">
                <span className="res-titulo">
                  {o.titulo}
                  {o.caminho && <small> — {o.caminho}</small>}
                </span>
              </span>
            </div>
          ))}
        </div>
        <div className="paleta-rodape" aria-hidden="true">
          ↑↓ navegar · Enter mover para o fim da página · Esc cancelar
        </div>
      </div>
    </div>
  )
}

/** aviso discreto no canto: "Movido para <página> — Desfazer · Abrir ×" (ou o erro).
 *  Some no tempo fixo (o mouse em cima não para; só o foco do teclado no aviso);
 *  trocar de página não o fecha nem reinicia.
 *  Aparece e some com animação suave (animacao.ts e estilo.css). */
export function AvisoMovido({
  indice,
  atual,
  onAbrir
}: {
  indice: Indice
  atual: string | null
  onAbrir: (id: string) => void
}): React.JSX.Element | null {
  const aviso = useAvisoMover()
  if (!aviso) return null
  // um aviso novo = componente novo: o anterior sai com animação e este entra
  return <Aviso key={aviso.n} aviso={aviso} indice={indice} atual={atual} onAbrir={onAbrir} />
}

function Aviso({
  aviso,
  indice,
  atual,
  onAbrir
}: {
  aviso: AvisoMover
  indice: Indice
  atual: string | null
  onAbrir: (id: string) => void
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement | HTMLParagraphElement>(null)
  useSaidaAnimada(ref, 'aviso-mover')
  const pagina = aviso.pagina ? indice.paginas[aviso.pagina] : undefined
  const abrir =
    aviso.abrir && indice.paginas[aviso.abrir] && aviso.abrir !== atual ? aviso.abrir : null
  // "Desfazer" do mover ou de outra ação (ex.: bloco "Página" excluído → Lixeira)
  const desfaz = !!aviso.movimento || !!aviso.desfazer
  const salvo = aviso.mostrarSalvo
  const exportado = aviso.exportado
  const temAcoes = desfaz || !!abrir || !!salvo
  // o tempo é do aviso do canto (moverBlocos.ts): o componente só pausa/retoma (foco do teclado)
  return (
    <CaixaAviso
      refCaixa={ref}
      className={'aviso-mover' + (aviso.tipo === 'erro' ? ' erro' : '')}
      classeFechar="aviso-mover-fechar"
      onFechar={fecharAviso}
      onPausar={pausarAviso}
      onRetomar={retomarAviso}
    >
      {exportado && (
        <>
          <span className="aviso-exportado">
            {aviso.texto}
            <span className="aviso-exportado-caminho">{exportado}</span>
          </span>
          <button
            className="aviso-exportado-abrir"
            onClick={() => void window.api.exportarAbrir(exportado)}
          >
            Abrir
          </button>
          <button
            className="aviso-mover-pasta"
            onClick={() => void window.api.exportarMostrar(exportado)}
          >
            Mostrar na pasta
          </button>
        </>
      )}
      {!exportado && (
        <span>
          {aviso.texto}
          {pagina && (
            <strong>
              {' '}
              {pagina.icone} {pagina.titulo || 'Sem título'}
            </strong>
          )}
          {aviso.depois && ' ' + aviso.depois}
          {temAcoes && ' —'}
        </span>
      )}
      {desfaz && (
        <button className="aviso-mover-desfazer" onClick={() => void desfazerDoAviso(aviso)}>
          Desfazer
        </button>
      )}
      {desfaz && abrir && <span className="aviso-mover-sep">·</span>}
      {abrir && (
        <button
          className="aviso-mover-abrir"
          onClick={() => {
            if (!desfaz) fecharAviso() // com "Desfazer", o aviso continua (vale de qualquer página)
            onAbrir(abrir)
          }}
        >
          Abrir
        </button>
      )}
      {salvo && (
        <button
          className="aviso-mover-pasta"
          onClick={() => {
            fecharAviso()
            void window.api.mostrarSalvo(salvo)
          }}
        >
          Mostrar na pasta
        </button>
      )}
    </CaixaAviso>
  )
}
