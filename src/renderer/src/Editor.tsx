import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import type { BlockNoteEditor } from '@blocknote/core'
import type { EditorView } from 'prosemirror-view'
import { pt } from '@blocknote/core/locales'
import {
  BasicTextStyleButton,
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  useBlockNoteEditor
} from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import { extensoesCodigo, schema } from './codigo'
import { linhaDepoisDoDivisor } from './divisor'
import { vigiaBlocoPagina } from './acoesPagina'
import { desfazerPorPalavra } from './desfazerPorPalavra'
import { imagensDaWeb } from './imagensDaWeb'
import { reabrirMenuSugestao } from './reabrirMenuSugestao'
import { limparColagem } from './limparColagem'
import { arquivoNoBlocoVazio } from './arquivoNoBlocoVazio'
import { procurarNaPagina, acharNoTexto, iniciarProcura } from './procurarNaPagina'
import { pontasDoFundo } from './pontasDoFundo'
import { previaCor } from './previaCor'
import BarraProcurar, { DestaquesTitulo } from './BarraProcurar'
import { registrarEditorDoMenu } from './menuContexto'
import { GradeEmojis } from './SeletorEmoji'
import { filtrarItensMenu, itensDoMenuBarra } from './menuBarra'
import SeletorTipoBloco from './SeletorTipoBloco'
import BotaoSalvarComo from './BotaoSalvarComo'
import MenuBloco from './MenuBloco'
import BarraSelecao from './BarraSelecao'
import BarraLink from './BarraLink'
import { BotaoCor } from './SeletorCor'
import { duplicarBlocos } from './acoesBloco'
import {
  assinarSelecao,
  haSelecaoDeBlocos,
  restaurarRecorte,
  selecaoDeBlocos
} from './selecaoBlocos'
import { registrarEditor } from './moverBlocos'
import { selecaoNaMargem } from './selecaoNaMargem'
import { enviarArquivo } from './anexos'
import CapaPagina from './Capa'
import { capaAleatoria } from './capas'
import MenuExportar from './MenuExportar'
import BotoesDesfazer from './BotoesDesfazer'
import { atualizarBusca } from './busca'
import { gravarPagina, pendentes, rascunhos } from './salvamento'
import type { Documento } from './salvamento'
import { trocaPronta } from './medirDesempenho'
import { criarEditor, quantosGuardados } from './conteudoInvalido'

/* o Assistente de IA só é carregado na primeira vez que é aberto (botão ou Ctrl+J): não pesa na
   abertura do app */
const Assistente = lazy(() => import('./Assistente'))

export interface AcoesEditor {
  renomear: (id: string, titulo: string) => void
  definirIcone: (id: string, icone: string) => void
  definirCapa: (id: string, capa: Capa | undefined) => void
  abrir: (id: string) => void
  tocar: (id: string) => void
  /** o documento da página mudou (a cada mudança: só para conferências baratas) */
  mudou?: (id: string) => void
}

interface Props {
  meta: PaginaMeta
  caminho: PaginaMeta[]
  escuro: boolean
  acoes: AcoesEditor
}

