import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { undoDepth } from '@tiptap/pm/history'
import BarraLateral from './BarraLateral'
import Editor from './Editor'
import {
  esquecerPagina,
  lerMaisRecente,
  registrarFalha,
  registrarSucesso,
  salvarPendentes,
  useFalhasSalvar
} from './salvamento'
import Paleta from './Paleta'
import PainelAtalhos from './PainelAtalhos'
import PainelNovidades from './PainelNovidades'
import PainelDesempenho from './PainelDesempenho'
import { marcarTroca } from './medirDesempenho'
import RestaurarPagina from './RestaurarPagina'
import { PAINEIS_POR_CIMA } from './atalhos'
import {
  anotarCampoDigitado,
  desfazerEhDaPagina,
  desfazerNaPagina,
  refazerNaPagina,
  segurarNativoNoCampo
} from './historico'
import { AvisoMovido, JanelaMoverPara } from './MoverPara'
import {
  avisar,
  cancelarRecorteDeTexto,
  configurarMover,
  desfazerAcao,
  esquecerAvisoDaLixeira,
  esquecerRecorteDasPaginas,
  instalarAtalhoDesfazer,
  instalarAtalhoRefazer,
  editorAberto,
  instalarCancelarRecorte,
  tirarDesfazer,
  TEMPO_DESFEITO,
  TEMPO_ERRO,
  TEMPO_MOVIDO
} from './moverBlocos'
import type { DesfazerAviso } from './moverBlocos'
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
  paginaVazia,
  primeiraVisivel,
  subarvore,
  tirarDaLixeira
} from './util'

/* as Configurações (com a importação do Notion e a seção da IA) só são carregadas na primeira vez
   que são abertas: não pesam na abertura do app */
const Configuracoes = lazy(() => import('./Configuracoes'))

/** onde estava o foco antes de criar uma página (o Desfazer devolve o foco para lá) */
type FocoAntes =
  | { tipo: 'arvore'; chave: string }
  | { tipo: 'editor'; pagina: string; bloco: string | null }
  | { tipo: 'titulo'; pagina: string }
  | { tipo: 'elemento'; el: HTMLElement }
  | null

/** o que estava na tela antes de criar a página (para o Desfazer voltar a isso) */
interface AntesDeCriar {
  aberta: string | null
  vendoLixeira: boolean
  foco: FocoAntes
  /** o pai foi aberto na barra lateral só por causa da subpágina nova */
  expandiu: string | null
}

function guardarFoco(aberta: string | null): FocoAntes {
  const a = document.activeElement
  if (!(a instanceof HTMLElement) || a === document.body) return null
  const item = a.closest<HTMLElement>('[role="treeitem"]')
  if (item?.dataset.chave) return { tipo: 'arvore', chave: item.dataset.chave }
  if (aberta && a.closest('.bn-editor')) {
    let bloco: string | null = null
    try {
      bloco = editorAberto(aberta)?.getTextCursorPosition().block.id ?? null
    } catch {
      /* sem cursor: só o foco volta */
    }
    return { tipo: 'editor', pagina: aberta, bloco }
  }
  if (aberta && a.matches('textarea.titulo')) return { tipo: 'titulo', pagina: aberta }
  return { tipo: 'elemento', el: a }
}

/** o documento mais recente da página: o do editor, se ela está aberta; senão o rascunho ou o
 *  arquivo (null = ainda sem arquivo) */
async function lerDocumento(id: string): Promise<unknown[] | null> {
  const ed = editorAberto(id)
  return ed ? ed.document : await lerMaisRecente(id)
}

/** página vazia apagada de vez pela barra lateral (🗑 ou Del), para o Desfazer recriar igual */
interface Apagada {
  meta: PaginaMeta
  lugar: { pai: string | null; pos: number }
  /** a página que estava aberta, se era ela (ou uma subpágina dela) */
  aberta: string | null
  doc: unknown[]
  /** o apagar do arquivo no disco (o Desfazer espera ele terminar para gravar de novo) */
  apagando: Promise<void>
  /** criação desfeita: depois do Desfazer, reabre a página como logo depois de criar (e o
   *  aviso aceita também Ctrl+Shift+Z / Ctrl+Y) */
  aoVoltar?: () => void
}

