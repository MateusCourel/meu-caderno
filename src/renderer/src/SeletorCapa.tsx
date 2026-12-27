import { useEffect, useRef, useState } from 'react'
import { enviarArquivo } from './anexos'
import { CaixaAviso } from './CaixaAviso'
import { GRADIENTES } from './capas'
import { useSegurarRoda } from './rodaNoPainel'

/* ================= janela de escolha ================= */
type Aba = 'galeria' | 'enviar' | 'web'

/* ===== arrastar imagem (1.2, rodada 2) =====
   - Aba "Do computador": arquivo de imagem do Explorador (além do botão)
   - Aba "Web": imagem arrastada do navegador ou de outro programa. Se vier o ARQUIVO, usa como o
     "Do computador"; se vier só o LINK, baixa pelo caminho seguro de sempre (main/download.ts:
     só http/https, tamanho, tipo e assinatura dos bytes)
   - Arquivo: os mesmos tipos de imagem que o download aceita e no máximo 25 MB (o mesmo limite do
     download); depois, a mesma compressão para WebP e o mesmo anexo no cofre (enviarArquivo)
   - Enquanto a janela está aberta, soltar FORA da área não faz nada (nem vai para o editor
     embaixo, nem abre o arquivo na janela) */
const TIPOS_IMAGEM = /^image\/(png|jpeg|gif|webp|avif|bmp|svg\+xml)$/
const TAMANHO_MAXIMO = 25 * 1024 * 1024
const NAO_E_IMAGEM =
  'Isso não é uma imagem. Arraste uma imagem PNG, JPEG, GIF, WebP, AVIF, BMP ou SVG.'

/** o que veio no arraste: um arquivo, um link de imagem ou nada que sirva */
type Solto = { arquivo: File } | { link: string } | { erro: string }

/** confere um arquivo de imagem (tipo e tamanho) */
function conferirArquivoImagem(f: File): string | null {
  if (!TIPOS_IMAGEM.test(f.type)) return NAO_E_IMAGEM
  if (f.size > TAMANHO_MAXIMO) return 'A imagem passa de 25 MB. Escolha uma imagem menor.'
  if (f.size === 0) return 'O arquivo está vazio.'
  return null
}

