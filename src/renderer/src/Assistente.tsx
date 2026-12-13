import { useEffect, useRef, useState } from 'react'
import type { Block, BlockNoteEditor, PartialBlock } from '@blocknote/core'
import { CaixaAviso, TEMPO_AVISO_PAINEL } from './CaixaAviso'
import { usePrenderFoco } from './prenderFoco'

/* =========================================================
   ASSISTENTE DE IA DA PÁGINA
   - Organizar: só muda a ORDEM dos blocos e adiciona TÍTULOS (seu texto não muda)
   - Melhorar texto: reescreve e formata (pode mudar o texto)
   - Resumir: coloca um resumo no topo
   Sempre mostra uma prévia antes de aplicar. Ctrl+Z desfaz.
   ========================================================= */
type Modo = 'organizar' | 'melhorar' | 'resumir'
type Etapa = 'escolher' | 'gerando' | 'manual' | 'previa' | 'erro'

interface Pedido {
  modo: Modo
  sistema: string
  texto: string
  json: boolean
  blocosPorId: Map<string, Block>
  resumoPorId: Map<string, string>
  markdownOriginal: string
}

interface Proposta {
  modo: Modo
  blocos: PartialBlock[]
  antes: string
  depois: string
  aviso: string
}

const MODOS: { id: Modo; icone: string; nome: string; desc: string }[] = [
  {
    id: 'organizar',
    icone: '🗂️',
    nome: 'Organizar',
    desc: 'Agrupa os assuntos e coloca títulos de seção. Seu texto não muda: só a ordem dos blocos.'
  },
  {
    id: 'melhorar',
    icone: '✍️',
    nome: 'Melhorar texto',
    desc: 'Corrige, reescreve e formata a página (títulos, listas, negrito). Pode mudar as palavras.'
  },
  {
    id: 'resumir',
    icone: '📝',
    nome: 'Resumir',
    desc: 'Coloca um resumo com as ideias principais no topo da página.'
  }
]

const SISTEMA_ORGANIZAR = `Você organiza anotações pessoais em português do Brasil.
Você NUNCA reescreve, resume ou corta o texto do usuário: só decide a ORDEM dos blocos e quais TÍTULOS de seção colocar antes de cada grupo.
Regras:
- Agrupe blocos do mesmo assunto e ordene do geral para o específico (contexto → conceitos → detalhes ou passos → exemplos → pendências e tarefas → referências).
- Títulos curtos (2 a 5 palavras), claros, sem emoji e sem ponto final.
- Não crie seções demais: normalmente de 2 a 6. Evite seção com um único bloco, a não ser que faça muito sentido.
- Se um bloco já for um título adequado para a seção, use "titulo": null e coloque esse bloco primeiro na seção.
- Mantenha juntos blocos que dependem um do outro (um texto e a lista logo abaixo dele, um passo a passo, uma pergunta e a resposta).
- Use "nivel": 2 para seções e 3 para subseções.
- Use cada id exatamente uma vez. Não invente ids.
Responda SOMENTE com JSON neste formato:
{"secoes":[{"titulo":"Título da seção ou null","nivel":2,"blocos":["b1","b2"]}]}`

const SISTEMA_MELHORAR = `Você é um editor de anotações em português do Brasil.
Reescreva a página em Markdown deixando-a clara e bem organizada:
- corrija ortografia, gramática e pontuação;
- organize com títulos (## e ###), listas, **negrito** nos termos importantes e tabelas quando fizer sentido;
- NÃO remova informações, números, datas, links, comandos ou código, e não invente fatos;
- mantenha os blocos de código exatamente como estão;
- mantenha EXATAMENTE iguais as linhas de imagem no formato ![...](...);
- não repita o título da página no começo (ele já existe).
Responda somente com o Markdown, sem comentários antes ou depois.`

const SISTEMA_RESUMIR = `Você resume anotações em português do Brasil.
Escreva um resumo curto em Markdown: uma frase de abertura e de 3 a 6 tópicos com as ideias principais.
Use somente informações que estão no texto. Responda somente com o Markdown, sem título.`