export default function App(): React.JSX.Element {
  const [indice, setIndice] = useState<Indice | null>(null)
  const [atual, setAtual] = useState<string | null>(null)
  const [vendoLixeira, setVendoLixeira] = useState(false)
  const [configAberta, setConfigAberta] = useState(false)
  const [paletaAberta, setPaletaAberta] = useState(false)
  const [atalhosAberto, setAtalhosAberto] = useState(false)
  // "Novidades da versão": auto = apareceu sozinha ao abrir numa versão nova (mostra só o que
  // mudou desde a última vista e grava como vista); senão, pedida pelo Ctrl+K ou Configurações
  const [novidades, setNovidades] = useState<{
    versao: string
    desde: string | null
    auto: boolean
  } | null>(null)
  const [expandidos, setExpandidos] = useState<Set<string>>(
    () => new Set<string>(JSON.parse(localStorage.getItem('expandidos') || '[]'))
  )
  const [sistemaEscuro, setSistemaEscuro] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches
  )
  const [restaurarAberto, setRestaurarAberto] = useState(false)
  const indiceRef = useRef<Indice | null>(null)
  const barraLateral = useRef<BarraLateralRef>(null)
  // para as ações guardarem o que estava na tela (desfazer a criação de uma página)
  const telaRef = useRef({ atual, vendoLixeira, expandidos })
  useEffect(() => {
    telaRef.current = { atual, vendoLixeira, expandidos }
  }, [atual, vendoLixeira, expandidos])
  const timerIndice = useRef<number | undefined>(undefined)
  /* a última página criada com o aviso "Página criada — Desfazer", enquanto ela continua sendo
     a página aberta desde a criação: o Ctrl+Z no título ou no editor dela, sem mais nada para
     desfazer e com ela vazia, desfaz a criação. Trocou de página, abriu a Lixeira, criou outra
     ou restaurou uma do backup: deixa de valer */
  const criadaAgora = useRef<{ id: string; antes: AntesDeCriar; desfazer: DesfazerAviso } | null>(
    null
  )
  useEffect(() => {
    const c = criadaAgora.current
    if (c && (atual !== c.id || vendoLixeira)) criadaAgora.current = null
  }, [atual, vendoLixeira])
  /* a criação com o aviso "Página criada — Desfazer" que ainda pode ser desfeita pelo aviso e
     pelo Ctrl+Z na árvore: só enquanto a página continua vazia. Deixou de estar vazia (título,
     texto, imagem/arquivo, capa, ícone trocado, subpágina): o aviso perde o botão Desfazer e o
     Ctrl+Z na árvore não vale mais para ela (tirarDesfazer), de vez. Conferido quando o índice
     muda e quando o editor dela muda (sem ler o disco) */
  const criacaoNoAviso = useRef<{ id: string; desfazer: DesfazerAviso } | null>(null)
  const conferirCriacaoNoAviso = useCallback((): void => {
    const c = criacaoNoAviso.current
    if (!c) return
    const meta = indiceRef.current?.paginas[c.id]
    const ed = editorAberto(c.id)
    if (meta && !meta.lixeira && paginaVazia(meta, ed ? ed.document : null)) return
    criacaoNoAviso.current = null
    tirarDesfazer(c.desfazer)
  }, [])
  useEffect(() => conferirCriacaoNoAviso(), [indice, conferirCriacaoNoAviso])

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
        // versão nova: as novidades, uma vez (só aqui, com o caderno aberto: nunca por cima da
        // tela do cofre nem da recuperação)
        const n = await window.api.novidades()
        if (n.desde) setNovidades({ versao: n.versao, desde: n.desde, auto: true })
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
    marcarTroca() // "Medir desempenho": só conta durante uma medição
    setAtual(id)
    setVendoLixeira(false)
    localStorage.setItem('ultimaPagina', id)
  }, [])

  /** devolve o foco para onde estava antes de criar a página (espera a tela trocar) */
  const devolverFoco = useCallback((f: FocoAntes) => {
    if (!f) return
    let n = 0
    const tentar = (): void => {
      if (f.tipo === 'arvore') {
        if (barraLateral.current?.focarChave(f.chave)) return
      } else if (f.tipo === 'editor') {
        const ed = editorAberto(f.pagina)
        if (ed?.prosemirrorView) {
          try {
            if (f.bloco && ed.getBlock(f.bloco)) ed.setTextCursorPosition(f.bloco, 'end')
          } catch {
            /* o bloco sumiu: só o foco */
          }
          ed.focus()
          return
        }
      } else if (f.tipo === 'titulo') {
        const t = document.querySelector<HTMLTextAreaElement>('textarea.titulo')
        if (t && editorAberto(f.pagina)) {
          t.focus()
          return
        }
      } else if (f.el.isConnected) {
        f.el.focus()
        return
      }
      if (++n < 90) window.requestAnimationFrame(tentar)
    }
    window.requestAnimationFrame(tentar)
  }, [])

  /** Desfazer da página vazia apagada: a mesma página (id, ícone, favorito) no mesmo pai e na
   *  mesma posição (pai que sumiu ou está na Lixeira: nível principal), com o arquivo de novo */
  const voltarApagada = useCallback(
    async (a: Apagada): Promise<boolean> => {
      const id = a.meta.id
      if (indiceRef.current?.paginas[id]) return false
      await a.apagando.catch(() => {})
      try {
        await window.api.recriarPagina(id, a.doc.length ? a.doc : [{ type: 'paragraph' }])
      } catch (e) {
        console.error('a página vazia não foi gravada de novo', e) // sem arquivo = vazia também
      }
      alterar((i) => {
        if (i.paginas[id]) return
        const m = structuredClone(a.meta)
        i.paginas[id] = m
        if (m.pai && (!i.paginas[m.pai] || naLixeira(i, m.pai))) {
          m.pai = null
          i.raiz.push(id)
          return
        }
        const lista = m.pai ? i.paginas[m.pai].filhos : i.raiz
        const pos = m.pai === a.lugar.pai && a.lugar.pos >= 0 ? a.lugar.pos : lista.length
        lista.splice(Math.min(pos, lista.length), 0, id)
      })
      await salvarIndiceAgora().catch(() => {})
      if (a.aberta && indiceRef.current?.paginas[a.aberta]) abrir(a.aberta)
      a.aoVoltar?.()
      avisar({ tipo: 'ok', texto: 'Página vazia de volta' }, TEMPO_DESFEITO)
      return true
    },
    [alterar, salvarIndiceAgora, abrir]
  )

  /** página vazia apagada de vez (🗑/Del ou criação desfeita): sai do índice (gravado na hora,
   *  a promessa devolvida) e o arquivo é apagado, com "📄 Página vazia apagada — Desfazer" */
  const apagarVazia = useCallback(
    (a: Omit<Apagada, 'apagando'>): Promise<void> => {
      const id = a.meta.id
      alterar((i) => {
        desligarDoPai(i, id)
        delete i.paginas[id]
      })
      esquecerRecorteDasPaginas([id])
      esquecerPagina(id)
      const apagada: Apagada = { ...a, apagando: window.api.apagarPagina(id) }
      const gravando = salvarIndiceAgora().catch(() => {}) // a falha já aparece na faixa vermelha
      avisar(
        {
          tipo: 'ok',
          texto: `${a.meta.icone || '📄'} Página vazia apagada`,
          desfazer: {
            paginas: [],
            global: true,
            // criação desfeita: o Ctrl+Z na árvore vale só com o aviso na tela (global), sem
            // ficar guardado depois que ele some
            arvore: !a.aoVoltar,
            refazer: !!a.aoVoltar,
            executar: () => voltarApagada(apagada)
          }
        },
        TEMPO_MOVIDO
      )
      return gravando
    },
    [alterar, salvarIndiceAgora, voltarApagada]
  )

  /** Desfazer da Lixeira pela barra lateral: mesmo pai e mesma posição entre os irmãos */
  const voltarDaLixeira = useCallback(
    (id: string, lugar: { pai: string | null; pos: number }, aberta: string | null): boolean => {
      // já saiu da Lixeira por outro caminho (Restaurar, colar o link): nada a desfazer
      if (!indiceRef.current?.paginas[id]?.lixeira) return false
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
    },
    [alterar, abrir]
  )

  /* Desfazer a criação de uma página (aviso "Página criada — Desfazer", Ctrl+Z com o foco na
     árvore ou, sem mais nada para desfazer, na própria página): só com a página vazia
     (paginaVazia de util.ts), apagada de vez pelo mesmo apagarVazia do 🗑, com "📄 Página vazia
     apagada — Desfazer". Com algo escrito, capa, ícone trocado ou subpáginas, nenhum caminho
     faz nada: desfazer a criação nunca some com uma página em que se escreveu (se não deu para
     ler o documento, também não). Volta a página que estava aberta e o foco. O índice é
     gravado na hora (nada de página "fantasma" no disco). O Desfazer desse aviso (ou
     Ctrl+Shift+Z / Ctrl+Y com ele na tela: instalarAtalhoRefazer) traz a página de volta no
     mesmo lugar, aberta e com o foco no título, como logo depois de criar; a vazia volta a ser a
     criadaAgora (um novo Ctrl+Z nela desfaz de novo). */
  const desfazerCriacao = useCallback(
    async function desfazerCriacaoDe(id: string, antes: AntesDeCriar): Promise<boolean> {
      const p = indiceRef.current?.paginas[id]
      if (!p) return false
      let doc: unknown[] | null
      try {
        doc = await lerDocumento(id)
      } catch {
        return false // não deu para ler: trata como escrita (não desfaz)
      }
      const atualP = indiceRef.current?.paginas[id]
      if (!atualP || atualP.lixeira || !paginaVazia(atualP, doc)) return false
      if (criadaAgora.current?.id === id) criadaAgora.current = null
      if (criacaoNoAviso.current?.id === id) criacaoNoAviso.current = null
      // volta o que estava na tela
      const i0 = indiceRef.current as Indice
      const irmaos = atualP.pai && i0.paginas[atualP.pai] ? i0.paginas[atualP.pai].filhos : i0.raiz
      const lugar = { pai: atualP.pai, pos: irmaos.indexOf(id) }
      const meta = structuredClone(atualP)
      const aberta =
        antes.aberta &&
        antes.aberta !== id &&
        i0.paginas[antes.aberta] &&
        !naLixeira(i0, antes.aberta)
          ? antes.aberta
          : null
      if (antes.vendoLixeira) setVendoLixeira(true)
      if (aberta) {
        setAtual(aberta)
        if (!antes.vendoLixeira) setVendoLixeira(false)
        localStorage.setItem('ultimaPagina', aberta)
      } else if (!antes.vendoLixeira) setAtual(primeiraVisivel(i0, [id]))
      if (antes.expandiu) {
        const pai = antes.expandiu
        setExpandidos((s) => {
          if (!s.has(pai)) return s
          const n = new Set(s)
          n.delete(pai)
          return n
        })
      }
      // Desfazer do aviso: a página volta aberta, com o foco no título (como logo depois de criar)
      const aoVoltar = (): void => {
        if (!indiceRef.current?.paginas[id]) return
        const pai = antes.expandiu
        if (pai) setExpandidos((s) => (s.has(pai) ? s : new Set(s).add(pai)))
        abrir(id)
        devolverFoco({ tipo: 'titulo', pagina: id })
        criadaAgora.current = {
          id,
          antes,
          desfazer: {
            paginas: [],
            global: true,
            arvore: true,
            executar: () => desfazerCriacaoDe(id, antes)
          }
        }
      }
      await apagarVazia({ meta, lugar, aberta: null, doc: doc ?? [], aoVoltar })
      devolverFoco(antes.foco)
      return true
    },
    [abrir, devolverFoco, apagarVazia]
  )

  /** cria uma página. `comAviso`: pela barra lateral (＋ Nova página, ＋ de Nova subpágina) ou
   *  pelo Ctrl+N, com o aviso "Página criada — Desfazer" */
  const novaPagina = useCallback(
    (pai: string | null = null, titulo = '', comAviso = false) => {
      const tela = telaRef.current
      const id = novoId()
      const paiOk = pai && indiceRef.current?.paginas[pai] ? pai : null
      const antes: AntesDeCriar = {
        aberta: tela.atual,
        vendoLixeira: tela.vendoLixeira,
        foco: guardarFoco(tela.vendoLixeira ? null : tela.atual),
        expandiu: paiOk && !tela.expandidos.has(paiOk) ? paiOk : null
      }
      alterar((i) => {
        const paiValido = pai && i.paginas[pai] ? pai : null
        i.paginas[id] = criarMeta(id, paiValido, titulo)
        if (paiValido) i.paginas[paiValido].filhos.push(id)
        else i.raiz.push(id)
      })
      if (pai) setExpandidos((s) => new Set(s).add(pai))
      abrir(id)
      if (!comAviso) return
      const desfazer: DesfazerAviso = {
        // o Ctrl+Z no editor continua sendo o desfazer do texto (sem mais nada para desfazer,
        // ele desfaz a criação da página vazia: ver criadaAgora)
        paginas: [],
        global: true,
        arvore: true,
        executar: () => desfazerCriacao(id, antes)
      }
      criadaAgora.current = { id, antes, desfazer }
      criacaoNoAviso.current = { id, desfazer }
      avisar({ tipo: 'ok', texto: 'Página criada', desfazer }, TEMPO_MOVIDO)
    },
    [alterar, abrir, desfazerCriacao]
  )

  /* Lixeira pela barra lateral (🗑 ou Del): aviso "<ícone> <título> movida para a Lixeira —
     Desfazer". O Desfazer (ou Ctrl+Z fora de campos de texto) devolve a página ao mesmo lugar na
     árvore e reabre a página que estava aberta. Página vazia (paginaVazia de util.ts) não passa
     pela Lixeira: é apagada de vez, com "Página vazia apagada — Desfazer" (o Desfazer a recria
     igual, no mesmo lugar). */
  const paraLixeira = async (id: string): Promise<void> => {
    const p0 = indiceRef.current?.paginas[id]
    if (!p0 || p0.lixeira) return
    // só lê o documento se o resto já é de página vazia (com título, nada muda: na hora)
    let doc: unknown[] | null | undefined
    if (paginaVazia(p0, null)) {
      try {
        doc = await lerDocumento(id)
      } catch {
        doc = undefined // não deu para ler: vai para a Lixeira (recuperável)
      }
    }
    const indice = indiceRef.current
    const p = indice?.paginas[id]
    if (!indice || !p || naLixeira(indice, id)) return
    const irmaos = p.pai && indice.paginas[p.pai] ? indice.paginas[p.pai].filhos : indice.raiz
    const lugar = { pai: p.pai, pos: irmaos.indexOf(id) }
    const agora = telaRef.current.atual
    const aberta = agora && caminhoAte(indice, agora).some((c) => c.id === id) ? agora : null
    if (aberta) setAtual(primeiraVisivel(indice, [id]))
    if (doc !== undefined && paginaVazia(p, doc)) {
      void apagarVazia({ meta: structuredClone(p), lugar, aberta, doc: doc ?? [] })
      return
    }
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
          arvore: true,
          lixeira: [id],
          executar: async () => voltarDaLixeira(id, lugar, aberta)
        }
      },
      TEMPO_MOVIDO
    )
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

  /* restaurar uma página de um backup (RestaurarPagina.tsx): o processo principal já gravou os
     arquivos das páginas novas (ids novos); aqui elas entram no índice (gravado na hora), a
     restaurada abre e aparece o aviso "Página restaurada — Desfazer" (Desfazer manda a cópia
     para a Lixeira) */
  const abrirRestaurar = useCallback(async () => {
    await salvarTudo().catch(() => {}) // a prévia compara com o que está no disco
    setRestaurarAberto(true)
  }, [salvarTudo])
  const fecharRestaurar = useCallback(() => setRestaurarAberto(false), [])
  const aplicarRestauracao = (r: ResultadoRestaurarPagina): void => {
    const atualI = indiceRef.current
    if (!atualI || r.paginas.some((m) => atualI.paginas[m.id])) return
    alterar((i) => {
      for (const m of r.paginas) i.paginas[m.id] = { ...m, favorito: false }
      delete i.paginas[r.raiz].lixeira
      i.paginas[r.raiz].pai = null
      i.raiz.push(r.raiz)
    })
    void salvarIndiceAgora().catch(() => {})
    setRestaurarAberto(false)
    setConfigAberta(false)
    abrir(r.raiz)
    devolverFoco({ tipo: 'arvore', chave: 'a-' + r.raiz })
    const extras = [
      r.anexosFaltando
        ? r.anexosFaltando === 1
          ? '1 anexo não foi encontrado (nem no backup nem na quarentena de anexos sem uso)'
          : `${r.anexosFaltando} anexos não foram encontrados (nem no backup nem na quarentena de anexos sem uso)`
        : '',
      r.semConteudo
        ? r.semConteudo === 1
          ? '1 subpágina sem conteúdo no backup voltou vazia'
          : `${r.semConteudo} subpáginas sem conteúdo no backup voltaram vazias`
        : ''
    ].filter(Boolean)
    avisar(
      {
        tipo: 'ok',
        texto: 'Página restaurada' + (extras.length ? ` (${extras.join('; ')})` : ''),
        desfazer: {
          paginas: [],
          global: true,
          lixeira: [r.raiz],
          executar: async () => {
            const i = indiceRef.current
            if (!i?.paginas[r.raiz] || i.paginas[r.raiz].lixeira) return false
            const aberta = telaRef.current.atual
            if (aberta && caminhoAte(i, aberta).some((c) => c.id === r.raiz))
              setAtual(primeiraVisivel(i, [r.raiz]))
            alterar((x) => {
              if (x.paginas[r.raiz]) x.paginas[r.raiz].lixeira = Date.now()
            })
            await salvarIndiceAgora().catch(() => {})
            avisar({ tipo: 'ok', texto: 'A cópia restaurada foi para a Lixeira' }, TEMPO_DESFEITO)
            return true
          }
        }
      },
      extras.length ? TEMPO_ERRO : TEMPO_MOVIDO
    )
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
      }),
    // texto, imagem ou arquivo na página recém-criada: o aviso dela perde o Desfazer
    mudou: (id: string) => {
      if (criacaoNoAviso.current?.id === id) conferirCriacaoNoAviso()
    }
  }

  // Ctrl+Z na origem/destino com o aviso "Movido para… — Desfazer" na tela = Desfazer
  // (aviso da Lixeira pela barra lateral: Ctrl+Z fora de campos de texto)
  useEffect(() => instalarAtalhoDesfazer(), [])
  // Ctrl+Shift+Z / Ctrl+Y com o aviso da criação desfeita na tela = Desfazer dele (só quando não
  // há o que refazer onde está o foco)
  useEffect(() => instalarAtalhoRefazer(), [])
  /* Ctrl+Z no título ou no editor da página recém-criada (criadaAgora), sem mais nada para
     desfazer e com ela vazia: desfaz a criação (apagada de vez, como pelo aviso). Ouve na
     captura, depois do instalarAtalhoDesfazer (efeito anterior): o BlockNote ainda não viu a
     tecla. "Nada para desfazer" = histórico do editor vazio (undoDepth, o mesmo dos botões ↶ ↷)
     ou, no título, o campo vazio (com texto, o Ctrl+Z do próprio campo). Com a página não vazia,
     a tecla segue como sempre (não há o que desfazer). Ctrl+Y/Ctrl+Shift+Z: só com o aviso da
     criação desfeita na tela (instalarAtalhoRefazer). */
  useEffect(() => {
    const teclar = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      const c = criadaAgora.current
      const tela = telaRef.current
      if (!c || tela.atual !== c.id || tela.vendoLixeira) return
      if (document.querySelector(PAINEIS_POR_CIMA)) return
      const ed = editorAberto(c.id)
      const view = ed?.prosemirrorView
      const el = document.activeElement
      if (!ed || !view || !el) return
      if (el instanceof HTMLTextAreaElement && el.matches('.principal textarea.titulo')) {
        if (el.value !== '') return
      } else if (!view.dom.contains(el) || undoDepth(view.state) > 0) return
      const meta = indiceRef.current?.paginas[c.id]
      if (!meta || !paginaVazia(meta, ed.document)) return
      e.preventDefault()
      e.stopPropagation()
      criadaAgora.current = null // uma vez só
      void desfazerAcao(c.desfazer, () => desfazerCriacao(c.id, c.antes))
    }
    window.addEventListener('keydown', teclar, true)
    return () => window.removeEventListener('keydown', teclar, true)
  }, [desfazerCriacao])
  /* Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z com o foco fora de qualquer campo de texto: no corpo da janela
     (clique numa área vazia) ou num controle do editor (barra de formatação, seletor de cor, menu
     do ⠿, linguagem do código; historico.ts, desfazerEhDaPagina). Agem no histórico da página
     aberta, como os botões ↶ ↷ (com o aviso "… — Desfazer" da página na tela, ↶ desfaz a ação
     dele). Antes caíam no desfazer nativo do Chromium, que só conhece o que foi DIGITADO: sem
     nada digitado, não fazia nada (trocar o tipo do bloco pela barra e apertar Ctrl+Z); com o
     título digitado por último, tirava letras dele.
     Na bolha, depois de todos os outros (aviso global da Lixeira, criação desfeita, árvore): só
     o que ninguém tratou. Na árvore (semNativo) ou num campo de texto, nada muda. Com um painel
     por cima, nada muda. Sem página aberta (Lixeira, cofre vazio): nada acontece. */
  useEffect(() => {
    const teclar = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      const desfazer = k === 'z' && !e.shiftKey
      const refazer = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey)
      if (!desfazer && !refazer) return
      if (!desfazerEhDaPagina(document.activeElement)) return
      if (document.querySelector(PAINEIS_POR_CIMA)) return
      e.preventDefault() // nunca o nativo (mexeria no último campo editado)
      const tela = telaRef.current
      const ed = tela.atual && !tela.vendoLixeira ? editorAberto(tela.atual) : null
      if (!tela.atual || !ed?.prosemirrorView) return
      if (desfazer) desfazerNaPagina(ed, tela.atual)
      else refazerNaPagina(ed)
    }
    window.addEventListener('keydown', teclar)
    window.addEventListener('input', anotarCampoDigitado, true)
    window.addEventListener('beforeinput', segurarNativoNoCampo, true)
    return () => {
      window.removeEventListener('keydown', teclar)
      window.removeEventListener('input', anotarCampoDigitado, true)
      window.removeEventListener('beforeinput', segurarNativoNoCampo, true)
    }
  }, [])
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
        novaPagina(null, '', true)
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
  const abrirNovidades = useCallback(async () => {
    const n = await window.api.novidades()
    setNovidades({ versao: n.versao, desde: null, auto: false })
  }, [])
  const fecharNovidades = useCallback(() => setNovidades(null), [])
  // "Medir desempenho" (1.2, rodada 2): Ctrl+K e Configurações › Sobre e suporte
  const [desempenhoAberto, setDesempenhoAberto] = useState(false)
  const fecharDesempenho = useCallback(() => setDesempenhoAberto(false), [])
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
          novaPagina: (pai) => novaPagina(pai ?? null, '', true),
          paraLixeira: (id) => void paraLixeira(id),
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
            <p className="sutil lixeira-backup">
              Já esvaziou a Lixeira?{' '}
              <button
                type="button"
                className="link-botao link-procurar-backup"
                onClick={() => void abrirRestaurar()}
              >
                Procurar num backup
              </button>
            </p>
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
          onNovidades={() => void abrirNovidades()}
          onDesempenho={() => setDesempenhoAberto(true)}
          onRestaurarPagina={() => void abrirRestaurar()}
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
            onNovidades={() => void abrirNovidades()}
            onDesempenho={() => setDesempenhoAberto(true)}
            onRestaurarPagina={() => void abrirRestaurar()}
            onFechar={fecharConfig}
          />
        </Suspense>
      )}
      {atalhosAberto && <PainelAtalhos onFechar={fecharAtalhos} />}
      {novidades && (
        <PainelNovidades
          versao={novidades.versao}
          desde={novidades.auto ? novidades.desde : null}
          aoAbrir={novidades.auto ? () => void window.api.novidadesVistas() : undefined}
          onFechar={fecharNovidades}
        />
      )}
      {desempenhoAberto && (
        <PainelDesempenho
          onFechar={fecharDesempenho}
          aoComecar={() => {
            if (configAberta) fecharConfig()
          }}
        />
      )}
      {restaurarAberto && (
        <RestaurarPagina onFechar={fecharRestaurar} onRestaurada={aplicarRestauracao} />
      )}
    </div>
  )
}
