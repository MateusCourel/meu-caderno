import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import Painel from './Painel'

/* =========================================================
   RESTAURAR UMA PÁGINA DE UM BACKUP (1.1, rodada 4)
   Aberto pelas Configurações (Backup › "Restaurar uma página…"), pela busca Ctrl+K
   ("Restaurar página de um backup") e pela Lixeira ("Procurar num backup").
   1) escolher o backup (os da pasta de backup, do mais novo para o mais antigo)
   2) escolher a página na árvore do backup (com busca pelo título), com prévia só de leitura
      e como ela está no caderno de hoje
   3) restaurar: sempre uma CÓPIA NOVA (main/restaurarPagina.ts), com ou sem as subpáginas
   A tela só conhece o nome do backup e o id da página; o processo principal lê o arquivo.
   Painel.tsx: foco preso, Esc fecha, foco devolvido ao fechar.
   ========================================================= */

const MAX_LISTA = 500 // páginas mostradas na árvore (o resto pela busca)
const MAX_ACHADOS = 200

/** "Início" e "inicio" casam: sem acentos e em minúsculas */
const normalizar = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const semPrefixo = (e: unknown): string =>
  String((e as Error)?.message ?? e).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    ''
  )

/** "13/12/2026 às 14:05:22" */
function dataLegivel(ms: number | null): string {
  if (!ms) return 'data desconhecida'
  const d = new Date(ms)
  return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR')
}
const dataCurta = (ms: number | null): string =>
  ms ? new Date(ms).toLocaleDateString('pt-BR') : new Date().toLocaleDateString('pt-BR')

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`

interface Linha {
  id: string
  nivel: number
  caminho: string
}

interface Props {
  onFechar: () => void
  /** a cópia foi gravada: o App põe as páginas no índice, abre a restaurada e avisa */
  onRestaurada: (r: ResultadoRestaurarPagina) => void
}

export default function RestaurarPagina({ onFechar, onRestaurada }: Props): React.JSX.Element {
  const [backups, setBackups] = useState<ItemBackupPagina[] | null>(null)
  const [erro, setErro] = useState('')
  const [backup, setBackup] = useState<ItemBackupPagina | null>(null)
  const [arvore, setArvore] = useState<ArvoreBackupPagina | null>(null)
  const [abrindo, setAbrindo] = useState('')
  const [busca, setBusca] = useState('')
  const [pagina, setPagina] = useState<string | null>(null)
  const [previa, setPrevia] = useState<PreviaBackupPagina | null>(null)
  const [comSub, setComSub] = useState(false)
  const [restaurando, setRestaurando] = useState(false)
  const campoBusca = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  const listaBackups = useRef<HTMLUListElement>(null)
  const pedidoPrevia = useRef(0)

  // passo 1: os backups da pasta (o processo principal esquece o backup aberto ao fechar)
  useEffect(() => {
    let vivo = true
    window.api
      .backupsParaPagina()
      .then((l) => {
        if (!vivo) return
        setBackups(l)
        // o foco entrou no painel antes da lista chegar (no ✕): vai para o backup mais novo
        window.requestAnimationFrame(() => {
          const a = document.activeElement
          if (!a || a === document.body || a.closest('.painel-restaurar .fechar'))
            listaBackups.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
        })
      })
      .catch((e) => {
        if (!vivo) return
        setBackups([])
        setErro(semPrefixo(e))
      })
    return () => {
      vivo = false
      void window.api.fecharBackupDaPagina()
    }
  }, [])

  // passo 2: quando a árvore aparece, o foco vai para a busca (o botão do backup escolhido
  // ficou desabilitado enquanto abria e perdeu o foco)
  const idArvore = arvore?.id
  useEffect(() => {
    if (idArvore) campoBusca.current?.focus()
  }, [idArvore])

  const escolherBackup = async (b: ItemBackupPagina): Promise<void> => {
    setErro('')
    setAbrindo(b.id)
    try {
      const a = await window.api.arvoreDoBackup(b.id)
      setBackup(b)
      setArvore(a)
      setBusca('')
      setPagina(null)
      setPrevia(null)
    } catch (e) {
      setErro(semPrefixo(e))
    } finally {
      setAbrindo('')
    }
  }

  const voltarAosBackups = (): void => {
    const id = backup?.id
    setBackup(null)
    setArvore(null)
    setPagina(null)
    setPrevia(null)
    setErro('')
    window.requestAnimationFrame(() =>
      listaBackups.current
        ?.querySelector<HTMLElement>(`[data-backup="${CSS.escape(id ?? '')}"]`)
        ?.focus()
    )
  }

  const escolherPagina = async (id: string): Promise<void> => {
    if (!backup) return
    const n = ++pedidoPrevia.current
    setPagina(id)
    setPrevia(null)
    setComSub(false) // desmarcada por padrão
    setErro('')
    try {
      const p = await window.api.previaDoBackup(backup.id, id)
      if (n === pedidoPrevia.current) setPrevia(p)
    } catch (e) {
      if (n === pedidoPrevia.current) setErro(semPrefixo(e))
    }
  }

  const restaurar = async (): Promise<void> => {
    if (!backup || !pagina || !previa || restaurando) return
    setRestaurando(true)
    setErro('')
    try {
      const r = await window.api.restaurarPaginaDoBackup(
        backup.id,
        pagina,
        comSub && previa.subpaginas > 0
      )
      onRestaurada(r)
    } catch (e) {
      setErro(semPrefixo(e))
      setRestaurando(false)
    }
  }

  /* linhas da árvore (todas abertas) ou da busca, com o caminho para a busca */
  const linhas = useMemo<{ itens: Linha[]; total: number }>(() => {
    if (!arvore) return { itens: [], total: 0 }
    const todas: Linha[] = []
    const vistos = new Set<string>()
    const andar = (ids: string[], nivel: number, caminho: string): void => {
      for (const id of ids) {
        const no = arvore.paginas[id]
        if (!no || vistos.has(id)) continue
        vistos.add(id)
        todas.push({ id, nivel, caminho })
        andar(no.filhos, nivel + 1, (caminho ? caminho + ' / ' : '') + (no.titulo || 'Sem título'))
      }
    }
    andar(arvore.raiz, 0, '')
    const q = normalizar(busca.trim())
    if (!q) return { itens: todas.slice(0, MAX_LISTA), total: todas.length }
    const achadas = todas.filter((l) =>
      normalizar(arvore.paginas[l.id].titulo || 'Sem título').includes(q)
    )
    return { itens: achadas.slice(0, MAX_ACHADOS), total: achadas.length }
  }, [arvore, busca])

  // ↑ ↓ andam pela lista de páginas (e o ↓ da busca entra nela)
  const setas = (e: KeyboardEvent, raiz: HTMLElement | null): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const botoes = [...(raiz?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
    if (!botoes.length) return
    e.preventDefault()
    const i = botoes.indexOf(document.activeElement as HTMLElement)
    const prox =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? botoes.length - 1
          : e.key === 'ArrowDown'
            ? Math.min(botoes.length - 1, i + 1)
            : Math.max(0, i - 1)
    botoes[prox].focus()
  }

  const no = pagina && arvore ? arvore.paginas[pagina] : null
  const tituloCopia = no
    ? `${no.titulo || 'Sem título'} (restaurada de ${dataCurta(arvore?.data ?? null)})`
    : ''

  const rodape = (
    <>
      <button type="button" className="botao" onClick={onFechar}>
        Cancelar
      </button>
      {arvore && (
        <button
          type="button"
          className="botao primario rp-restaurar"
          disabled={!previa || restaurando}
          onClick={() => void restaurar()}
        >
          {restaurando ? 'Restaurando…' : 'Restaurar cópia'}
        </button>
      )}
    </>
  )

  return (
    <Painel
      titulo="Restaurar uma página de um backup"
      className="painel-restaurar"
      onFechar={onFechar}
      rodape={rodape}
    >
      {!arvore ? (
        <>
          <p className="sutil">
            Passo 1 de 2 — escolha o backup. A página volta como uma cópia nova: nada do que está no
            caderno hoje é alterado, e o backup também não.
          </p>
          {erro && (
            <p className="rp-erro" role="alert">
              ⚠ {erro}
            </p>
          )}
          {backups === null ? (
            <p role="status">Lendo os backups…</p>
          ) : backups.length === 0 ? (
            <p role="status">Nenhum backup foi encontrado na pasta de backup.</p>
          ) : (
            <ul
              className="rp-backups"
              ref={listaBackups}
              aria-label="Backups, do mais novo para o mais antigo"
              onKeyDown={(e) => setas(e, listaBackups.current)}
            >
              {backups.map((b, n) => (
                <li key={b.id}>
                  <button
                    type="button"
                    className="rp-backup"
                    data-backup={b.id}
                    data-foco-inicial={n === backups.findIndex((x) => !x.motivo) || undefined}
                    disabled={!!b.motivo || !!abrindo}
                    onClick={() => void escolherBackup(b)}
                  >
                    <span className="rp-backup-data">{dataLegivel(b.data)}</span>
                    <span className="rp-backup-info">
                      {abrindo === b.id
                        ? 'Abrindo…'
                        : b.motivo
                          ? b.motivo.charAt(0).toUpperCase() + b.motivo.slice(1)
                          : plural(b.paginas ?? 0, 'página', 'páginas') +
                            (b.naLixeira ? ` (${b.naLixeira} na Lixeira)` : '')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="rp-cabecalho">
            <p className="sutil">
              Passo 2 de 2 — backup de <b>{dataLegivel(arvore.data)}</b>. Escolha a página.
            </p>
            <button type="button" className="link-botao rp-voltar" onClick={voltarAosBackups}>
              ← Outro backup
            </button>
          </div>
          <div className="rp-colunas">
            <div className="rp-esquerda">
              <input
                ref={campoBusca}
                className="rp-busca"
                type="search"
                placeholder="Procurar pelo título…"
                aria-label="Procurar página pelo título"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    lista.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
                  }
                }}
              />
              <ul
                className="rp-paginas"
                ref={lista}
                aria-label={busca.trim() ? 'Páginas encontradas' : 'Páginas do backup'}
                onKeyDown={(e) => setas(e, lista.current)}
              >
                {linhas.itens.map((l) => {
                  const p = arvore.paginas[l.id]
                  const nome = p.titulo || 'Sem título'
                  const marcas = [
                    p.naLixeira ? 'na Lixeira do backup' : '',
                    p.temConteudo ? '' : 'sem conteúdo no backup'
                  ].filter(Boolean)
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        className={'rp-pagina' + (pagina === l.id ? ' sel' : '')}
                        style={{ paddingLeft: 8 + (busca.trim() ? 0 : l.nivel * 16) }}
                        aria-current={pagina === l.id ? 'true' : undefined}
                        aria-label={nome + (marcas.length ? ` (${marcas.join(', ')})` : '')}
                        disabled={!p.temConteudo}
                        title={
                          p.temConteudo ? undefined : 'O conteúdo desta página não está no backup'
                        }
                        onClick={() => void escolherPagina(l.id)}
                      >
                        <span aria-hidden="true">{p.icone} </span>
                        <span className="rp-pagina-nome">{nome}</span>
                        {p.naLixeira && <span className="rp-marca">Lixeira</span>}
                        {busca.trim() && l.caminho && (
                          <span className="rp-caminho" aria-hidden="true">
                            {l.caminho}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className="sutil rp-contagem" role="status">
                {busca.trim()
                  ? linhas.total === 0
                    ? 'Nenhuma página com esse título.'
                    : linhas.total > linhas.itens.length
                      ? `Mostrando ${linhas.itens.length} de ${linhas.total} páginas encontradas.`
                      : plural(linhas.total, 'página encontrada', 'páginas encontradas') + '.'
                  : linhas.total > linhas.itens.length
                    ? `Mostrando ${linhas.itens.length} de ${linhas.total} páginas. Use a busca para achar as outras.`
                    : plural(linhas.total, 'página', 'páginas') + ' neste backup.'}
              </p>
            </div>
            <div className="rp-direita">
              {erro && (
                <p className="rp-erro" role="alert">
                  ⚠ {erro}
                </p>
              )}
              {!pagina ? (
                <p className="sutil">Escolha uma página para ver a prévia.</p>
              ) : !previa ? (
                !erro && <p role="status">Carregando a prévia…</p>
              ) : (
                <>
                  <h3 className="rp-titulo">
                    <span aria-hidden="true">{previa.icone} </span>
                    {previa.titulo || 'Sem título'}
                  </h3>
                  <p className={'rp-situacao rp-' + previa.situacao} role="status">
                    {previa.situacao === 'igual'
                      ? 'Igual à atual.'
                      : previa.situacao === 'diferente'
                        ? 'Diferente da atual.'
                        : 'Não existe mais no caderno.'}
                    {previa.naLixeiraAtual && ' (No caderno, ela está na Lixeira.)'}
                    {previa.lixeira && ' Estava na Lixeira neste backup.'}
                  </p>
                  <div
                    className="rp-previa"
                    tabIndex={0}
                    role="region"
                    aria-label="Prévia do conteúdo (só leitura)"
                  >
                    {previa.blocos.length === 0 ? (
                      <p className="sutil">(página vazia)</p>
                    ) : (
                      <Blocos blocos={previa.blocos} arvore={arvore} fundo={0} />
                    )}
                    {previa.cortada && (
                      <p className="sutil">… a prévia mostra só o começo desta página.</p>
                    )}
                  </div>
                  {previa.anexos > 0 && (
                    <p className="sutil">
                      {plural(
                        previa.anexos,
                        'anexo (imagem ou arquivo) volta',
                        'anexos (imagens ou arquivos) voltam'
                      )}{' '}
                      junto.
                    </p>
                  )}
                  {previa.subpaginas > 0 && (
                    <label className="check rp-sub">
                      <input
                        type="checkbox"
                        checked={comSub}
                        onChange={(e) => setComSub(e.target.checked)}
                      />
                      Junto com as subpáginas ({previa.subpaginas})
                    </label>
                  )}
                  <p className="sutil rp-explica">
                    Volta como cópia nova, no nível principal: “{tituloCopia}”. A página atual não
                    muda.
                  </p>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </Painel>
  )
}

/* ---------- prévia só de leitura: texto simples dos blocos (sem HTML do arquivo) ---------- */

type Obj = Record<string, unknown>
const ehObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** texto do conteúdo de um bloco (texto, links, tabela) */
function textoDe(c: unknown, fundo = 0): string {
  if (fundo > 20) return ''
  if (typeof c === 'string') return c
  if (Array.isArray(c)) return c.map((x) => textoDe(x, fundo + 1)).join('')
  if (!ehObj(c)) return ''
  if (typeof c.text === 'string') return c.text
  if (Array.isArray(c.content)) return textoDe(c.content, fundo + 1)
  if (Array.isArray(c.rows))
    return c.rows
      .map((r) =>
        ehObj(r) && Array.isArray(r.cells)
          ? r.cells.map((cel) => textoDe(ehObj(cel) ? cel.content : cel, fundo + 1)).join(' | ')
          : ''
      )
      .join('\n')
  return ''
}

function Blocos({
  blocos,
  arvore,
  fundo
}: {
  blocos: unknown[]
  arvore: ArvoreBackupPagina
  fundo: number
}): ReactNode {
  if (fundo > 12) return null
  return blocos.map((b, n) => {
    if (!ehObj(b)) return null
    const pr = ehObj(b.props) ? b.props : {}
    const texto = textoDe(b.content)
    const nome = (v: unknown): string => (typeof v === 'string' ? v : '')
    let linha: ReactNode
    switch (b.type) {
      case 'heading':
        linha = <p className={'rp-b-titulo rp-b-h' + (Number(pr.level) || 1)}>{texto}</p>
        break
      case 'bulletListItem':
      case 'toggleListItem':
        linha = <p>• {texto}</p>
        break
      case 'numberedListItem':
        linha = <p>– {texto}</p>
        break
      case 'checkListItem':
        linha = (
          <p>
            {pr.checked ? '☑' : '☐'} {texto}
          </p>
        )
        break
      case 'codeBlock':
        linha = <pre className="rp-b-codigo">{texto}</pre>
        break
      case 'quote':
        linha = <p className="rp-b-citacao">{texto}</p>
        break
      case 'callout':
        linha = (
          <p className="rp-b-destaque">
            {nome(pr.emoji)} {texto}
          </p>
        )
        break
      case 'table':
        linha = <pre className="rp-b-codigo">{texto}</pre>
        break
      case 'image':
        linha = (
          <p className="rp-b-anexo">
            🖼 Imagem{nome(pr.caption) || nome(pr.name) ? ': ' : ''}
            {nome(pr.caption) || nome(pr.name)}
          </p>
        )
        break
      case 'file':
      case 'video':
      case 'audio':
        linha = (
          <p className="rp-b-anexo">
            📎 {b.type === 'video' ? 'Vídeo' : b.type === 'audio' ? 'Áudio' : 'Arquivo'}
            {nome(pr.name) ? ': ' + nome(pr.name) : ''}
          </p>
        )
        break
      case 'pagina': {
        const alvo = arvore.paginas[nome(pr.pagina)]
        linha = (
          <p className="rp-b-anexo">
            📄 Subpágina: {alvo ? alvo.titulo || 'Sem título' : '(página que não está no backup)'}
          </p>
        )
        break
      }
      default:
        linha = texto ? <p>{texto}</p> : <p className="rp-b-vazio"> </p>
    }
    const filhos = Array.isArray(b.children) && b.children.length > 0 ? b.children : null
    return (
      <div key={n} className="rp-b">
        {linha}
        {filhos && (
          <div className="rp-b-filhos">
            <Blocos blocos={filhos} arvore={arvore} fundo={fundo + 1} />
          </div>
        )}
      </div>
    )
  })
}