// fora do componente: a regra de pureza do React não vê o relógio dentro dos tratadores
const agora = (): number => performance.now()
const ms = (desde: number): number => Math.round(agora() - desde)

/* mensagem do erro sem o prefixo do Electron. Rede de segurança: texto técnico que escapou
   (net::ERR_…, "Unexpected token…" do JSON, TypeError em inglês) nunca aparece cru */
const limparErro = (e: unknown): string => {
  const m = String((e as Error)?.message ?? e).replace(
    /^Error invoking remote method '[^']+': (\w*Error: )?/,
    ''
  )
  if (/net::ERR_/.test(m))
    return 'Sem conexão com a internet (ou o Google não respondeu). Confira a conexão e tente de novo. O modo manual funciona sem internet.'
  if (
    e instanceof SyntaxError ||
    e instanceof TypeError ||
    /Unexpected token|is not valid JSON|JSON at position|Unexpected end of JSON/i.test(m)
  )
    return 'A resposta veio de um jeito inesperado. Tente de novo.'
  return m
}

/* tira os ids dos blocos (o editor cria ids novos ao inserir) */
function semIds(b: Block): PartialBlock {
  const c = JSON.parse(JSON.stringify(b)) as Record<string, unknown>
  const limpar = (x: Record<string, unknown>): void => {
    delete x.id
    if (Array.isArray(x.children)) (x.children as Record<string, unknown>[]).forEach(limpar)
  }
  limpar(c)
  return c as PartialBlock
}

function extrairJson(t: string): unknown {
  const i = t.indexOf('{')
  const f = t.lastIndexOf('}')
  const erro = 'A resposta não veio no formato esperado (JSON). Tente de novo.'
  if (i < 0 || f < i) throw new Error(erro)
  try {
    return JSON.parse(t.slice(i, f + 1))
  } catch {
    throw new Error(erro) // nunca o "Unexpected token…" em inglês
  }
}

function tirarCercaMarkdown(t: string): string {
  const m = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i.exec(t.trim())
  return (m ? m[1] : t).trim()
}

interface Props {
  editor: BlockNoteEditor
  titulo: string
  onFechar: () => void
}

