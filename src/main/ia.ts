import { app, net } from 'electron'
import { tratar } from './seguranca'
import { join } from 'path'
import { readFileSync, writeFileSync } from 'fs'

/* =========================================================
   ASSISTENTE DE IA
   - "gemini": chama a API do Google (chave grátis do AI Studio)
   - "manual": o app só monta o pedido; você cola no Claude e cola a resposta de volta
   A chave fica nos dados do Windows, fora do cofre e fora do projeto.
   ========================================================= */
interface ConfigIA {
  provedor: 'manual' | 'gemini'
  chave: string
  modelo: string
}

let cfg: ConfigIA = { provedor: 'manual', chave: '', modelo: '' }
const API = 'https://generativelanguage.googleapis.com/v1beta'
const arq = (): string =>
  join(process.env.PORTABLE_EXECUTABLE_DIR || app.getPath('userData'), 'meu-caderno-ia.json')

function carregar(): void {
  try {
    cfg = { ...cfg, ...JSON.parse(readFileSync(arq(), 'utf8')) }
  } catch {
    /* primeira vez */
  }
}
function gravar(): void {
  try {
    writeFileSync(arq(), JSON.stringify(cfg, null, 2))
  } catch (e) {
    console.error('Não consegui salvar a configuração da IA', e)
  }
}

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

/* lista os modelos de texto disponíveis para a chave e coloca os "Flash" mais novos primeiro */
async function listarModelos(chave: string): Promise<string[]> {
  const r = await net.fetch(API + '/models?pageSize=200', { headers: { 'x-goog-api-key': chave } })
  if (!r.ok) throw erroGemini(r.status, await r.text())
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
  if (!cfg.chave || !cfg.modelo)
    throw new Error('Configure o Gemini em Configurações → Assistente de IA.')
  const controle = new AbortController()
  const limite = setTimeout(() => controle.abort(), 120_000)
  try {
    const r = await net.fetch(`${API}/models/${encodeURIComponent(cfg.modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.chave },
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
    if (!r.ok) throw erroGemini(r.status, await r.text())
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

  tratar('ia:status', () => ({
    provedor: cfg.provedor,
    modelo: cfg.modelo,
    temChave: !!cfg.chave
  }))

  tratar('ia:modelos', async () => (cfg.chave ? listarModelos(cfg.chave) : []))

  tratar('ia:salvar', async (_e, novo: Partial<ConfigIA>) => {
    const prox: ConfigIA = { ...cfg, ...novo }
    if (prox.provedor === 'gemini') {
      if (!prox.chave) throw new Error('Cole a chave do Gemini.')
      const modelos = await listarModelos(prox.chave) // também serve de teste da chave
      if (!modelos.length) throw new Error('Nenhum modelo Gemini disponível para essa chave.')
      if (!prox.modelo || !modelos.includes(prox.modelo)) prox.modelo = modelos[0]
    }
    cfg = prox
    gravar()
    return { provedor: cfg.provedor, modelo: cfg.modelo, temChave: !!cfg.chave }
  })

  tratar('ia:gerar', (_e, sistema: string, pedido: string, json: boolean) =>
    gerar(String(sistema), String(pedido), !!json)
  )
}
