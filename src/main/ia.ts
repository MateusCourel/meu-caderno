import { app, net } from 'electron'
import { tratar } from './seguranca'
import { pastaPortatil } from './loja'
import { registrarFonteDeChaves } from './registro'
import { join } from 'path'
import { gravarAtomico } from './gravacao'
import { avisoConfigIlegivel, lerConfig } from './configArquivo'
import {
  camposDaChave,
  lerChave,
  migrarChave,
  novaChave,
  quandoProtecaoGravada,
  SEM_CHAVE,
  semChave
} from './chaves'
import type { Chave } from './chaves'

/* =========================================================
   ASSISTENTE DE IA
   - "gemini": chama a API do Google (chave grátis do AI Studio)
   - "manual": o app só monta o pedido; você cola no Claude e cola a resposta de volta
   A chave fica nos dados do Windows, fora do cofre e fora do projeto, criptografada
   pelo safeStorage (chaves.ts); a página só fica sabendo SE há chave, nunca qual é.
   ========================================================= */
interface ConfigIA {
  provedor: 'manual' | 'gemini'
  modelo: string
}

let cfg: ConfigIA = { provedor: 'manual', modelo: '' }
let chave: Chave = SEM_CHAVE
// o registro de erros tira a chave de qualquer linha (registro.ts)
registrarFonteDeChaves(() => [chave.valor, chave.textoPuro])
const API_GOOGLE = 'https://generativelanguage.googleapis.com/v1beta'

/* SÓ PARA OS TESTES AUTOMÁTICOS (como MEU_CADERNO_TESTE_ATUALIZACAO): fora do app empacotado e com
   MEU_CADERNO_TESTE_GEMINI="http://127.0.0.1:<porta>/<caminho>", as chamadas vão para esse servidor
   falso local (para testar 401, 429, 500, HTML, conexão recusada...). Só 127.0.0.1/localhost. */
function apiDeTeste(): string | null {
  const v = process.env.MEU_CADERNO_TESTE_GEMINI
  if (app.isPackaged || !v) return null
  try {
    const u = new URL(v)
    if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(u.hostname)) return null
    return v.replace(/\/+$/, '')
  } catch {
    return null
  }
}
const API = apiDeTeste() ?? API_GOOGLE
const NOME = 'Gemini'
const arq = (): string => join(pastaPortatil() ?? app.getPath('userData'), 'meu-caderno-ia.json')

/* lê o arquivo; uma chave antiga em texto puro é criptografada e o arquivo é regravado sem ela
   (se a migração falhar, a chave antiga continua valendo como estava) */
function carregar(): void {
  const leitura = lerConfig(arq())
  const lido: Record<string, unknown> = leitura.estado === 'ok' ? leitura.dados : {}
  cfg = {
    provedor: lido.provedor === 'gemini' ? 'gemini' : 'manual',
    modelo: typeof lido.modelo === 'string' ? lido.modelo : ''
  }
  chave = lerChave(lido.chaveCifrada, lido.chave, NOME)
  // ilegível (truncado, mexido à mão): já virou uma cópia "…corrompido-<data>.json"; o arquivo
  // só é regravado quando a pessoa salvar de novo nas Configurações. Nada do conteúdo vai para o log
  if (leitura.estado === 'ilegivel')
    chave = { ...SEM_CHAVE, aviso: avisoConfigIlegivel('do Assistente de IA', leitura.copia) }
  // a chave antiga continua valendo; o texto puro só sai do arquivo quando a proteção
  // do Windows já está gravada no disco (ver chaves.ts)
  if (chave.textoPuro)
    quandoProtecaoGravada(() => {
      const migrada = migrarChave(chave) // null se, nesse meio-tempo, uma chave nova foi salva
      if (migrada) {
        chave = migrada
        void gravar()
      }
    })
}

async function gravar(): Promise<void> {
  const dados = { ...cfg, ...camposDaChave(chave, 'chaveCifrada', 'chave') }
  try {
    await gravarAtomico(arq(), JSON.stringify(dados, null, 2))
  } catch (e) {
    console.error('Não consegui salvar a configuração da IA:', (e as Error)?.message ?? 'erro')
  }
}

