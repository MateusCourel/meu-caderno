import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import BarraLateral from './BarraLateral'
import Editor from './Editor'
import {
  esquecerPagina,
  registrarFalha,
  registrarSucesso,
  salvarPendentes,
  useFalhasSalvar
} from './salvamento'
import Paleta from './Paleta'
import PainelAtalhos from './PainelAtalhos'
import { PAINEIS_POR_CIMA } from './atalhos'
import { AvisoMovido, JanelaMoverPara } from './MoverPara'
import {
  avisar,
  cancelarRecorteDeTexto,
  configurarMover,
  esquecerAvisoDaLixeira,
  esquecerRecorteDasPaginas,
  instalarAtalhoDesfazer,
  editorAberto,
  instalarCancelarRecorte,
  TEMPO_DESFEITO,
  TEMPO_MOVIDO
} from './moverBlocos'
import Recuperacao from './Recuperacao'
import TelaCofre from './TelaCofre'
import { CaixaAviso } from './CaixaAviso'
import AvisoAtualizacao from './AvisoAtualizacao'
import { configurarSubpaginas, publicarIndice } from './subpaginas'
import type { BarraLateralRef, PosicaoSoltar } from './BarraLateral'
import { confirmar } from './Confirmar'
import {
  BOAS_VINDAS,
  caminhoAte,
  criarMeta,
  desligarDoPai,
  indiceVazio,
  naLixeira,
  novoId,
  primeiraVisivel,
  subarvore,
  tirarDaLixeira
} from './util'

/* as Configurações (com a importação do Notion e a seção da IA) só são carregadas na primeira vez
   que são abertas: não pesam na abertura do app */
const Configuracoes = lazy(() => import('./Configuracoes'))