export default function Editor(props: Props): React.JSX.Element {
  // se a última versão desta página ainda não foi gravada, abre ela (não a antiga do disco)
  const [blocos, setBlocos] = useState<Documento | null | undefined>(() =>
    rascunhos.get(props.meta.id)
  )
  const [erro, setErro] = useState('')
  const [doDisco, setDoDisco] = useState(false)

  useEffect(() => {
    let vivo = true
    if (rascunhos.has(props.meta.id)) return
    window.api
      .lerPagina(props.meta.id)
      .then((b) => {
        if (!vivo) return
        setDoDisco(true)
        // "blocos" que não é uma lista (arquivo feito à mão): abre e guarda como está
        setBlocos(Array.isArray(b) ? (b.length ? (b as Documento) : null) : b ? [b] : null)
      })
      .catch((e: Error) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [props.meta.id])

  // se o arquivo estiver corrompido, NÃO abre o editor (senão salvaria uma página vazia por cima)
  if (erro) return <div className="pagina aviso">⚠ Não consegui abrir esta página: {erro}</div>
  if (blocos === undefined) return <div className="pagina" />
  return (
    <LimiteDaPagina>
      <EditorPagina {...props} inicial={blocos ?? undefined} doDisco={doDisco} />
    </LimiteDaPagina>
  )
}

/** qualquer erro ao desenhar a página (um bloco que quebra ao aparecer, por exemplo) fica só na
 *  área da página, com um aviso: antes derrubava a tela inteira (1.3, rodada 1). O editor que
 *  quebrou é desmontado; se havia mudança ainda não gravada, ela é gravada como sempre */
class LimiteDaPagina extends Component<{ children: React.ReactNode }, { erro: boolean }> {
  state = { erro: false }
  static getDerivedStateFromError(): { erro: boolean } {
    return { erro: true }
  }
  componentDidCatch(erro: unknown): void {
    try {
      const e = erro instanceof Error ? erro : null
      window.api.registrarErroTela({
        tipo: 'erro',
        mensagem: `erro ao mostrar a página (${e?.name ?? typeof erro}); a página não foi gravada por causa disso`,
        pilha: e?.stack?.slice(0, 3000),
        onde: 'mostrar página'
      })
    } catch {
      /* sem registro: segue */
    }
  }
  render(): React.ReactNode {
    if (this.state.erro)
      return (
        <div className="pagina aviso" role="alert">
          ⚠ Não consegui mostrar esta página. O arquivo dela não foi alterado. Abra outra página e
          volte, ou feche e abra o app de novo.
        </div>
      )
    return this.props.children
  }
}

function EditorPagina({
  meta,
  caminho,
  escuro,
  acoes,
  inicial,
  doDisco
}: Props & { inicial?: Documento; doDisco: boolean }): React.JSX.Element {
  const id = meta.id
  // como o useCreateBlockNote do BlockNote (criado uma vez por página), mas sem derrubar a tela
  // quando o conteúdo não entra: os blocos ruins ficam de fora e guardados (conteudoInvalido.ts)
  const editor = useMemo(
    () =>
      criarEditor(
        id,
        {
          schema, // bloco de código com seletor de linguagem
          // cores no código + seleção de bloco inteiro pelos ⠿ (Ctrl+C/X/D, Del, Esc; Ctrl/Shift+clique
          // nos ⠿ para blocos espalhados)
          // + "---" leva o cursor para a linha abaixo do novo divisor (divisor.ts)
          // + bloco "Página" que sai da página manda a subpágina para a Lixeira; recortar só marca (acoesPagina.ts)
          // + Ctrl+Z por palavra, não por tempo (desfazerPorPalavra.ts)
          // + imagem da internet colada/arrastada/inserida por link vai para o cofre (imagensDaWeb.ts)
          // + menus "/" e ":" reabrem depois de trocar de janela; Esc fecha de vez (reabrirMenuSugestao.ts)
          // + o que é colado/solto entra sem U+FFFC, o "OBJ" (limparColagem.ts)
          // + arquivo solto/colado numa imagem vazia preenche ela, com a legenda (arquivoNoBlocoVazio.ts)
          // + destaques do Procurar na página, Ctrl+F (procurarNaPagina.ts)
          // + arrastar a seleção de texto até a margem para no começo/fim da linha (selecaoNaMargem.ts)
          // + fundo do texto num retângulo só, cantos só nas pontas do trecho (pontasDoFundo.ts)
          // + prévia da cor ao passar o mouse no seletor de cor (previaCor.ts)
          extensions: [
            ...extensoesCodigo,
            selecaoDeBlocos(),
            linhaDepoisDoDivisor(),
            vigiaBlocoPagina(),
            desfazerPorPalavra(),
            imagensDaWeb(),
            reabrirMenuSugestao(),
            limparColagem(),
            arquivoNoBlocoVazio(),
            procurarNaPagina(),
            selecaoNaMargem(),
            pontasDoFundo(),
            previaCor()
          ],
          dictionary: pt,
          uploadFile: enviarArquivo,
          // texto colado com "- ", "# ", "1. " etc. vira lista/título de verdade
          pasteHandler: ({ defaultPasteHandler }) =>
            defaultPasteHandler({ plainTextAsMarkdown: true })
        },
        inicial,
        doDisco
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- criado uma vez, como no BlockNote
    []
  )
  // blocos deixados de fora ao abrir (o aviso fica enquanto a página está aberta)
  const [guardados] = useState(() => quantosGuardados(id))
  const timer = useRef<number | undefined>(undefined)
  const sujo = useRef(rascunhos.has(id)) // aberta de um rascunho = ainda precisa gravar
  const acoesRef = useRef(acoes)
  // eslint-disable-next-line react-hooks/refs -- guarda as ações mais novas para os ouvintes (ver ROADMAP, item 12)
  acoesRef.current = acoes
  const [assistente, setAssistente] = useState(false)
  const campoTitulo = useRef<HTMLTextAreaElement>(null)
  // Procurar na página (Ctrl+F): null = barra fechada
  const [procura, setProcura] = useState<{
    consulta: string
    tituloAtual: number | null
    foco: number
  } | null>(null)
  const achadosTitulo = useMemo(
    () => (procura ? acharNoTexto(meta.titulo, procura.consulta) : []),
    [procura, meta.titulo]
  )

  // menu do botão direito: Desfazer/Refazer e "Salvar imagem como…" agem nesta página
  useLayoutEffect(() => registrarEditorDoMenu(editor, id), [editor, id])
  // "Medir desempenho": a página nova montou (só conta durante uma medição)
  useEffect(() => trocaPronta(), [id])

  // Ctrl+F abre a barra do Procurar (com o texto selecionado no editor ou no título, se houver);
  // com ela aberta, Ctrl+F volta o foco para o campo. Não vale com janelas por cima (Ctrl+K,
  // Configurações, Assistente, caixas de confirmação)
  useEffect(() => {
    const atalho = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return
      const alvo = e.target instanceof Element ? e.target : null
      if (alvo?.closest('.fundo-modal, .fundo-paleta, .fundo-confirmar')) return
      e.preventDefault()
      const texto = textoSelecionado(editor, campoTitulo.current)
      if (texto !== null) {
        const tituloAtual = iniciarProcura(
          editor.prosemirrorView,
          campoTitulo.current?.value ?? '',
          texto
        )
        setProcura((p) => ({ consulta: texto, tituloAtual, foco: (p?.foco ?? 0) + 1 }))
      } else
        setProcura((p) =>
          p ? { ...p, foco: p.foco + 1 } : { consulta: '', tituloAtual: null, foco: 1 }
        )
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [editor])

  // avisa o moverBlocos que esta página está aberta (para mover blocos de/para ela pelo editor)
  // e, se blocos desta página estão recortados (Ctrl+X), mostra a marca de novo.
  // useLayoutEffect: ao fechar a página, sai do registro na hora (antes de gravar o rascunho).
  useLayoutEffect(() => {
    const fechar = registrarEditor(id, editor)
    const t = window.setTimeout(() => restaurarRecorte(editor), 0) // espera o editor montar
    return () => {
      window.clearTimeout(t)
      fechar()
    }
  }, [editor, id])

  // Ctrl+J abre o assistente de IA
  useEffect(() => {
    const atalho = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setAssistente(true)
      }
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [])

  // clique no nome de um bloco de arquivo: abre pelo processo principal, que só abre tipos
  // seguros (pdf, txt, xlsx...) no programa padrão; qualquer outro só aparece na pasta.
  // Guarda o bloco ao apertar e abre ao soltar (se o mouse quase não se mexeu): ao apertar,
  // a seleção muda e a página pode se mexer um pouco, e aí o "click" do navegador não chega
  // ao nome (acontecia ao clicar num anexo logo abaixo de outro)
  useEffect(() => {
    let apertado: { id: string; x: number; y: number } | null = null
    const apertar = (e: MouseEvent): void => {
      apertado = null
      const alvo = e.target instanceof Element ? e.target.closest('.bn-file-name-with-icon') : null
      if (!alvo || !editor.domElement?.contains(alvo) || e.button !== 0) return
      const id = alvo.closest('[data-id]')?.getAttribute('data-id')
      if (id) apertado = { id, x: e.screenX, y: e.screenY }
    }
    const soltar = (e: MouseEvent): void => {
      const a = apertado
      apertado = null
      if (!a || e.button !== 0 || Math.hypot(e.screenX - a.x, e.screenY - a.y) > 5) return // arrastou
      const bloco = editor.getBlock(a.id)
      const url = bloco?.type === 'file' ? String((bloco.props as { url?: string }).url ?? '') : ''
      if (url.startsWith('cofre://anexo/')) void window.api.anexoAbrir(url)
    }
    document.addEventListener('mousedown', apertar, true)
    document.addEventListener('mouseup', soltar, true)
    return () => {
      document.removeEventListener('mousedown', apertar, true)
      document.removeEventListener('mouseup', soltar, true)
    }
  }, [editor])

  // Ctrl+D com o cursor no texto duplica o bloco (ou os blocos selecionados) logo abaixo.
  // Com blocos selecionados pelos ⠿ quem trata é o selecaoBlocos.ts (ele marca o evento como tratado).
  useEffect(() => {
    const atalho = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (e.key.toLowerCase() !== 'd' || !editor.isFocused()) return
      e.preventDefault()
      duplicarBlocos(
        editor,
        editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block]
      )
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [editor])

  useLayoutEffect(() => {
    let gravando = 0 // gravações desta página em andamento
    const salvar = async (): Promise<void> => {
      window.clearTimeout(timer.current)
      if (!sujo.current) return
      sujo.current = false
      const doc = editor.document // lido na hora, antes de qualquer espera
      const rascunhoAntes = rascunhos.get(id) // aberta de um rascunho: ele já está no doc
      atualizarBusca(id, doc)
      gravando++
      try {
        await gravarPagina(id, doc)
        // só apaga o rascunho que já estava no doc; um mais novo (criado ao fechar a página
        // durante esta gravação, ou por mover blocos) continua valendo
        if (rascunhos.get(id) === rascunhoAntes) rascunhos.delete(id)
        acoesRef.current.tocar(id)
      } catch (e) {
        sujo.current = true // continua pendente; gravarPagina já agendou nova tentativa
        throw e
      } finally {
        gravando--
      }
    }
    pendentes.set(id, salvar)
    return () => {
      window.clearTimeout(timer.current)
      if (pendentes.get(id) === salvar) pendentes.delete(id)
      // fechou com gravação em andamento: guarda o conteúdo também, porque se ela falhar
      // não haveria mais editor de onde tirá-lo (gravar de novo o mesmo conteúdo não faz mal)
      if (!sujo.current && !gravando) return
      // trocou de página: grava o que faltava. O conteúdo fica guardado na memória
      // até a gravação dar certo, para não se perder se o disco falhar.
      const doc = editor.document
      rascunhos.set(id, doc)
      // lê o rascunho NA HORA em que roda (e não faz nada sem ele): se a página for regravada
      // por fora (mover blocos: gravarPaginaFechada), uma nova tentativa ou o salvarPendentes
      // nunca grava por cima uma versão antiga
      const gravarRascunho = async (): Promise<void> => {
        const d = rascunhos.get(id)
        if (!d) return
        await gravarPagina(id, d)
        if (rascunhos.get(id) === d) rascunhos.delete(id)
        if (pendentes.get(id) === gravarRascunho) pendentes.delete(id)
        acoesRef.current.tocar(id)
      }
      pendentes.set(id, gravarRascunho)
      gravarRascunho().catch(() => {}) // a falha já aparece na faixa vermelha
    }
  }, [editor, id])

  const aoMudar = (): void => {
    sujo.current = true
    acoesRef.current.mudou?.(id)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () =>
        pendentes
          .get(id)?.()
          .catch(() => {}),
      600
    )
  }

  const irParaTexto = (): void => {
    const primeiro = editor.document[0]
    if (primeiro) editor.setTextCursorPosition(primeiro, 'start')
    editor.focus()
  }

  return (
    <>
      <div className="barra-topo">
        <div className="trilha-itens">
          {caminho.map((p, n) => (
            <span key={p.id}>
              {n > 0 && <span className="sep">/</span>}
              <button onClick={() => acoes.abrir(p.id)} title={p.titulo || 'Sem título'}>
                <span aria-hidden="true">{p.icone}</span> {p.titulo || 'Sem título'}
              </button>
            </span>
          ))}
        </div>
        {procura && (
          <BarraProcurar
            editor={editor}
            titulo={meta.titulo}
            consulta={procura.consulta}
            achadosTitulo={achadosTitulo}
            tituloAtual={procura.tituloAtual}
            campoTitulo={campoTitulo}
            foco={procura.foco}
            onMudar={(consulta, tituloAtual) =>
              setProcura((p) => (p ? { ...p, consulta, tituloAtual } : p))
            }
            onFechar={() => setProcura(null)}
          />
        )}
        <BotoesDesfazer editor={editor} pagina={id} />
        <MenuExportar editor={editor} titulo={meta.titulo} icone={meta.icone} />
        <button
          className="botao-ia"
          title="Assistente de IA (Ctrl+J)"
          onClick={() => setAssistente(true)}
        >
          <span aria-hidden="true">✨</span> Assistente
        </button>
      </div>
      {assistente && (
        <Suspense fallback={null}>
          <Assistente
            editor={editor as unknown as BlockNoteEditor}
            titulo={meta.titulo}
            onFechar={() => setAssistente(false)}
          />
        </Suspense>
      )}
      {meta.capa && (
        <CapaPagina
          capa={meta.capa}
          paginaId={id}
          titulo={meta.titulo}
          onMudar={(c) => acoes.definirCapa(id, c)}
        />
      )}
      <div className={'pagina' + (meta.capa ? ' com-capa' : '')}>
        <div className="cabecalho">
          {!meta.capa && (
            <div className="cabecalho-acoes">
              <button onClick={() => acoes.definirCapa(id, capaAleatoria())}>
                <span aria-hidden="true">🖼</span> Adicionar capa
              </button>
            </div>
          )}
          <SeletorIcone icone={meta.icone} onEscolher={(i) => acoes.definirIcone(id, i)} />
          {/* título de UMA linha lógica que quebra na tela (como no Notion): textarea que cresce
              com o texto (field-sizing no CSS); Enter vai para o editor, quebras coladas viram espaço */}
          <div className="titulo-caixa">
            <textarea
              ref={campoTitulo}
              className="titulo"
              rows={1}
              value={meta.titulo}
              placeholder="Sem título"
              autoFocus={!meta.titulo}
              spellCheck={false}
              onChange={(e) => {
                const campo = e.target
                const valor = campo.value
                if (!TEM_QUEBRA.test(valor)) return acoes.renomear(id, valor)
                // quebra que não veio pelo colar (ex.: texto solto com o mouse): vira espaço,
                // e o cursor fica no mesmo ponto do texto
                const pos = semQuebras(valor.slice(0, campo.selectionEnd)).length
                acoes.renomear(id, semQuebras(valor))
                requestAnimationFrame(() => campo.setSelectionRange(pos, pos))
              }}
              onPaste={(e) => {
                const texto = e.clipboardData.getData('text/plain')
                if (!TEM_QUEBRA.test(texto)) return
                e.preventDefault()
                // insertText mantém o Ctrl+Z do próprio campo (um passo só para o colar)
                document.execCommand('insertText', false, semQuebras(texto))
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' ||
                  (e.key === 'ArrowDown' && naUltimaLinha(e.currentTarget))
                ) {
                  e.preventDefault()
                  irParaTexto()
                }
              }}
            />
            {procura && (
              <DestaquesTitulo
                titulo={meta.titulo}
                achados={achadosTitulo}
                atual={procura.tituloAtual}
              />
            )}
          </div>
        </div>
        {guardados > 0 && (
          <div className="aviso-conteudo" role="status">
            ⚠ Parte desta página não pôde ser mostrada ({guardados}{' '}
            {guardados === 1 ? 'bloco' : 'blocos'}). Nada foi apagado: o que não aparece continua
            guardado no arquivo da página, no mesmo lugar, mesmo que você edite o resto.
          </div>
        )}
        <BlockNoteView
          editor={editor}
          theme={escuro ? 'dark' : 'light'}
          onChange={aoMudar}
          formattingToolbar={false}
          slashMenu={false}
          sideMenu={false}
          linkToolbar={false}
        >
          {/* ⠿ e + do BlockNote, com o nosso menu (Transformar em, Duplicar, Copiar, Cores, Excluir) */}
          <SideMenuController sideMenu={MenuLateral} />
          <FormattingToolbarController formattingToolbar={BarraFormatacao} />
          {/* barrinha do link, com o endereço (BarraLink.tsx) */}
          <BarraLink />
          {/* 2 ou mais blocos selecionados: barra flutuante com as ações para todos */}
          <BarraSelecao />
          {/* menu "/": títulos 1–4 e expansíveis 1–4 (menuBarra.ts), busca sem acento, sem dicas Ctrl+Alt */}
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={async (busca) => filtrarItensMenu(itensDoMenuBarra(editor), busca)}
          />
        </BlockNoteView>
      </div>
    </>
  )
}

/** texto selecionado para começar o Ctrl+F: no título ou no editor; só um trecho de uma linha
 *  (até 200 caracteres). null = nada selecionado */
function textoSelecionado(
  editor: { prosemirrorView?: EditorView },
  titulo: HTMLTextAreaElement | null
): string | null {
  let texto = ''
  if (titulo && document.activeElement === titulo)
    texto = titulo.value.slice(titulo.selectionStart, titulo.selectionEnd)
  else {
    const view = editor.prosemirrorView
    if (view && view.hasFocus() && !view.state.selection.empty) {
      const { from, to } = view.state.selection
      texto = view.state.doc.textBetween(from, to, '\n', ' ')
    }
  }
  return texto.trim() && !TEM_QUEBRA.test(texto) && texto.length <= 200 ? texto : null
}

/* título: uma linha lógica só (o que vai para o índice nunca tem quebra de linha) */
const TEM_QUEBRA = /[\r\n]/
const semQuebras = (t: string): string => t.replace(/[ \t]*(?:\r\n|\r|\n)+[ \t]*/g, ' ')

/* o cursor está na última linha VISUAL do título? (só aí a seta ↓ vai para o editor; nas
   outras ela anda entre as linhas do título, como no Notion). Mede com uma cópia escondida
   do campo, com a mesma largura e fonte: compara a altura do cursor com a do fim do texto */
function naUltimaLinha(campo: HTMLTextAreaElement): boolean {
  const estilo = getComputedStyle(campo)
  const copia = document.createElement('div')
  for (const p of [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'letterSpacing',
    'lineHeight',
    'paddingLeft',
    'paddingRight',
    'borderLeftWidth',
    'borderRightWidth',
    'boxSizing'
  ] as const)
    copia.style[p] = estilo[p]
  Object.assign(copia.style, {
    position: 'absolute',
    visibility: 'hidden',
    left: '-9999px',
    top: '0',
    width: campo.getBoundingClientRect().width + 'px',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word'
  })
  const pos = campo.selectionEnd
  const cursor = document.createElement('span')
  const fim = document.createElement('span')
  cursor.textContent = fim.textContent = '​'
  copia.append(campo.value.slice(0, pos), cursor, campo.value.slice(pos), fim)
  document.body.appendChild(copia)
  const ultima = cursor.offsetTop >= fim.offsetTop - 1
  copia.remove()
  return ultima
}

/* + e ⠿ à esquerda do bloco; o ⠿ continua arrastando, só o menu dele é o nosso */
function MenuLateral(): React.JSX.Element {
  return <SideMenu dragHandleMenu={MenuBloco} />
}

/* barra que aparece ao selecionar texto: a padrão + botão de código (inline) depois do tachado */
function BarraFormatacao(): React.JSX.Element | null {
  // com blocos selecionados como bloco (⠿, Ctrl/Shift+clique) a barra de texto não aparece
  const editor = useBlockNoteEditor()
  const assinar = useCallback((o: () => void) => assinarSelecao(editor, o), [editor])
  const comBlocos = useSyncExternalStore(assinar, () => haSelecaoDeBlocos(editor))
  // o seletor "Parágrafo ▾" padrão vira o nosso, com a opção "Código"; o ⬇ vira "Salvar como…"
  // e o "A" ganha os fundos fortes (SeletorCor.tsx)
  const itens = getFormattingToolbarItems().map((i) =>
    i.key === 'blockTypeSelect' ? (
      <SeletorTipoBloco key="blockTypeSelect" />
    ) : i.key === 'fileDownloadButton' ? (
      <BotaoSalvarComo key="fileDownloadButton" />
    ) : i.key === 'colorStyleButton' ? (
      <BotaoCor key="colorStyleButton" />
    ) : (
      i
    )
  )
  const k = itens.findIndex((i) => i.key === 'strikeStyleButton')
  itens.splice(k + 1, 0, <BasicTextStyleButton basicTextStyle="code" key="codeStyleButton" />)
  if (comBlocos) return null
  return <FormattingToolbar>{itens}</FormattingToolbar>
}

function SeletorIcone({
  icone,
  onEscolher
}: {
  icone: string
  onEscolher: (i: string) => void
}): React.JSX.Element {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent): void => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    // Esc fecha a grade e devolve o foco ao botão do ícone
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.isComposing || !caixa.current?.contains(e.target as Node)) return
      e.preventDefault()
      e.stopPropagation()
      setAberto(false)
      caixa.current.querySelector<HTMLElement>('.icone-grande')?.focus()
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])

  const escolher = (i: string): void => {
    onEscolher(i)
    setAberto(false)
  }

  return (
    <div className="seletor-icone" ref={caixa}>
      <button
        className="icone-grande"
        title="Trocar ícone"
        aria-label="Trocar ícone da página"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
      >
        <span aria-hidden="true">{icone || '📄'}</span>
      </button>
      {aberto && (
        <div className="popover" role="dialog" aria-label="Escolher ícone">
          <GradeEmojis onEscolher={escolher} />
        </div>
      )}
    </div>
  )
}