/* o que a página pode saber: provedor, modelo, SE há chave e o aviso (nunca a chave) */
const status = (): {
  provedor: ConfigIA['provedor']
  modelo: string
  temChave: boolean
  aviso: string
} => ({
  provedor: cfg.provedor,
  modelo: cfg.modelo,
  temChave: !!chave.valor,
  aviso: chave.aviso
})

/* mensagens para a pessoa: em português claro, sem códigos técnicos e nunca com a chave */
const MSG_CHAVE =
  'A chave do Gemini não foi aceita (ou não tem permissão para usar o Gemini). Confira se ela foi ' +
  'colada inteira em Configurações → Assistente de IA, ou crie outra em aistudio.google.com/apikey.'
const MSG_SEM_INTERNET =
  'Sem conexão com a internet (ou o Google não respondeu). Confira a conexão e tente de novo. ' +
  'O modo manual funciona sem internet.'
const MSG_INESPERADA = 'O Gemini respondeu de um jeito inesperado. Tente de novo.'

function erroGemini(status: number, texto: string): Error {
  // só o código vai para o terminal/log (o texto do Google pode trazer detalhes da conta)
  console.warn('[ia] o Gemini respondeu com o código ' + status)
  if (status === 401 || status === 403 || (status === 400 && /API_KEY|api key/i.test(texto)))
    return new Error(MSG_CHAVE)
  if (status === 404)
    return new Error('Modelo não encontrado. Escolha outro modelo nas Configurações.')
  if (status === 429)
    return new Error(
      'Você chegou ao limite de uso da camada grátis do Gemini. Espere um pouco e tente de novo ' +
        'mais tarde (o limite diário volta no dia seguinte).'
    )
  if (status >= 500)
    return new Error('O Gemini está com problemas agora. Tente de novo em alguns minutos.')
  return new Error(
    'O Gemini não aceitou o pedido. Tente de novo; se continuar, escolha outro modelo nas Configurações.'
  )
}

/* falha antes de haver resposta (sem internet, DNS, conexão recusada, tempo esgotado…):
   o net.fetch rejeita com textos como "net::ERR_INTERNET_DISCONNECTED" — nunca mostrados crus */
function erroDeRede(e: unknown): Error {
  const m = String((e as Error)?.message ?? e)
  console.warn('[ia] falha de rede ao chamar o Gemini: ' + (/net::[A-Z_]+/.exec(m)?.[0] ?? 'erro'))
  return new Error(MSG_SEM_INTERNET, { cause: e })
}

/* net.fetch que transforma a falha de rede em mensagem clara (o cancelamento passa como está) */
async function buscar(url: string, opcoes: RequestInit): Promise<Response> {
  try {
    return await net.fetch(url, opcoes)
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' || opcoes.signal?.aborted) throw e
    throw erroDeRede(e)
  }
}

/* corpo da resposta lido como JSON; HTML, texto ou JSON cortado viram a mensagem "inesperada"
   (nunca o "Unexpected token…" do JSON.parse) */
async function lerJson<T>(r: Response): Promise<T> {
  let texto: string
  try {
    texto = await r.text()
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    throw erroDeRede(e)
  }
  try {
    const j = JSON.parse(texto) as unknown
    if (!j || typeof j !== 'object') throw new Error('não é um objeto')
    return j as T
  } catch {
    console.warn('[ia] a resposta do Gemini não era JSON')
    throw new Error(MSG_INESPERADA)
  }
}

/* resposta de erro do Gemini sem a chave (por garantia: o texto vira mensagem na página) */
async function erroDaResposta(r: Response, chaveUsada: string): Promise<Error> {
  const texto = await r.text().catch(() => '')
  return erroGemini(r.status, semChave(texto, chaveUsada))
}