/** lê o que foi solto. `aceitaLink`: só a aba Web baixa da internet */
function lerSolto(dt: DataTransfer, aceitaLink: boolean): Solto {
  const arquivos = [...dt.files]
  if (arquivos.length) {
    const img = arquivos.find((f) => TIPOS_IMAGEM.test(f.type)) ?? arquivos[0]
    const erro = conferirArquivoImagem(img)
    return erro ? { erro } : { arquivo: img }
  }
  if (!aceitaLink) return { erro: 'Arraste um arquivo de imagem do computador.' }
  // navegador: a imagem vem como link (text/uri-list) e como HTML com <img src>
  const candidatos: string[] = []
  const html = dt.getData('text/html')
  if (html) {
    const img = new DOMParser().parseFromString(html, 'text/html').querySelector('img[src]')
    if (img) candidatos.push(img.getAttribute('src') ?? '')
  }
  for (const l of dt.getData('text/uri-list').split(/\r?\n/))
    if (l.trim() && !l.startsWith('#')) candidatos.push(l.trim())
  candidatos.push(dt.getData('text/plain').trim())
  const link = candidatos.find((c) => /^https?:\/\//i.test(c) && c.length <= 8192)
  if (link) return { link }
  if (candidatos.some((c) => /^data:image\//i.test(c)))
    return { erro: 'Essa imagem não tem um link. Salve-a no computador e arraste o arquivo.' }
  return { erro: NAO_E_IMAGEM }
}

/** área de soltar: destaque ao passar por cima (o contador evita piscar entre os filhos) */
function AreaSoltar({
  texto,
  aceitaLink,
  desativada,
  onSolto
}: {
  texto: string
  aceitaLink: boolean
  desativada: boolean
  onSolto: (s: Solto) => void
}): React.JSX.Element {
  const [sobre, setSobre] = useState(false)
  const dentro = useRef(0)
  return (
    <div
      className={'area-soltar' + (sobre ? ' sobre' : '')}
      data-area-soltar=""
      onDragEnter={(e) => {
        e.preventDefault()
        dentro.current++
        setSobre(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = desativada ? 'none' : 'copy'
      }}
      onDragLeave={() => {
        dentro.current = Math.max(0, dentro.current - 1)
        if (!dentro.current) setSobre(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        dentro.current = 0
        setSobre(false)
        if (!desativada) onSolto(lerSolto(e.dataTransfer, aceitaLink))
      }}
    >
      <span aria-hidden="true">⬇</span> {texto}
    </div>
  )
}

const limparTermo = (t: string): string =>
  t
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/* ===== a última busca de cada página (1.2, rodada 1b) =====
   - o TERMO fica no localStorage da interface (pasta de dados do app, como "ultimaPagina"):
     continua depois de fechar o app, mas nunca vai para o cofre nem para o backup. Só o termo e o
     id da página; no máximo MAX_TERMOS páginas (as mais antigas saem)
   - os RESULTADOS ficam só na memória, enquanto o app está aberto: reabrir a Galeria na mesma
     página não busca de novo. Depois de reabrir o app, busca uma vez com o termo lembrado
   - termo igual ao título (a sugestão) ou vazio: nada é guardado, e a Galeria volta a sugerir pelo
     título (que pode ter mudado) */
interface BuscaDaSessao {
  termo: string
  fotos: FotoBusca[]
  pagina: number
  temMais: boolean
  fonte: string
}
const naSessao = new Map<string, BuscaDaSessao>()
const CHAVE_TERMOS = 'buscaDeCapa'
const MAX_TERMOS = 200
function termosGuardados(): Record<string, string> {
  try {
    const o: unknown = JSON.parse(localStorage.getItem(CHAVE_TERMOS) || '{}')
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, string>) : {}
  } catch {
    return {}
  }
}
function lembrarTermo(pagina: string, termo: string, sugestao: string): void {
  const t = termosGuardados()
  delete t[pagina] // volta para o fim: a ordem é a do uso
  if (termo && termo !== sugestao) t[pagina] = termo
  const chaves = Object.keys(t)
  for (const k of chaves.slice(0, Math.max(0, chaves.length - MAX_TERMOS))) delete t[k]
  try {
    localStorage.setItem(CHAVE_TERMOS, JSON.stringify(t))
  } catch {
    /* sem espaço: só não lembra */
  }
}

const limparErro = (e: unknown): string =>
  (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export default function SeletorCapa({
  paginaId,
  titulo,
  onEscolher,
  onFechar
}: {
  paginaId: string
  titulo: string
  onEscolher: (c: Capa) => void
  onFechar: () => void
}): React.JSX.Element {
  const sugestao = limparTermo(titulo)
  // a última busca desta página (ou o título), e os resultados dela se ainda estão na memória
  const [inicial] = useState(() => {
    const termoInicial = termosGuardados()[paginaId] ?? sugestao
    const s = naSessao.get(paginaId)
    return { termo: termoInicial, sessao: s && s.termo === termoInicial ? s : undefined }
  })
  const [aba, setAba] = useState<Aba>('galeria')
  const [termo, setTermo] = useState(inicial.termo)
  const [buscado, setBuscado] = useState(inicial.sessao?.termo ?? '')
  const [fotos, setFotos] = useState<FotoBusca[]>(inicial.sessao?.fotos ?? [])
  const [pagina, setPagina] = useState(inicial.sessao?.pagina ?? 0)
  const [temMais, setTemMais] = useState(inicial.sessao?.temMais ?? false)
  const [fonte, setFonte] = useState(inicial.sessao?.fonte ?? '')
  const [conectado, setConectado] = useState(true)
  const [avisoChave, setAvisoChave] = useState('') // chave salva que não pôde ser lida
  const [chave, setChave] = useState('')
  const [link, setLink] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const caixa = useRef<HTMLDivElement>(null)
  // roda do mouse: rola a janela da capa e, no fim da lista, não passa para a página (rodaNoPainel.ts)
  useSegurarRoda(caixa, { soNaCaixa: true })
  const escolherArquivo = useRef<HTMLInputElement>(null)

  // enquanto a janela está aberta, soltar fora da área de soltar não faz nada: nem insere a
  // imagem no editor embaixo, nem abre o arquivo (captura: antes do editor)
  useEffect(() => {
    const foraDaArea = (e: DragEvent): void => {
      if (e.target instanceof Element && e.target.closest('[data-area-soltar]')) return
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', foraDaArea, true)
    window.addEventListener('drop', foraDaArea, true)
    return () => {
      window.removeEventListener('dragover', foraDaArea, true)
      window.removeEventListener('drop', foraDaArea, true)
    }
  }, [])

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
      const todas = pag === 1 ? r.fotos : [...(naSessao.get(paginaId)?.fotos ?? fotos), ...r.fotos]
      setFotos(todas)
      setPagina(pag)
      setTemMais(r.temMais)
      setFonte(r.fonte)
      setBuscado(t)
      naSessao.set(paginaId, {
        termo: t,
        fotos: todas,
        pagina: pag,
        temMais: r.temMais,
        fonte: r.fonte
      })
      if (pag === 1) lembrarTermo(paginaId, t, sugestao)
    } catch (e) {
      setErro(limparErro(e))
      if (pag === 1) setFotos([])
    } finally {
      setOcupado('')
    }
  }

  // ao abrir: já busca pela última busca da página (ou pelo título), se não está na memória
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial ao abrir (ver ROADMAP, item 12)
    if (!inicial.sessao) void buscar(inicial.termo, 1)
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
    const problema = conferirArquivoImagem(arquivo)
    if (problema) {
      setErro(problema)
      return
    }
    setOcupado('Guardando imagem…')
    setErro('')
    try {
      onEscolher({ tipo: 'imagem', valor: await enviarArquivo(arquivo), posY: 50 })
    } catch (e) {
      setErro('Não consegui guardar a imagem: ' + limparErro(e))
    } finally {
      setOcupado('')
    }
  }

  const usarSolto = (s: Solto): void => {
    if ('erro' in s) setErro(s.erro)
    else if ('arquivo' in s) void usarArquivo(s.arquivo)
    else void usarImagemDaWeb(s.link)
  }

  return (
    <div
      className="seletor-capa"
      ref={caixa}
      role="dialog"
      aria-label="Escolher capa"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="abas">
        {(['galeria', 'enviar', 'web'] as Aba[]).map((a) => (
          <button key={a} className={aba === a ? 'sel' : ''} onClick={() => setAba(a)}>
            {a === 'galeria' ? 'Galeria' : a === 'enviar' ? 'Do computador' : 'Web'}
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
            {sugestao && buscado !== sugestao && !ocupado && (
              <button
                type="button"
                className="botao-titulo"
                onClick={() => {
                  setTermo(sugestao)
                  void buscar(sugestao, 1)
                }}
              >
                Buscar pelo título
              </button>
            )}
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
          {/* botão de verdade (o <label> não recebia o foco pelo Tab) */}
          <button
            type="button"
            className="botao primario"
            disabled={!!ocupado}
            onClick={() => escolherArquivo.current?.click()}
          >
            Escolher imagem…
          </button>
          <input
            ref={escolherArquivo}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void usarArquivo(e.target.files?.[0])
              e.target.value = '' // escolher o mesmo arquivo de novo também avisa
            }}
          />
          <AreaSoltar
            texto="ou arraste um arquivo de imagem para cá"
            aceitaLink={false}
            desativada={!!ocupado}
            onSolto={usarSolto}
          />
          <p className="sutil">
            A imagem é reduzida e comprimida automaticamente antes de ir para o cofre.
          </p>
        </div>
      )}

      {aba === 'web' && (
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
          <AreaSoltar
            texto="ou arraste uma imagem do navegador ou de outro programa para cá"
            aceitaLink
            desativada={!!ocupado}
            onSolto={usarSolto}
          />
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
