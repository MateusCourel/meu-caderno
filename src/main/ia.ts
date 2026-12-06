import { app, net } from 'electron'
import { tratar } from './seguranca'
import { join } from 'path'
import { readFileSync } from 'fs'
import { gravarAtomico } from './gravacao'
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
const API = 'https://generativelanguage.googleapis.com/v1beta'
const NOME = 'Gemini'
const arq = (): string =>
  join(process.env.PORTABLE_EXECUTABLE_DIR || app.getPath('userData'), 'meu-caderno-ia.json')

/* lê o arquivo; uma chave antiga em texto puro é criptografada e o arquivo é regravado sem ela
   (se a migração falhar, a chave antiga continua valendo como estava) */
function carregar(): void {
  let lido: Record<string, unknown> = {}
  try {
    const j = JSON.parse(readFileSync(arq(), 'utf8'))
    if (j && typeof j === 'object') lido = j
  } catch {
    /* primeira vez (ou arquivo ilegível): começa sem chave */
  }
  cfg = {
    provedor: lido.provedor === 'gemini' ? 'gemini' : 'manual',
    modelo: typeof lido.modelo === 'string' ? lido.modelo : ''
  }
  chave = lerChave(lido.chaveCifrada, lido.chave, NOME)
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

function erroGemini(status: number, texto: string): Error {
  if (status === 400 && /API_KEY|api key/i.test(texto))
    return new Error('A chave do Gemini não foi aceita.')
  if (status === 403) return new Error('Essa chave não tem permissão para usar o Gemini.')
  if (status === 404)
    return new Error('Modelo não encontrado. Escolha outro modelo nas Configurações.')
  if (status === 429)
    return new Error('Limite grátis do Gemini atingido. Espere um pouco e tente de novo.')
  if (status >= 500)
    return new Error('O Gemini está ocupado agora. Tente de novo em alguns segundos.')
  return new Error('Erro do Gemini (' + status + '): ' + texto.slice(0, 150))
}

/* resposta de erro do Gemini sem a chave (por garantia: o texto vira mensagem na página) */
async function erroDaResposta(r: Response, chaveUsada: string): Promise<Error> {
  const texto = await r.text().catch(() => '')
  return erroGemini(r.status, semChave(texto, chaveUsada))
}

/* lista os modelos de texto disponíveis para a chave e coloca os "Flash" mais novos primeiro */
async function listarModelos(chaveUsada: string): Promise<string[]> {
  const r = await net.fetch(API + '/models?pageSize=200', {
    headers: { 'x-goog-api-key': chaveUsada }
  })
  if (!r.ok) throw await erroDaResposta(r, chaveUsada)
  const j = (await r.json()) as {
    models?: { name: string; supportedGenerationMethods?: string[] }[]
  }
  const nomes = (j.models || [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => n.startsWith('gemini') && !/(live|tts|image|audio|robotics|embed)/i.test(n))
  const versao = (n: string): number => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] || '0')
  const nota = (n: string): number =>
    (/flash/.test(n) ? 2 : 0) + (/(lite|preview|exp)/.test(n) ? -1 : 0) + versao(n) / 100
  return nomes.sort((a, b) => nota(b) - nota(a))
}

async function gerar(sistema: string, pedido: string, json: boolean): Promise<string> {
  if (!chave.valor || !cfg.modelo)
    throw new Error(chave.aviso || 'Configure o Gemini em Configurações → Assistente de IA.')
  const chaveUsada = chave.valor
  const controle = new AbortController()
  const limite = setTimeout(() => controle.abort(), 120_000)
  try {
    const r = await net.fetch(`${API}/models/${encodeURIComponent(cfg.modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chaveUsada },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: 'user', parts: [{ text: pedido }] }],
        generationConfig: {
          temperature: 0.3,
          ...(json ? { responseMimeType: 'application/json' } : {})
        }
      }),
      signal: controle.signal
    })
    if (!r.ok) throw await erroDaResposta(r, chaveUsada)
    const j = (await r.json()) as {
      candidates?: {
        finishReason?: string
        content?: { parts?: { text?: string; thought?: boolean }[] }
      }[]
    }
    const c = j.candidates?.[0]
    const texto = (c?.content?.parts || [])
      .filter((p) => !p.thought)
      .map((p) => p.text || '')
      .join('')
      .trim()
    if (!texto)
      throw new Error('O Gemini não devolveu resposta (' + (c?.finishReason || 'vazio') + ').')
    return texto
  } catch (e) {
    if ((e as Error).name === 'AbortError')
      throw new Error('O Gemini demorou demais para responder.', { cause: e })
    throw e
  } finally {
    clearTimeout(limite)
  }
}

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
    cfg = prox
    chave = proxChave
    await gravar()
    return status()
  })

  tratar('ia:gerar', (_e, sistema: string, pedido: string, json: boolean) =>
    gerar(String(sistema), String(pedido), !!json)
  )
}