/* lista os modelos de texto disponíveis para a chave e coloca os "Flash" mais novos primeiro */
async function listarModelos(chaveUsada: string): Promise<string[]> {
  const r = await buscar(API + '/models?pageSize=200', {
    headers: { 'x-goog-api-key': chaveUsada }
  })
  if (!r.ok) throw await erroDaResposta(r, chaveUsada)
  const j = await lerJson<{
    models?: { name?: unknown; supportedGenerationMethods?: string[] }[]
  }>(r)
  const nomes = (Array.isArray(j.models) ? j.models : [])
    .filter((m) => typeof m?.name === 'string')
    .filter((m) => m.supportedGenerationMethods?.includes?.('generateContent'))
    .map((m) => (m.name as string).replace(/^models\//, ''))
    .filter((n) => n.startsWith('gemini') && !/(live|tts|image|audio|robotics|embed)/i.test(n))
  const versao = (n: string): number => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] || '0')
  const nota = (n: string): number =>
    (/flash/.test(n) ? 2 : 0) + (/(lite|preview|exp)/.test(n) ? -1 : 0) + versao(n) / 100
  return nomes.sort((a, b) => nota(b) - nota(a))
}

/* "pensamento" reduzido: os pedidos do Assistente (organizar, melhorar, resumir) são simples e
   o pensamento longo é o que mais demora. Gemini 3 em diante (3.5 Flash incluído): thinkingLevel
   "low" (aceito por todos os 3.x, Flash e Pro; o "minimal" não existe no Pro). Gemini 2.5:
   thinkingBudget 512 (dentro da faixa do Flash, do Flash-Lite e do Pro; 0 o Pro recusa).
   Outros modelos: nada. Nunca os dois juntos (o Gemini recusa com 400). Se o modelo recusar,
   tenta de novo sem a configuração e lembra disso para esse modelo até fechar o app. */
type Pensamento = { thinkingLevel: string } | { thinkingBudget: number } | null
const semPensamentoReduzido = new Set<string>()
function pensamentoReduzido(modelo: string): Pensamento {
  if (semPensamentoReduzido.has(modelo)) return null
  const versao = parseFloat(/^gemini-(\d+(?:\.\d+)?)/.exec(modelo)?.[1] || '0')
  if (versao >= 3) return { thinkingLevel: 'low' }
  if (versao >= 2.5) return { thinkingBudget: 512 }
  return null
}
const recusouPensamento = (status: number, texto: string): boolean =>
  status === 400 && /think/i.test(texto) && !/API_KEY|api key/i.test(texto)

/* uma chamada por vez: o Cancelar do Assistente aborta a que estiver em andamento */
let emAndamento: AbortController | null = null
const CANCELADO = 'Cancelado.'
const ms = (desde: number): number => Math.round(performance.now() - desde)

/* corpo do pedido (montado antes, para medir à parte da chamada) */
const corpo = (sistema: string, pedido: string, json: boolean, pensamento: Pensamento): string =>
  JSON.stringify({
    systemInstruction: { parts: [{ text: sistema }] },
    contents: [{ role: 'user', parts: [{ text: pedido }] }],
    generationConfig: {
      temperature: 0.3,
      ...(json ? { responseMimeType: 'application/json' } : {}),
      ...(pensamento ? { thinkingConfig: pensamento } : {})
    }
  })

