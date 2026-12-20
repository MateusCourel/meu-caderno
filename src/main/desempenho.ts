import { app, clipboard } from 'electron'
import type { BrowserWindow } from 'electron'
import { arch } from 'os'
import { origemDoApp, versaoWindows } from './registro'
import { tratar } from './seguranca'

/* =========================================================
   MEDIR DESEMPENHO (1.2, rodada 2) — a parte do processo principal
   - "desempenho:comecar": zera a contagem de CPU (app.getAppMetrics mede desde a última chamada)
   - "desempenho:texto": recebe da tela SÓ NÚMEROS (renderer/src/medirDesempenho.ts), confere
     cada um e monta o resumo com versão, origem, Windows, zoom, aceleração de GPU, CPU e memória.
     Sem conteúdo nem títulos de páginas, sem caminhos (nem o nome da pessoa)
   - "desempenho:copiar": copia o ÚLTIMO resumo montado aqui (o que a pessoa está vendo), só
     quando ela clica em Copiar; nunca um texto mandado pela página
   Nada é gravado (nem no cofre, nem na configuração) e nada vai para a internet.
   ========================================================= */

/** SÓ PARA OS TESTES (fora do app empacotado): igual ao suporte.ts, MEU_CADERNO_TESTE_COPIA=1
 *  guarda o texto em globalThis.__copiaDesempenho em vez da área de transferência */
const COPIA_TESTE = !app.isPackaged && process.env.MEU_CADERNO_TESTE_COPIA === '1'

let ultimoTexto = ''
let inicioCpu = 0

interface Numeros {
  segundos: number
  tecla: number[]
  seta: number[]
  troca: number[]
  blocos: number
  rolagem: { quadros: number; perdidos: number; pior: number }
  quadroNormal: number
}

const numero = (v: unknown, max = 1e7): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null

/** só listas de números (no máximo 5000), o resto é descartado */
const lista = (v: unknown): number[] =>
  Array.isArray(v)
    ? v
        .slice(0, 5000)
        .map((x) => numero(x, 600_000))
        .filter((x): x is number => x !== null)
    : []

function conferir(v: unknown): Numeros | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const r = (o.rolagem ?? {}) as Record<string, unknown>
  const segundos = numero(o.segundos, 3600)
  if (segundos === null) return null
  return {
    segundos,
    tecla: lista(o.tecla),
    seta: lista(o.seta),
    troca: lista(o.troca),
    blocos: Math.round(numero(o.blocos, 1e6) ?? 0),
    rolagem: {
      quadros: Math.round(numero(r.quadros) ?? 0),
      perdidos: Math.round(numero(r.perdidos) ?? 0),
      pior: numero(r.pior, 600_000) ?? 0
    },
    quadroNormal: numero(o.quadroNormal, 1000) ?? 0
  }
}

const ms = (v: number): string => `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`.replace('.', ',')

function resumo(v: number[]): string {
  if (!v.length) return 'nenhuma amostra'
  const s = [...v].sort((a, b) => a - b)
  const media = s.reduce((a, b) => a + b, 0) / s.length
  const p95 = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]
  return `média ${ms(media)} · 95% até ${ms(p95)} · pior ${ms(s[s.length - 1])} (${s.length} ${s.length === 1 ? 'vez' : 'vezes'})`
}

/** CPU (% de um núcleo, desde a última chamada) e memória (MB) de todos os processos do app */
function metricas(): { cpu: number; memoria: number; porTipo: string } {
  const m = app.getAppMetrics()
  const cpu = m.reduce((a, x) => a + (x.cpu?.percentCPUUsage ?? 0), 0)
  const memoria = m.reduce((a, x) => a + (x.memory?.workingSetSize ?? 0), 0) / 1024
  const tipos = new Map<string, { cpu: number; mem: number }>()
  for (const x of m) {
    const t = tipos.get(x.type) ?? { cpu: 0, mem: 0 }
    t.cpu += x.cpu?.percentCPUUsage ?? 0
    t.mem += (x.memory?.workingSetSize ?? 0) / 1024
    tipos.set(x.type, t)
  }
  const porTipo = [...tipos]
    .map(([t, v]) => `${t} ${v.cpu.toFixed(1).replace('.', ',')}% / ${Math.round(v.mem)} MB`)
    .join(' · ')
  return { cpu, memoria, porTipo }
}

function gpu(): string {
  try {
    const s = app.getGPUFeatureStatus()
    const comp = String(s.gpu_compositing ?? '')
    const r = String(s.rasterization ?? '')
    const ligada = comp.startsWith('enabled')
    return `${ligada ? 'ligada' : 'desligada'} (composição: ${comp || '?'}; rasterização: ${r || '?'})`
  } catch {
    return 'não deu para saber'
  }
}

function montar(n: Numeros, janela: BrowserWindow | null): string {
  const m = metricas()
  const zoom =
    janela && !janela.isDestroyed() ? Math.round(janela.webContents.getZoomFactor() * 100) : null
  const hz = n.quadroNormal > 0 ? Math.round(1000 / n.quadroNormal) : null
  return [
    'Meu Caderno — medição de desempenho',
    `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
    '',
    `Versão: ${app.getVersion()}`,
    `Origem: ${origemDoApp()}${app.isPackaged ? '' : ' (sem empacotar)'}`,
    `Windows: ${versaoWindows()} · arquitetura ${arch()} (app ${process.arch})`,
    `Electron: ${process.versions.electron} · Chromium: ${process.versions.chrome}`,
    `Aceleração de GPU: ${gpu()}`,
    `Zoom: ${zoom === null ? '?' : zoom + '%'}`,
    `Página aberta: ${n.blocos} ${n.blocos === 1 ? 'bloco' : 'blocos'}`,
    `Tempo medido: ${Math.round(n.segundos)} s · tela a ${hz ?? '?'} quadros por segundo`,
    '',
    `Tecla → tela: ${resumo(n.tecla)}`,
    `Seta → cursor: ${resumo(n.seta)}`,
    `Troca de página: ${resumo(n.troca)}`,
    `Rolagem: ${
      n.rolagem.quadros
        ? `${n.rolagem.perdidos} ${n.rolagem.perdidos === 1 ? 'quadro perdido' : 'quadros perdidos'} em ${n.rolagem.quadros} · pior quadro ${ms(n.rolagem.pior)}`
        : 'não houve rolagem'
    }`,
    `CPU (média no período, % de um núcleo): ${m.cpu.toFixed(1).replace('.', ',')}%`,
    `Memória: ${Math.round(m.memoria)} MB`,
    `Por processo: ${m.porTipo}`
  ].join('\n')
}

export function registrarDesempenho(janela: () => BrowserWindow | null): void {
  tratar('desempenho:comecar', () => {
    metricas() // zera a contagem de CPU: a próxima chamada mede só o período da medição
    inicioCpu = Date.now()
    ultimoTexto = ''
    return true
  })

  tratar('desempenho:texto', (_e, dados: unknown) => {
    const n = conferir(dados)
    if (!n || !inicioCpu) throw new Error('medição inválida')
    ultimoTexto = montar(n, janela())
    inicioCpu = 0
    return ultimoTexto
  })

  // copia o resumo que a pessoa acabou de ver (nunca um texto mandado pela página)
  tratar('desempenho:copiar', () => {
    if (!ultimoTexto) return false
    if (COPIA_TESTE) (globalThis as { __copiaDesempenho?: string }).__copiaDesempenho = ultimoTexto
    else clipboard.writeText(ultimoTexto)
    return true
  })
}