export default function App(): React.JSX.Element {
  const [indice, setIndice] = useState<Indice | null>(null)
  const [atual, setAtual] = useState<string | null>(null)
  const [vendoLixeira, setVendoLixeira] = useState(false)
  const [configAberta, setConfigAberta] = useState(false)
  const [paletaAberta, setPaletaAberta] = useState(false)
  const [atalhosAberto, setAtalhosAberto] = useState(false)
  const [expandidos, setExpandidos] = useState<Set<string>>(
    () => new Set<string>(JSON.parse(localStorage.getItem('expandidos') || '[]'))
  )
  const [sistemaEscuro, setSistemaEscuro] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches
  )
  const indiceRef = useRef<Indice | null>(null)
  const barraLateral = useRef<BarraLateralRef>(null)
  const timerIndice = useRef<number | undefined>(undefined)

  /* ---------- índice (árvore de páginas) ---------- */
  /* grava sempre o índice mais recente; se falhar, avisa na tela, tenta de novo sozinho e repassa o erro */
  const salvarIndiceAgora = useCallback(async function salvar(): Promise<void> {
    window.clearTimeout(timerIndice.current)
    const i = indiceRef.current
    if (!i) return
    try {
      await window.api.salvarIndice(i)
      registrarSucesso('indice')
    } catch (e) {
      registrarFalha('indice', e, salvar)
      throw e
    }
  }, [])

  const alterar = useCallback(
    (fn: (i: Indice) => void) => {
      const base = indiceRef.current
      if (!base) return
      const novo = structuredClone(base)
      fn(novo)
      indiceRef.current = novo
      setIndice(novo)
      publicarIndice(novo) // blocos "Página" mostram o título/ícone novo na hora
      window.clearTimeout(timerIndice.current)
      timerIndice.current = window.setTimeout(() => salvarIndiceAgora().catch(() => {}), 400)
    },
    [salvarIndiceAgora]
  )

  const salvarTudo = useCallback(async () => {
    // tenta os dois mesmo se um falhar; depois avisa quem chamou (backup, trocar cofre...)
    const [paginas, ind] = await Promise.allSettled([salvarPendentes(), salvarIndiceAgora()])
    if (paginas.status === 'rejected') throw paginas.reason
    if (ind.status === 'rejected') throw ind.reason
  }, [salvarIndiceAgora])
  const falhasSalvar = useFalhasSalvar()
  // faixa de falha ao salvar: o × esconde a faixa até aparecer um motivo novo (nunca some sozinha)
  const motivosSalvar = [...new Set(falhasSalvar)].join(' · ')
  const [faixaFechada, setFaixaFechada] = useState('')
  const semFalhas = falhasSalvar.length === 0
  useEffect(() => {
    if (semFalhas) setFaixaFechada('') // voltou a salvar: a próxima falha aparece de novo
  }, [semFalhas])

  /* ---------- carregar ---------- */
  // índice com problema: mostra a tela de recuperação (o main já renomeou o arquivo ruim)
  const [problemaIndice, setProblemaIndice] = useState<
    Extract<EstadoIndice, { estado: 'problema' }> | { erroLeitura: string } | null
  >(null)
  const [problemaCofre, setProblemaCofre] = useState<
    (EstadoCofre & { problema: ProblemaCofre }) | null
  >(null)
  useEffect(() => {
    // fechando o app: subpágina recortada com o texto e não colada vai para a Lixeira (não pode
    // ficar sem link e fora da Lixeira); depois grava tudo
    window.api.aoPedirSalvar(async () => {
      cancelarRecorteDeTexto()
      await salvarTudo()
    })
    void (async () => {
      try {
        // cofre inacessível ou configuração ilegível: a tela do cofre, antes de ler qualquer coisa
        const e = await window.api.estadoCofre()
        if (e.problema) {
          setProblemaCofre({ ...e, problema: e.problema })
          return
        }
        const r = await window.api.lerIndice()
        if (r.estado === 'problema') {
          setProblemaIndice(r)
          return
        }
        let i: Indice
        if (r.estado === 'ok') i = r.indice
        else {
          i = indiceVazio()
          const id = novoId()
          i.paginas[id] = criarMeta(id, null, 'Bem-vindo ao Meu Caderno', '👋')
          i.raiz.push(id)
          await window.api.salvarPagina(id, BOAS_VINDAS)
          await window.api.salvarIndice(i)
        }
        indiceRef.current = i
        setIndice(i)
        publicarIndice(i)
        const ultima = localStorage.getItem('ultimaPagina')
        setAtual(ultima && i.paginas[ultima] && !naLixeira(i, ultima) ? ultima : primeiraVisivel(i))
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        setProblemaIndice({
          erroLeitura: msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
        })
      }
    })()
  }, [salvarTudo])

  /* ---------- tema ---------- */
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const f = (e: MediaQueryListEvent): void => setSistemaEscuro(e.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  const tema: Tema = indice?.tema ?? 'sistema'
  const escuro = tema === 'escuro' || (tema === 'sistema' && sistemaEscuro)
  useEffect(() => {
    document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro'
  }, [escuro])
  useEffect(() => {
    void window.api.definirTema(tema)
  }, [tema])

  useEffect(() => {
    localStorage.setItem('expandidos', JSON.stringify([...expandidos]))
  }, [expandidos])

  /* ---------- ações ---------- */
  const abrir = useCallback((id: string) => {
    setAtual(id)
    setVendoLixeira(false)
    localStorage.setItem('ultimaPagina', id)
  }, [])

  const novaPagina = useCallback(
    (pai: string | null = null, titulo = '') => {
      const id = novoId()
      alterar((i) => {
        const paiValido = pai && i.paginas[pai] ? pai : null
        i.paginas[id] = criarMeta(id, paiValido, titulo)
        if (paiValido) i.paginas[paiValido].filhos.push(id)
        else i.raiz.push(id)
      })
      if (pai) setExpandidos((s) => new Set(s).add(pai))
      abrir(id)
    },
    [alterar, abrir]
  )

  /* Lixeira pela barra lateral: aviso "<ícone> <título> movida para a Lixeira — Desfazer".
     O Desfazer (ou Ctrl+Z fora de campos de texto) devolve a página ao mesmo lugar na árvore
     e reabre a página que estava aberta. */
  const paraLixeira = (id: string): void => {
    const p = indice?.paginas[id]
    if (!indice || !p) return
    const irmaos = p.pai && indice.paginas[p.pai] ? indice.paginas[p.pai].filhos : indice.raiz
    const lugar = { pai: p.pai, pos: irmaos.indexOf(id) }
    const aberta = atual && caminhoAte(indice, atual).some((c) => c.id === id) ? atual : null
    if (aberta) setAtual(primeiraVisivel(indice, [id]))
    alterar((i) => {
      if (i.paginas[id]) i.paginas[id].lixeira = Date.now()
    })
    avisar(
      {
        tipo: 'ok',
        texto: `${p.icone || '📄'} ${p.titulo || 'Sem título'} movida para a Lixeira`,
        desfazer: {
          paginas: [],
          global: true,
          lixeira: [id],
          executar: async () => voltarDaLixeira(id, lugar, aberta)
        }
      },
      TEMPO_MOVIDO
    )
  }

  /** Desfazer da Lixeira pela barra lateral: mesmo pai e mesma posição entre os irmãos */
  const voltarDaLixeira = (
    id: string,
    lugar: { pai: string | null; pos: number },
    aberta: string | null
  ): boolean => {
    if (!indiceRef.current?.paginas[id]) return false
    alterar((i) => {
      const p = i.paginas[id]
      if (!p) return
      tirarDaLixeira(i, id) // se o pai sumiu ou está na Lixeira, vai para o nível principal
      if (p.pai !== lugar.pai || lugar.pos < 0) return
      const irmaos = p.pai ? i.paginas[p.pai].filhos : i.raiz
      const k = irmaos.indexOf(id)
      if (k < 0 || k === lugar.pos) return
      irmaos.splice(k, 1)
      irmaos.splice(Math.min(lugar.pos, irmaos.length), 0, id)
    })
    if (aberta && indiceRef.current?.paginas[aberta]) abrir(aberta)
    avisar({ tipo: 'ok', texto: 'Página tirada da Lixeira' }, TEMPO_DESFEITO)
    return true
  }

  /* arrastar na barra lateral: antes/depois de outra página, dentro dela, ou no nível principal */
  const moverPagina = (id: string, alvo: string | null, pos: PosicaoSoltar): void => {
    if (!indice || id === alvo) return
    if (alvo && caminhoAte(indice, alvo).some((p) => p.id === id)) return // não move para dentro de si mesma
    alterar((i) => {
      const p = i.paginas[id]
      if (!p) return
      desligarDoPai(i, id)
      if (pos === 'raiz' || !alvo || !i.paginas[alvo]) {
        p.pai = null
        i.raiz.push(id)
        return
      }
      const a = i.paginas[alvo]
      if (pos === 'dentro') {
        p.pai = alvo
        a.filhos.push(id)
        return
      }
      const paiAlvo = a.pai && i.paginas[a.pai] ? a.pai : null
      const lista = paiAlvo ? i.paginas[paiAlvo].filhos : i.raiz
      const k = lista.indexOf(alvo)
      lista.splice(pos === 'antes' ? k : k + 1, 0, id)
      p.pai = paiAlvo
    })
    if (pos === 'dentro' && alvo) setExpandidos((s) => new Set(s).add(alvo))
  }

  const restaurar = (id: string): void => {
    // o pai sumiu ou está na lixeira: volta para a raiz
    alterar((i) => tirarDaLixeira(i, id))
    esquecerAvisoDaLixeira([id]) // o "Desfazer" do aviso não tem mais o que desfazer
    abrir(id)
  }

  const excluirDeVez = (ids: string[]): void => {
    if (!indice) return
    const todos = ids.flatMap((id) => subarvore(indice, id))
    alterar((i) => {
      for (const id of ids) desligarDoPai(i, id)
      for (const id of todos) delete i.paginas[id]
    })
    esquecerRecorteDasPaginas(todos) // blocos recortados de uma página excluída não podem mais ser colados como "mover"
    for (const id of todos) {
      esquecerPagina(id) // não tenta mais gravar o que foi excluído
      void window.api.apagarPagina(id)
    }
  }

  const acoesEditor = {
    abrir,
    renomear: (id: string, titulo: string) =>
      alterar((i) => {
        if (i.paginas[id]) i.paginas[id].titulo = titulo
      }),
    definirIcone: (id: string, icone: string) =>
      alterar((i) => {
        if (i.paginas[id]) i.paginas[id].icone = icone
      }),
    definirCapa: (id: string, capa: Capa | undefined) =>
      alterar((i) => {
        const p = i.paginas[id]
        if (!p) return
        if (capa) p.capa = capa
        else delete p.capa
      }),
    tocar: (id: string) =>
      alterar((i) => {
        if (i.paginas[id]) i.paginas[id].atualizado = Date.now()
      })
  }

  // Ctrl+Z na origem/destino com o aviso "Movido para… — Desfazer" na tela = Desfazer
  // (aviso da Lixeira pela barra lateral: Ctrl+Z fora de campos de texto)
  useEffect(() => instalarAtalhoDesfazer(), [])
  // outro copiar/recortar cancela o recorte de texto de uma subpágina (ela vai para a Lixeira)
  useEffect(() => instalarCancelarRecorte(), [])

  // blocos "Página" (subpáginas): criar, Lixeira, mudar de pai — sempre pelo "alterar"
  useEffect(() => {
    configurarSubpaginas({
      alterar,
      salvarIndice: salvarIndiceAgora,
      abrir,
      expandir: (id) => setExpandidos((s) => (s.has(id) ? s : new Set(s).add(id)))
    })
  }, [alterar, salvarIndiceAgora, abrir])

  // mover blocos entre páginas marca as duas como editadas agora
  useEffect(() => {
    configurarMover({
      tocar: (id) =>
        alterar((i) => {
          if (i.paginas[id]) i.paginas[id].atualizado = Date.now()
        })
    })
  }, [alterar])

  /* ---------- atalhos ---------- */
  useEffect(() => {
    const teclas = (e: KeyboardEvent): void => {
      // já tratado (ex.: Ctrl+Shift+P = "Mover para…" no editor)
      if (e.defaultPrevented || (!e.ctrlKey && !e.metaKey)) return
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        novaPagina(null)
      } else if (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'p') {
        e.preventDefault()
        setPaletaAberta((a) => !a)
      } else if (e.key === ',') {
        e.preventDefault()
        setConfigAberta(true)
      }
    }
    window.addEventListener('keydown', teclas)
    return () => window.removeEventListener('keydown', teclas)
  }, [novaPagina])

  // F1 ou Ctrl+/ abrem os "Atalhos do teclado" (o BlockNote não usa nenhum dos dois). Não agem
  // com outro painel ou uma caixa de confirmação por cima (Configurações, Assistente, Ctrl+K,
  // Mover para…); o painel de atalhos aberto também os segura (Painel.tsx)
  useEffect(() => {
    const teclas = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.altKey) return
      const f1 = e.key === 'F1' && !e.ctrlKey && !e.metaKey && !e.shiftKey
      const barra = (e.ctrlKey || e.metaKey) && (e.key === '/' || e.code === 'NumpadDivide')
      if (!f1 && !barra) return
      e.preventDefault()
      if (document.querySelector(PAINEIS_POR_CIMA)) return
      setAtalhosAberto(true)
    }
    window.addEventListener('keydown', teclas)
    return () => window.removeEventListener('keydown', teclas)
  }, [])
  // Ctrl+Shift+E leva o foco para a árvore da barra lateral (Esc nela volta para o editor).
  // Livre no BlockNote/Tiptap, nos menus do app e no Windows; não age com um painel por cima
  useEffect(() => {
    const teclas = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.altKey) return
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.code !== 'KeyE') return
      e.preventDefault()
      if (document.querySelector(PAINEIS_POR_CIMA)) return
      barraLateral.current?.focarArvore()
    }
    window.addEventListener('keydown', teclas)
    return () => window.removeEventListener('keydown', teclas)
  }, [])
  /** Esc na árvore: o editor da página aberta (com o cursor onde estava) ou, na Lixeira ou sem
   *  página, o primeiro botão da área principal */
  const voltarAoEditor = (): void => {
    const view = atual && !vendoLixeira ? editorAberto(atual)?.prosemirrorView : undefined
    if (view) view.focus()
    else document.querySelector<HTMLElement>('.principal button, .principal textarea')?.focus()
  }
  const abrirAtalhos = useCallback(() => setAtalhosAberto(true), [])
  const fecharAtalhos = useCallback(() => setAtalhosAberto(false), [])

  const fecharConfig = useCallback(() => setConfigAberta(false), [])

  if (problemaCofre) return <TelaCofre estado={problemaCofre} />
  if (problemaIndice)
    return <Recuperacao problema={problemaIndice} onTentarDeNovo={() => location.reload()} />
  if (!indice) return <div className="carregando">Carregando…</div>

  const meta = atual ? indice.paginas[atual] : undefined
  const lixo = Object.values(indice.paginas)
    .filter((p) => p.lixeira)
    .sort((a, b) => (b.lixeira ?? 0) - (a.lixeira ?? 0))

  return (
    <div className="app">
      {falhasSalvar.length > 0 && faixaFechada !== motivosSalvar && (
        <CaixaAviso
          className="faixa-erro-salvar"
          papel="alert"
          onFechar={() => setFaixaFechada(motivosSalvar)}
        >
          <strong>
            ⚠ Não foi possível salvar — suas últimas alterações podem não estar no disco.
          </strong>
          <span>Motivo: {motivosSalvar}. Tentando de novo a cada poucos segundos…</span>
        </CaixaAviso>
      )}
      <BarraLateral
        ref={barraLateral}
        indice={indice}
        atual={atual}
        expandidos={expandidos}
        vendoLixeira={vendoLixeira}
        acoes={{
          abrir,
          novaPagina,
          paraLixeira,
          alternarFavorito: (id) =>
            alterar((i) => {
              if (i.paginas[id]) i.paginas[id].favorito = !i.paginas[id].favorito
            }),
          alternarExpandido: (id) =>
            setExpandidos((s) => {
              const n = new Set(s)
              if (n.has(id)) n.delete(id)
              else n.add(id)
              return n
            }),
          mover: moverPagina,
          abrirBusca: () => setPaletaAberta(true),
          verLixeira: () => setVendoLixeira(true),
          abrirConfig: () => setConfigAberta(true),
          voltarAoEditor
        }}
      />

      <main className="principal">
        {vendoLixeira ? (
          <div className="pagina lixeira">
            <h1>🗑 Lixeira</h1>
            {lixo.length === 0 ? (
              <p className="sutil">A lixeira está vazia.</p>
            ) : (
              <>
                <button
                  className="botao perigo"
                  onClick={async () => {
                    const ok = await confirmar({
                      titulo: 'Esvaziar a lixeira?',
                      texto: 'Tudo o que está na lixeira será apagado para sempre.',
                      confirmar: 'Esvaziar lixeira',
                      perigo: true
                    })
                    if (ok) excluirDeVez(lixo.map((p) => p.id))
                  }}
                >
                  Esvaziar lixeira
                </button>
                {lixo.map((p) => (
                  <div className="linha-lixeira" key={p.id}>
                    <span className="nome">
                      {p.icone} {p.titulo || 'Sem título'}
                    </span>
                    <span className="sutil">
                      {new Date(p.lixeira ?? 0).toLocaleString('pt-BR')}
                    </span>
                    <button className="botao" onClick={() => restaurar(p.id)}>
                      Restaurar
                    </button>
                    <button
                      className="botao perigo"
                      onClick={async () => {
                        const ok = await confirmar({
                          titulo: 'Excluir de vez?',
                          texto: `"${p.titulo || 'Sem título'}" e as subpáginas serão apagadas para sempre.`,
                          confirmar: 'Excluir',
                          perigo: true
                        })
                        if (ok) excluirDeVez([p.id])
                      }}
                    >
                      Excluir
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : meta && !naLixeira(indice, meta.id) ? (
          <Editor
            key={meta.id}
            meta={meta}
            caminho={caminhoAte(indice, meta.id)}
            escuro={escuro}
            acoes={acoesEditor}
          />
        ) : (
          <div className="pagina vazio">
            <p className="sutil">Nenhuma página aberta.</p>
            <button className="botao primario" onClick={() => novaPagina(null)}>
              ＋ Criar página
            </button>
          </div>
        )}
      </main>

      {paletaAberta && (
        <Paleta
          indice={indice}
          onAbrir={abrir}
          onNova={(titulo) => novaPagina(null, titulo)}
          onConfig={() => setConfigAberta(true)}
          onAtalhos={abrirAtalhos}
          onAlternarTema={() =>
            alterar((i) => {
              i.tema = escuro ? 'claro' : 'escuro'
            })
          }
          onFechar={() => setPaletaAberta(false)}
        />
      )}

      <JanelaMoverPara indice={indice} />
      <AvisoMovido indice={indice} atual={vendoLixeira ? null : atual} onAbrir={abrir} />
      {/* versão nova: nas Configurações o mesmo estado aparece na seção Atualizações */}
      {!configAberta && <AvisoAtualizacao />}

      {configAberta && (
        <Suspense fallback={null}>
          <Configuracoes
            tema={tema}
            onTema={(t) =>
              alterar((i) => {
                i.tema = t
              })
            }
            salvarTudo={salvarTudo}
            alterarIndice={alterar}
            onAtalhos={abrirAtalhos}
            onFechar={fecharConfig}
          />
        </Suspense>
      )}
      {atalhosAberto && <PainelAtalhos onFechar={fecharAtalhos} />}
    </div>
  )
}
