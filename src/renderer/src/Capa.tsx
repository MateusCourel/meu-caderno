import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as MouseEventReact } from 'react'
import { enviarArquivo } from './anexos'
import { CaixaAviso } from './CaixaAviso'
import { GRADIENTES } from './capas'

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
  titulo: string
  onMudar: (c: Capa | undefined) => void
}

export default function CapaPagina({ capa, titulo, onMudar }: Props): React.JSX.Element {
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
        <SeletorCapa
          titulo={titulo}
          onEscolher={(c) => {
            onMudar(c)
            setSeletor(false)
          }}
          onFechar={() => setSeletor(false)}
        />
      )}
    </div>
  )
}

/* ================= janela de escolha ================= */
type Aba = 'galeria' | 'enviar' | 'link'

const limparTermo = (t: string): string =>
  t
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const limparErro = (e: unknown): string =>
  (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

function SeletorCapa({
  titulo,
  onEscolher,
  onFechar
}: {
  titulo: string
  onEscolher: (c: Capa) => void
  onFechar: () => void
}): React.JSX.Element {
  const sugestao = limparTermo(titulo)
  const [aba, setAba] = useState<Aba>('galeria')
  const [termo, setTermo] = useState(sugestao)
  const [buscado, setBuscado] = useState('')
  const [fotos, setFotos] = useState<FotoBusca[]>([])
  const [pagina, setPagina] = useState(0)
  const [temMais, setTemMais] = useState(false)
  const [fonte, setFonte] = useState('')
  const [conectado, setConectado] = useState(true)
  const [avisoChave, setAvisoChave] = useState('') // chave salva que não pôde ser lida
  const [chave, setChave] = useState('')
  const [link, setLink] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const caixa = useRef<HTMLDivElement>(null)

  // fecha ao clicar fora
  useEffect(() => {
    const fora = (e: MouseEvent): void => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) onFechar()
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [onFechar])

  const buscar = async (t: string, pag: number): Promise<void> => {
    setOcupado(pag === 1 ? 'Buscando imagens…' : 'Carregando mais…')
    setErro('')
    try {
      const r = await window.api.buscarImagens(t, pag)
      setFotos((f) => (pag === 1 ? r.fotos : [...f, ...r.fotos]))
      setPagina(pag)
      setTemMais(r.temMais)
      setFonte(r.fonte)
      setBuscado(t)
    } catch (e) {
      setErro(limparErro(e))
      if (pag === 1) setFotos([])
    } finally {
      setOcupado('')
    }
  }

  // ao abrir: já busca pelo título da página
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial ao abrir (ver ROADMAP, item 12)
    void buscar(sugestao, 1)
    void window.api.bancoConectado().then((s) => {
      setConectado(s.conectado)
      setAvisoChave(s.aviso)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const conectarBanco = async (): Promise<void> => {
    setOcupado('Testando a chave…')
    setErro('')
    try {
      const s = await window.api.salvarChaveBanco(chave.trim())
      setConectado(s.conectado)
      setAvisoChave(s.aviso)
      setChave('')
      await buscar(termo.trim(), 1)
    } catch (e) {
      setErro(limparErro(e))
      setOcupado('')
    }
  }

  const desconectarBanco = async (): Promise<void> => {
    const s = await window.api.salvarChaveBanco('')
    setConectado(s.conectado)
    setAvisoChave(s.aviso)
    await buscar(termo.trim(), 1)
  }

  // baixa a imagem, comprime e guarda no cofre (funciona offline depois)
  const usarImagemDaWeb = async (url: string): Promise<void> => {
    setOcupado('Baixando imagem…')
    setErro('')
    try {
      const r = await window.api.baixarImagem(url)
      const arquivo = new File([new Uint8Array(r.dados)], 'capa', { type: r.tipo })
      onEscolher({ tipo: 'imagem', valor: await enviarArquivo(arquivo), posY: 50 })
    } catch (e) {
      setErro(limparErro(e))
    } finally {
      setOcupado('')
    }
  }

  const usarArquivo = async (arquivo: File | undefined): Promise<void> => {
    if (!arquivo) return
    setOcupado('Guardando imagem…')
    try {
      onEscolher({ tipo: 'imagem', valor: await enviarArquivo(arquivo), posY: 50 })
    } finally {
      setOcupado('')
    }
  }

  return (
    <div className="seletor-capa" ref={caixa} onMouseDown={(e) => e.stopPropagation()}>
      <div className="abas">
        {(['galeria', 'enviar', 'link'] as Aba[]).map((a) => (
          <button key={a} className={aba === a ? 'sel' : ''} onClick={() => setAba(a)}>
            {a === 'galeria' ? 'Galeria' : a === 'enviar' ? 'Do computador' : 'Link'}
          </button>
        ))}
      </div>

      {aba === 'galeria' && (
        <>
          <form
            className="busca-capa"
            onSubmit={(e) => {
              e.preventDefault()
              void buscar(termo.trim(), 1)
            }}
          >
            <input
              className="campo"
              placeholder="Buscar imagens (ex.: redes, natureza, café)"
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
            />
            <button className="botao primario" type="submit" disabled={!!ocupado}>
              Buscar
            </button>
          </form>

          <div className="rotulo">
            {buscado ? `Resultados para "${buscado}"` : 'Fotos aleatórias'}
            {buscado && buscado === sugestao ? ' — sugestão pelo título' : ''}
          </div>
          {fotos.length === 0 && !ocupado && !erro && (
            <p className="sutil">
              Nenhuma imagem encontrada. Tente outra palavra (às vezes em inglês funciona melhor).
            </p>
          )}
          <div className="grade-capas">
            {fotos.map((f) => (
              <button
                key={f.id}
                title={'Foto de ' + f.autor}
                style={{ backgroundImage: `url("${f.miniatura}")` }}
                onClick={() => usarImagemDaWeb(f.grande)}
              />
            ))}
          </div>
          {temMais && (
            <button
              className="botao mais"
              disabled={!!ocupado}
              onClick={() => buscar(buscado, pagina + 1)}
            >
              Carregar mais
            </button>
          )}

          {fonte === 'pixabay' && (
            <p className="credito">
              Imagens do{' '}
              <a href="https://pixabay.com" target="_blank" rel="noreferrer">
                Pixabay
              </a>{' '}
              ·{' '}
              <button className="link" onClick={desconectarBanco}>
                desconectar
              </button>
            </p>
          )}
          {fonte === 'openverse' && (
            <p className="credito">
              Imagens Creative Commons via Openverse — confira a licença antes de publicar.
            </p>
          )}

          {!conectado && (
            <div className="aviso-pexels">
              <strong>Quer fotos melhores?</strong> Conecte o Pixabay (grátis): crie uma conta, abra{' '}
              <a href="https://pixabay.com/api/docs/" target="_blank" rel="noreferrer">
                pixabay.com/api/docs
              </a>{' '}
              e copie a chave que aparece em “Parameters → key”.
              {avisoChave && <p className="aviso-chave">⚠ {avisoChave}</p>}
              <div className="busca-capa">
                <input
                  className="campo"
                  placeholder="Cole sua chave do Pixabay"
                  value={chave}
                  onChange={(e) => setChave(e.target.value)}
                />
                <button
                  className="botao"
                  disabled={!chave.trim() || !!ocupado}
                  onClick={conectarBanco}
                >
                  Conectar
                </button>
              </div>
            </div>
          )}

          <div className="rotulo">Cores e gradientes</div>
          <div className="grade-capas">
            {GRADIENTES.map((g) => (
              <button
                key={g}
                style={{ background: g }}
                onClick={() => onEscolher({ tipo: 'gradiente', valor: g })}
              />
            ))}
          </div>
        </>
      )}

      {aba === 'enviar' && (
        <div className="area-enviar">
          <label className="botao primario">
            Escolher imagem…
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => usarArquivo(e.target.files?.[0])}
            />
          </label>
          <p className="sutil">
            A imagem é reduzida e comprimida automaticamente antes de ir para o cofre.
          </p>
        </div>
      )}

      {aba === 'link' && (
        <div className="area-enviar">
          <input
            className="campo"
            placeholder="Cole o link de uma imagem (https://...)"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && link.trim() && usarImagemDaWeb(link.trim())}
          />
          <button
            className="botao primario"
            disabled={!link.trim() || !!ocupado}
            onClick={() => usarImagemDaWeb(link.trim())}
          >
            Usar imagem
          </button>
          <p className="sutil">
            A imagem é baixada e guardada no cofre — continua aparecendo mesmo sem internet.
          </p>
        </div>
      )}

      {ocupado && <p className="sutil">{ocupado}</p>}
      {erro && (
        <CaixaAviso como="p" className="erro" papel="alert" onFechar={() => setErro('')}>
          <span className="aviso-texto">{erro}</span>
        </CaixaAviso>
      )}
    </div>
  )
}