export default function Assistente({ editor, titulo, onFechar }: Props): React.JSX.Element {
  const [etapa, setEtapa] = useState<Etapa>('escolher')
  const [provedor, setProvedor] = useState<'manual' | 'gemini'>('manual')
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [resposta, setResposta] = useState('')
  const [proposta, setProposta] = useState<Proposta | null>(null)
  const [erro, setErro] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [avisoChave, setAvisoChave] = useState('') // chave do Gemini salva que não pôde ser lida
  const [segundos, setSegundos] = useState(0) // há quanto tempo está esperando o Gemini
  // cada pedido ao Gemini tem um número; Cancelar (ou fechar) troca o número, e uma resposta
  // que chegar depois disso é jogada fora (nunca vira prévia nem muda a página)
  const geracao = useRef(0)
  const esperando = useRef(false)

  // fechar o Assistente (✕, Esc, clicar fora) no meio da espera também cancela a chamada
  useEffect(
    () => () => {
      if (esperando.current) void window.api.iaCancelar()
    },
    []
  )

  useEffect(() => {
    if (etapa !== 'gerando') return
    const inicio = agora() // o contador volta a 0 em comecar(), antes de entrar aqui
    const t = window.setInterval(() => setSegundos(Math.floor((agora() - inicio) / 1000)), 250)
    return () => window.clearInterval(t)
  }, [etapa])

  useEffect(() => {
    void window.api.iaStatus().then((s) => {
      setProvedor(s.provedor === 'gemini' && s.temChave ? 'gemini' : 'manual')
      setAvisoChave(s.provedor === 'gemini' && !s.temChave ? s.aviso : '')
    })
  }, [])
  // diálogo: foco preso dentro, Esc fecha e o foco volta para onde estava (prenderFoco.ts)
  const caixa = useRef<HTMLDivElement>(null)
  usePrenderFoco(caixa, onFechar)

  /* ---------- 1. monta o pedido ---------- */
  const preparar = async (modo: Modo): Promise<Pedido> => {
    const blocos = editor.document
    const markdownOriginal = (await editor.blocksToMarkdownLossy(blocos)).trim()
    if (!markdownOriginal) throw new Error('A página está vazia.')
    const blocosPorId = new Map<string, Block>()
    const resumoPorId = new Map<string, string>()
    let texto: string

    if (modo === 'organizar') {
      if (blocos.length < 3) throw new Error('A página tem poucos blocos para organizar.')
      const linhas: string[] = []
      for (let i = 0; i < blocos.length; i++) {
        const id = 'b' + (i + 1)
        const md = (await editor.blocksToMarkdownLossy([blocos[i]])).trim()
        const curto = md.replace(/\s*\n\s*/g, ' ⏎ ').slice(0, 600) || '(vazio)'
        blocosPorId.set(id, blocos[i])
        resumoPorId.set(id, curto.length > 90 ? curto.slice(0, 90) + '…' : curto)
        linhas.push(`[${id}] (${blocos[i].type}) ${curto}`)
      }
      texto = `Título da página: ${titulo || 'Sem título'}\n\nBlocos (id, tipo e conteúdo):\n${linhas.join('\n')}`
    } else {
      texto = `Título da página: ${titulo || 'Sem título'}\n\nConteúdo:\n${markdownOriginal}`
    }
    if (texto.length > 80_000)
      throw new Error('A página é grande demais para o assistente. Divida em subpáginas.')

    return {
      modo,
      texto,
      json: modo === 'organizar',
      sistema:
        modo === 'organizar'
          ? SISTEMA_ORGANIZAR
          : modo === 'melhorar'
            ? SISTEMA_MELHORAR
            : SISTEMA_RESUMIR,
      blocosPorId,
      resumoPorId,
      markdownOriginal
    }
  }

  /* ---------- 2. transforma a resposta em proposta ---------- */
  const processar = async (p: Pedido, resp: string): Promise<Proposta> => {
    if (p.modo === 'organizar') {
      const plano = extrairJson(resp) as {
        secoes?: { titulo?: string | null; nivel?: number; blocos?: string[] }[]
      }
      const usados = new Set<string>()
      const novos: PartialBlock[] = []
      const depois: string[] = []
      for (const s of Array.isArray(plano?.secoes) ? plano.secoes : []) {
        if (!s || typeof s !== 'object' || !Array.isArray(s.blocos)) continue
        const ids = s.blocos.filter((id) => p.blocosPorId.has(id) && !usados.has(id))
        if (!ids.length) continue
        const t = typeof s.titulo === 'string' ? s.titulo.trim().slice(0, 120) : ''
        if (t) {
          const nivel = s.nivel === 3 ? 3 : 2
          novos.push({ type: 'heading', props: { level: nivel }, content: t })
          depois.push((nivel === 3 ? '   ' : '') + '▸ ' + t.toUpperCase())
        }
        for (const id of ids) {
          usados.add(id)
          novos.push(semIds(p.blocosPorId.get(id)!))
          depois.push('      ' + p.resumoPorId.get(id))
        }
      }
      const faltando = [...p.blocosPorId.keys()].filter((id) => !usados.has(id))
      for (const id of faltando) {
        novos.push(semIds(p.blocosPorId.get(id)!))
        depois.push('      ' + p.resumoPorId.get(id))
      }
      if (!usados.size) throw new Error('A IA não devolveu uma organização válida. Tente de novo.')
      return {
        modo: p.modo,
        blocos: novos,
        antes: [...p.resumoPorId.values()].map((r) => '      ' + r).join('\n'),
        depois: depois.join('\n'),
        aviso: faltando.length
          ? `${faltando.length} bloco(s) que a IA esqueceu foram mantidos no fim — nada se perde.`
          : 'Todos os blocos foram mantidos, com o texto exatamente igual.'
      }
    }

    let md = tirarCercaMarkdown(resp)
    if (!md) throw new Error('A resposta veio vazia.')
    let aviso = ''

    if (p.modo === 'melhorar') {
      // garante que nenhuma imagem do cofre suma
      const imagens = p.markdownOriginal.match(/!\[[^\]]*\]\(cofre:\/\/[^)]+\)/g) ?? []
      const perdidas = imagens.filter((img) => !md.includes(img.slice(img.indexOf('](') + 2, -1)))
      if (perdidas.length) {
        md += '\n\n' + perdidas.join('\n\n')
        aviso = `${perdidas.length} imagem(ns) que a IA tirou foram colocadas de volta no fim.`
      }
      return {
        modo: p.modo,
        blocos: await editor.tryParseMarkdownToBlocks(md),
        antes: p.markdownOriginal,
        depois: md,
        aviso
      }
    }

    const comTitulo = '### 📝 Resumo\n\n' + md + '\n\n---'
    return {
      modo: p.modo,
      blocos: await editor.tryParseMarkdownToBlocks(comTitulo),
      antes: '(o resto da página continua igual)',
      depois: comTitulo,
      aviso: 'O resumo entra no topo da página; nada do que já existe é apagado.'
    }
  }

  /* ---------- fluxo ---------- */
  const comecar = async (modo: Modo): Promise<void> => {
    setErro('')
    const minha = ++geracao.current
    try {
      let t = agora()
      const p = await preparar(modo)
      const tempos = ['preparar ' + ms(t) + ' ms']
      setPedido(p)
      setResposta('')
      if (provedor === 'manual') {
        setEtapa('manual')
        return
      }
      setSegundos(0)
      setEtapa('gerando')
      esperando.current = true
      t = agora()
      let r: string
      try {
        r = await window.api.iaGerar(p.sistema, p.texto, p.json)
      } finally {
        if (minha === geracao.current) esperando.current = false
      }
      tempos.push('Gemini (ida e volta) ' + ms(t) + ' ms')
      if (minha !== geracao.current) return // cancelado: a resposta não é usada
      t = agora()
      const prop = await processar(p, r)
      tempos.push('processar ' + ms(t) + ' ms')
      if (minha !== geracao.current) return
      console.info('[ia] ' + modo + ': ' + tempos.join(' · '))
      setProposta(prop)
      setEtapa('previa')
    } catch (e) {
      if (minha !== geracao.current) return // erro de um pedido cancelado (o "Cancelado.")
      setErro(limparErro(e))
      setEtapa('erro')
    }
  }

  /* Cancelar: aborta a chamada no processo principal e volta para a escolha do modo */
  const cancelar = (): void => {
    geracao.current++
    esperando.current = false
    void window.api.iaCancelar()
    setEtapa('escolher')
  }

  const aplicarRespostaManual = async (): Promise<void> => {
    if (!pedido) return
    try {
      setProposta(await processar(pedido, resposta))
      setEtapa('previa')
    } catch (e) {
      setErro(limparErro(e))
    }
  }

  const aplicar = (): void => {
    if (!proposta) return
    const t = agora()
    if (proposta.modo === 'resumir')
      editor.insertBlocks(proposta.blocos, editor.document[0], 'before')
    else editor.replaceBlocks(editor.document, proposta.blocos)
    console.info('[ia] ' + proposta.modo + ': aplicar ' + ms(t) + ' ms')
    onFechar()
  }

  const textoManual = pedido
    ? `=== INSTRUÇÕES ===\n${pedido.sistema}\n\n=== PEDIDO ===\n${pedido.texto}`
    : ''

  const copiar = async (): Promise<void> => {
    await navigator.clipboard.writeText(textoManual)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  return (
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div
        ref={caixa}
        className="modal modal-ia"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-assistente"
      >
        <div className="modal-topo">
          <h2 id="titulo-assistente">
            <span aria-hidden="true">✨</span> Assistente de IA
          </h2>
          <button className="fechar" aria-label="Fechar" title="Fechar (Esc)" onClick={onFechar}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <p className="sutil">
          {provedor === 'gemini'
            ? 'Usando o Gemini (automático).'
            : 'Modo manual: você cola o pedido no Claude e traz a resposta.'}{' '}
          Troque em Configurações → Assistente de IA.
        </p>
        {avisoChave && (
          <p className="aviso-chave" role="status">
            ⚠ {avisoChave} Até lá, o Assistente usa o modo manual.
          </p>
        )}

        {etapa === 'escolher' && (
          <div className="modos-ia">
            {MODOS.map((m) => (
              <button key={m.id} className="cartao-ia" onClick={() => comecar(m.id)}>
                <span className="cartao-icone">{m.icone}</span>
                <b>{m.nome}</b>
                <span className="sutil">{m.desc}</span>
              </button>
            ))}
          </div>
        )}

        {etapa === 'gerando' && (
          <div className="gerando-ia">
            <p className="mensagem" role="status">
              Pensando… {segundos} s
            </p>
            <div className="botoes">
              <button className="botao" onClick={cancelar}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {etapa === 'manual' && (
          <div className="manual-ia">
            <p>
              <b>1.</b> Copie o pedido e cole numa conversa nova no{' '}
              <a href="https://claude.ai/new" target="_blank" rel="noreferrer">
                Claude
              </a>
              .
            </p>
            <textarea readOnly value={textoManual} rows={6} />
            <div className="botoes">
              <button className="botao primario" onClick={copiar}>
                {copiado ? '✓ Copiado!' : 'Copiar pedido'}
              </button>
            </div>
            <p>
              <b>2.</b> Copie a resposta inteira do Claude e cole aqui:
            </p>
            <textarea
              value={resposta}
              onChange={(e) => setResposta(e.target.value)}
              rows={6}
              placeholder="Cole a resposta aqui…"
            />
            {erro && (
              <CaixaAviso como="p" className="erro" papel="alert" onFechar={() => setErro('')}>
                <span className="aviso-texto">{erro}</span>
              </CaixaAviso>
            )}
            <div className="botoes">
              <button
                className="botao primario"
                disabled={!resposta.trim()}
                onClick={aplicarRespostaManual}
              >
                Ver prévia
              </button>
              <button className="botao" onClick={() => setEtapa('escolher')}>
                Voltar
              </button>
            </div>
          </div>
        )}

        {etapa === 'previa' && proposta && (
          <>
            {proposta.aviso && <p className="mensagem">{proposta.aviso}</p>}
            <div className="previa-ia">
              <div>
                <h4>Antes</h4>
                <pre>{proposta.antes}</pre>
              </div>
              <div>
                <h4>Depois</h4>
                <pre>{proposta.depois}</pre>
              </div>
            </div>
            <div className="botoes">
              <button className="botao primario" onClick={aplicar}>
                Aplicar na página
              </button>
              {provedor === 'gemini' && pedido && (
                <button className="botao" onClick={() => comecar(pedido.modo)}>
                  Tentar de novo
                </button>
              )}
              <button className="botao" onClick={() => setEtapa('escolher')}>
                Descartar
              </button>
            </div>
            <p className="sutil">Depois de aplicar, Ctrl+Z desfaz.</p>
          </>
        )}

        {etapa === 'erro' && (
          <>
            <p className="erro">{erro}</p>
            <div className="botoes">
              <button className="botao" onClick={() => setEtapa('escolher')}>
                Voltar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/* =========================================================
   SEÇÃO DAS CONFIGURAÇÕES
   ========================================================= */
/** `statusInicial` vem das Configurações, que só abrem com ele já lido: assim a seção já nasce
 *  com a altura certa (antes ela aparecia um instante depois e empurrava o painel ~150 px para
 *  baixo, e um clique feito nesse instante caía nela em vez do botão que estava ali) */
export function SecaoIA({ statusInicial }: { statusInicial: StatusIA }): React.JSX.Element {
  const [status, setStatus] = useState<StatusIA>(statusInicial)
  const [escolha, setEscolha] = useState<'manual' | 'gemini'>(statusInicial.provedor)
  const [chave, setChave] = useState('')
  const [modelos, setModelos] = useState<string[]>([])
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    if (statusInicial.temChave)
      void window.api
        .iaModelos()
        .then(setModelos)
        .catch(() => undefined)
  }, [statusInicial])
  // enquanto a lista de modelos (pela internet) não chega, mostra só o modelo atual: a linha
  // "Modelo:" já ocupa o lugar dela e o painel não pula quando a lista chega
  const opcoesModelo = modelos.length
    ? modelos
    : status.temChave && status.modelo
      ? [status.modelo]
      : []

  const salvar = async (novo: {
    provedor?: 'manual' | 'gemini'
    chave?: string
    modelo?: string
  }): Promise<void> => {
    setOcupado(true)
    setMsg(novo.chave ? 'Testando a chave…' : '')
    try {
      const s = await window.api.iaSalvar(novo)
      setStatus(s)
      if (s.provedor === 'gemini') {
        // já salvo; a lista (de novo pela internet) é só para o seletor: se falhar, fica a atual
        setModelos(await window.api.iaModelos().catch(() => [s.modelo]))
        setMsg('✓ Gemini conectado. Modelo: ' + s.modelo)
      } else setMsg('✓ Modo manual ativado.')
      setChave('')
    } catch (e) {
      setMsg('⚠ ' + limparErro(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section>
      <h3>Assistente de IA</h3>
      <div className="segmentado">
        <button
          className={escolha === 'manual' ? 'sel' : ''}
          onClick={() => {
            setEscolha('manual')
            void salvar({ provedor: 'manual' })
          }}
        >
          ✋ Manual (Claude)
        </button>
        <button
          className={escolha === 'gemini' ? 'sel' : ''}
          onClick={() => {
            setEscolha('gemini')
            if (status.temChave) void salvar({ provedor: 'gemini' })
          }}
        >
          ⚡ Gemini (automático)
        </button>
      </div>

      {escolha === 'manual' && (
        <p className="sutil">
          Grátis e sem chave: o app monta o pedido, você cola no Claude e cola a resposta de volta.
          Seus textos só vão para onde você colar.
        </p>
      )}

      {/* chave salva que não pôde ser lida, ou configuração ilegível: aparece nos dois modos */}
      {status.aviso && !status.temChave && <p className="aviso-chave">⚠ {status.aviso}</p>}

      {escolha === 'gemini' && (
        <>
          <p className="sutil">
            Crie uma chave grátis em{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              aistudio.google.com/apikey
            </a>
            . Atenção: na camada grátis, o Google pode usar os textos enviados para melhorar os
            produtos dele — para páginas muito pessoais, prefira o modo manual.
          </p>
          <div className="busca-capa">
            <input
              className="campo"
              placeholder={
                status.temChave
                  ? 'Chave salva ✓ (cole outra para trocar)'
                  : 'Cole a chave do Gemini'
              }
              value={chave}
              onChange={(e) => setChave(e.target.value)}
            />
            <button
              className="botao primario"
              disabled={ocupado || !chave.trim()}
              onClick={() => salvar({ provedor: 'gemini', chave: chave.trim() })}
            >
              Salvar e testar
            </button>
          </div>
          {opcoesModelo.length > 0 && status.provedor === 'gemini' && (
            <label className="linha-modelo">
              Modelo:
              <select
                value={status.modelo}
                disabled={ocupado}
                onChange={(e) => salvar({ provedor: 'gemini', modelo: e.target.value })}
              >
                {opcoesModelo.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {msg && (
        // "Testando a chave…" fica enquanto testa; "✓ …" some sozinho; "⚠ …" fica até fechar
        <CaixaAviso
          key={msg}
          como="p"
          className="mensagem"
          papel={msg.startsWith('⚠') ? 'alert' : 'status'}
          tempo={msg.startsWith('✓') ? TEMPO_AVISO_PAINEL : null}
          onFechar={() => setMsg('')}
        >
          <span className="aviso-texto">{msg}</span>
        </CaixaAviso>
      )}
    </section>
  )
}