const chamar = (body: string, chaveUsada: string, sinal: AbortSignal): Promise<Response> =>
  buscar(`${API}/models/${encodeURIComponent(cfg.modelo)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chaveUsada },
    body,
    signal: sinal
  })

async function gerar(sistema: string, pedido: string, json: boolean): Promise<string> {
  if (!chave.valor || !cfg.modelo)
    throw new Error(chave.aviso || 'Configure o Gemini em Configurações → Assistente de IA.')
  const t0 = performance.now()
  const chaveUsada = chave.valor
  emAndamento?.abort() // uma chamada esquecida não fica rodando
  const controle = new AbortController()
  emAndamento = controle
  let estourou = false
  const limite = setTimeout(() => {
    estourou = true
    controle.abort()
  }, 120_000)
  const tempos: string[] = []
  try {
    const pensamento = pensamentoReduzido(cfg.modelo)
    let body = corpo(sistema, pedido, json, pensamento)
    tempos.push('preparar ' + ms(t0) + ' ms')
    let t = performance.now()
    let r = await chamar(body, chaveUsada, controle.signal)
    tempos.push(
      'chamada ' + ms(t) + ' ms' + (pensamento ? ' (' + JSON.stringify(pensamento) + ')' : '')
    )
    if (!r.ok && pensamento) {
      const texto = await r.text().catch(() => '')
      if (!recusouPensamento(r.status, texto))
        throw erroGemini(r.status, semChave(texto, chaveUsada))
      // o modelo não aceita essa configuração: vai sem ela (e não tenta mais com este modelo)
      semPensamentoReduzido.add(cfg.modelo)
      body = corpo(sistema, pedido, json, null)
      t = performance.now()
      r = await chamar(body, chaveUsada, controle.signal)
      tempos.push('nova chamada sem o pensamento reduzido ' + ms(t) + ' ms')
    }
    if (!r.ok) throw await erroDaResposta(r, chaveUsada)
    t = performance.now()
    const j = await lerJson<{
      candidates?: {
        finishReason?: string
        content?: { parts?: { text?: string; thought?: boolean }[] }
      }[]
    }>(r)
    const c = Array.isArray(j.candidates) ? j.candidates[0] : undefined
    const partes = Array.isArray(c?.content?.parts) ? c.content.parts : []
    const texto = partes
      .filter((p) => !p?.thought)
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .join('')
      .trim()
    tempos.push('processar a resposta ' + ms(t) + ' ms')
    if (!texto) {
      console.warn('[ia] resposta vazia do Gemini: ' + (c?.finishReason || 'vazio'))
      throw new Error(
        c?.finishReason === 'SAFETY'
          ? 'O Gemini não quis responder a esse pedido (filtro de segurança do Google).'
          : 'O Gemini não devolveu resposta. Tente de novo.'
      )
    }
    return texto
  } catch (e) {
    if ((e as Error).name === 'AbortError' || controle.signal.aborted) {
      tempos.push(estourou ? 'tempo esgotado' : 'cancelado')
      if (estourou) throw new Error('O Gemini demorou demais para responder.', { cause: e })
      throw new Error(CANCELADO, { cause: e })
    }
    throw e
  } finally {
    clearTimeout(limite)
    if (emAndamento === controle) emAndamento = null
    // tempos só no terminal/log (sem texto da página nem chave): modelo e cada parte
    console.log('[ia] ' + cfg.modelo + ': ' + tempos.join(' · ') + ' · total ' + ms(t0) + ' ms')
  }
}

/** modo do Assistente para "Copiar informações para suporte" (nunca a chave) */
export const modoIA = (): ConfigIA['provedor'] => cfg.provedor

export function registrarIA(): void {
  carregar()

  tratar('ia:status', () => status())

  tratar('ia:modelos', async () => (chave.valor ? listarModelos(chave.valor) : []))

  tratar('ia:salvar', async (_e, novo: unknown) => {
    const n = (novo && typeof novo === 'object' ? novo : {}) as Record<string, unknown>
    const prox: ConfigIA = {
      provedor: n.provedor === 'gemini' || n.provedor === 'manual' ? n.provedor : cfg.provedor,
      modelo: typeof n.modelo === 'string' ? n.modelo : cfg.modelo
    }
    const chaveColada = typeof n.chave === 'string' ? n.chave.trim() : ''
    let proxChave = chave
    if (prox.provedor === 'gemini') {
      const valor = chaveColada || chave.valor
      if (!valor) throw new Error(chave.aviso || 'Cole a chave do Gemini.')
      const modelos = await listarModelos(valor) // também serve de teste da chave
      if (!modelos.length) throw new Error('Nenhum modelo Gemini disponível para essa chave.')
      if (!prox.modelo || !modelos.includes(prox.modelo)) prox.modelo = modelos[0]
      if (chaveColada && chaveColada !== chave.valor) proxChave = novaChave(chaveColada, NOME)
    }
    // config ilegível que a pessoa acabou de salvar de novo: o aviso já não vale (a chave de
    // outro PC, que tem o valor cifrado guardado, continua avisando)
    if (!proxChave.valor && !proxChave.cifrada) proxChave = SEM_CHAVE
    cfg = prox
    chave = proxChave
    await gravar()
    return status()
  })

  tratar('ia:gerar', (_e, sistema: string, pedido: string, json: boolean) =>
    gerar(String(sistema), String(pedido), !!json)
  )

  // botão Cancelar do Assistente: aborta de verdade a chamada ao Gemini em andamento
  tratar('ia:cancelar', () => {
    const havia = !!emAndamento
    emAndamento?.abort()
    return havia
  })
}
