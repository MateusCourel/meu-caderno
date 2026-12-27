import { promises as fs, existsSync } from 'fs'
import { join } from 'path'
import { aguardarFila } from './gravacao'
import { carimbo } from './configArquivo'
import { registrar } from './registro'

/* =========================================================
   ANEXOS SEM USO (1.3, rodada 2): limpeza MANUAL e segura da pasta "anexos" do cofre
   Onde um anexo pode ser citado (sempre como "cofre://anexo/<nome>", ROADMAP › 1.3 › rodada 2):
   - paginas/<id>.json: blocos (imagem, arquivo, vídeo, áudio...), inclusive das páginas na
     Lixeira (o arquivo continua lá até "excluir de vez") e os blocos que o editor não conseguiu
     mostrar (conteudoInvalido.ts: voltam para o arquivo a cada gravação)
   - indice.json: capa e ícone de cada página (inclusive na Lixeira)
   - cópias que o app deixa dentro do cofre: indice.corrompido-*.json, paginas.antes-da-
     restauracao-..., paginas.antigo-... e paginas.restaurando-... (restauração interrompida), .tmp
   - a tela: a página aberta ainda não gravada e as que esperam gravação (a tela manda a lista)
   Os backups NÃO contam: cada backup guarda a cópia dele dos anexos (pasta "anexos" do backup).
   Regras: nada é apagado direto. Os escolhidos vão para a quarentena (anexos-sem-uso/<data>,
   dentro do cofre), de onde voltam com um botão; só um segundo botão, com confirmação, apaga.
   Nunca entram: anexos citados em qualquer lugar acima, os de menos de 1 hora e os .tmp. Se uma
   página ou o índice não puder ser lido, a procura inteira é cancelada (não dá para saber o que
   ela usa). Um anexo na quarentena que volte a ser pedido (restaurar um backup ou uma página,
   Desfazer, imagem mostrada) volta sozinho para a pasta "anexos".
   ========================================================= */

export const PASTA_QUARENTENA = 'anexos-sem-uso'
/** anexos mais novos que isto nunca entram (colados agora, importação em andamento...) */
export const RECENTE_MS = 60 * 60 * 1000
/** nome de anexo do cofre (o mesmo que o protocolo cofre:// aceita) */
export const NOME_DE_ANEXO = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/
const CITACAO = /cofre:\/\/anexo\/([A-Za-z0-9._-]+)/g
/** arquivos de página maiores que isto não são lidos (nenhuma página chega perto) */
const MAIOR_ARQUIVO = 256 * 1024 * 1024
const EXT_IMAGEM = /\.(png|jpe?g|gif|webp|bmp|avif)$/i

export interface AnexoSemUso {
  nome: string
  tamanho: number
  /** última alteração (ms) */
  data: number
  /** dá para mostrar a miniatura (imagem comum) */
  imagem: boolean
}
export interface ResultadoProcura {
  anexos: AnexoSemUso[]
  /** soma dos tamanhos (bytes) */
  tamanho: number
  /** anexos usados por alguma página, capa, ícone... */
  emUso: number
  /** sem uso, mas de menos de 1 hora: ficam */
  recentes: number
  /** páginas lidas (para a mensagem) */
  paginas: number
}
export interface EstadoQuarentena {
  arquivos: number
  tamanho: number
  lotes: number
}

/** erro com mensagem para a tela (nada foi mudado) */
const erro = (m: string): Error => new Error(m)

/* uma operação por vez (procurar, mover, devolver, esvaziar): nada se cruza no meio */
let fila: Promise<unknown> = Promise.resolve()
function naFila<T>(f: () => Promise<T>): Promise<T> {
  const p = fila.then(f, f)
  fila = p.catch(() => undefined)
  return p
}

/** os nomes citados num texto ("cofre://anexo/<nome>") */
export function citados(texto: string, nomes: Set<string>): void {
  for (const m of texto.matchAll(CITACAO)) nomes.add(m[1])
}

/** a lista de nomes que a tela mandou (validada: só nomes de anexo) */
export function nomesValidos(v: unknown, max = 200000): string[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, max).filter((n): n is string => typeof n === 'string' && NOME_DE_ANEXO.test(n))
}

const MB = (b: number): string => (b / 1024 / 1024).toFixed(2).replace('.', ',') + ' MB'

/** registra no meu-caderno.log, em linhas de até 20 arquivos (só nome e tamanho) */
function registrarArquivos(acao: string, lista: { nome: string; tamanho: number }[]): void {
  const total = lista.reduce((t, x) => t + x.tamanho, 0)
  registrar('INFO', `Anexos sem uso: ${acao}: ${lista.length} arquivo(s), ${MB(total)}`)
  for (let i = 0; i < lista.length; i += 20)
    registrar(
      'INFO',
      `Anexos sem uso: ${acao}: ` +
        lista
          .slice(i, i + 20)
          .map((x) => `${x.nome} (${x.tamanho} bytes)`)
          .join(', ')
    )
}

/** título da página para a mensagem de erro (o índice pode estar ilegível: então o id) */
function tituloDe(indice: unknown, id: string): string {
  const p = (indice as { paginas?: Record<string, { titulo?: unknown }> } | null)?.paginas?.[id]
  return typeof p?.titulo === 'string' && p.titulo.trim() ? `"${p.titulo.slice(0, 80)}"` : id
}

/** lê um arquivo de texto do cofre (com limite de tamanho) */
async function lerTexto(arq: string): Promise<string> {
  const st = await fs.stat(arq)
  if (st.size > MAIOR_ARQUIVO) throw erro('arquivo grande demais para ser uma página')
  return fs.readFile(arq, 'utf8')
}

/** todos os anexos citados no cofre. Lança erro (com a mensagem para a tela) se o índice ou
 *  alguma página não puder ser lido: aí não dá para saber o que está em uso */
async function citadosNoCofre(cofre: string): Promise<{ nomes: Set<string>; paginas: number }> {
  const nomes = new Set<string>()
  // índice: tem que existir e ser um JSON válido
  const arqIndice = join(cofre, 'indice.json')
  await aguardarFila(arqIndice)
  let indice: unknown
  try {
    const texto = await lerTexto(arqIndice)
    indice = JSON.parse(texto.replace(/^\uFEFF/, ''))
    citados(texto, nomes)
  } catch (e) {
    throw erro(
      `Não consegui ler o índice do caderno (indice.json: ${(e as Error)?.message ?? e}). A procura foi cancelada e nada foi mudado.`
    )
  }
  // páginas: cada paginas/<id>.json tem que ser um JSON válido
  const dirPaginas = join(cofre, 'paginas')
  let paginas = 0
  for (const f of await fs.readdir(dirPaginas).catch(() => [] as string[])) {
    const arq = join(dirPaginas, f)
    if (f.endsWith('.json')) {
      const id = f.slice(0, -5)
      await aguardarFila(arq) // uma gravação já pedida termina antes: lê a versão mais nova
      try {
        const texto = await lerTexto(arq)
        JSON.parse(texto.replace(/^\uFEFF/, ''))
        citados(texto, nomes)
        paginas++
      } catch (e) {
        if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') continue // excluída agora há pouco
        throw erro(
          `A página ${tituloDe(indice, id)} não pôde ser lida (${(e as Error)?.message ?? e}). Sem ler todas as páginas não dá para saber quais anexos estão em uso: a procura foi cancelada e nada foi mudado.`
        )
      }
    } else {
      // .tmp de uma gravação em andamento ou interrompida: só procura citações
      await lerTexto(arq)
        .then((t) => citados(t, nomes))
        .catch(() => undefined)
    }
  }
  // cópias deixadas dentro do cofre (índice corrompido guardado, páginas de antes de uma
  // restauração...): também valem, lidas como texto (podem estar quebradas de propósito)
  const andar = async (dir: string, fundo: number): Promise<void> => {
    for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const c = join(dir, d.name)
      if (d.isSymbolicLink()) continue
      if (d.isDirectory()) {
        if (fundo === 0 && /^(anexos|anexos-sem-uso|paginas)$/i.test(d.name)) continue
        if (fundo < 4) await andar(c, fundo + 1)
      } else if (d.isFile() && !(fundo === 0 && d.name === 'indice.json')) {
        if (!/\.(json|tmp|bak|txt|md)$/i.test(d.name)) continue
        await lerTexto(c)
          .then((t) => citados(t, nomes))
          .catch(() => undefined)
      }
    }
  }
  await andar(cofre, 0)
  return { nomes, paginas }
}

/** os anexos da pasta "anexos" com tamanho e datas (sem os .tmp) */
async function arquivosDeAnexos(
  dir: string
): Promise<{ nome: string; tamanho: number; data: number; novo: number }[]> {
  const lista: { nome: string; tamanho: number; data: number; novo: number }[] = []
  for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!d.isFile() || d.name.endsWith('.tmp')) continue
    const st = await fs.stat(join(dir, d.name)).catch(() => null)
    if (!st) continue
    // "novo": a data mais recente entre alteração e criação (uma cópia trazida de um backup
    // guarda a data de alteração antiga, mas é criada agora)
    lista.push({
      nome: d.name,
      tamanho: st.size,
      data: st.mtimeMs,
      novo: Math.max(st.mtimeMs, st.birthtimeMs || 0)
    })
  }
  return lista
}

async function procurarAgora(
  cofre: string,
  emUsoAgora: string[],
  agora: number
): Promise<ResultadoProcura & { citados: Set<string> }> {
  const { nomes, paginas } = await citadosNoCofre(cofre)
  for (const n of emUsoAgora) nomes.add(n)
  const anexos: AnexoSemUso[] = []
  let emUso = 0
  let recentes = 0
  for (const a of await arquivosDeAnexos(join(cofre, 'anexos'))) {
    if (nomes.has(a.nome)) emUso++
    else if (agora - a.novo < RECENTE_MS) recentes++
    else
      anexos.push({
        nome: a.nome,
        tamanho: a.tamanho,
        data: a.data,
        imagem: EXT_IMAGEM.test(a.nome)
      })
  }
  anexos.sort((a, b) => b.tamanho - a.tamanho || a.nome.localeCompare(b.nome))
  const tamanho = anexos.reduce((t, a) => t + a.tamanho, 0)
  return { anexos, tamanho, emUso, recentes, paginas, citados: nomes }
}

/** procura os anexos sem uso (não muda nada) */
export function procurarSemUso(
  cofre: string,
  emUsoAgora: string[],
  agora = Date.now()
): Promise<ResultadoProcura> {
  return naFila(async () => {
    const r = await procurarAgora(cofre, emUsoAgora, agora)
    registrar(
      'INFO',
      `Anexos sem uso: procura em ${r.paginas} página(s): ${r.anexos.length} sem uso (${MB(r.tamanho)}), ${r.emUso} em uso, ${r.recentes} recente(s)`
    )
    return {
      anexos: r.anexos,
      tamanho: r.tamanho,
      emUso: r.emUso,
      recentes: r.recentes,
      paginas: r.paginas
    }
  })
}

/** move para a quarentena os escolhidos que CONTINUAM sem uso agora (a procura é refeita na
 *  hora: um anexo que voltou a ser usado desde a lista fica onde está) */
export function moverParaQuarentena(
  cofre: string,
  escolhidos: string[],
  emUsoAgora: string[],
  agora = Date.now()
): Promise<{ movidos: number; tamanho: number; ficaram: number; falhas: number; pasta: string }> {
  return naFila(async () => {
    const r = await procurarAgora(cofre, emUsoAgora, agora)
    const semUso = new Map(r.anexos.map((a) => [a.nome, a]))
    const lote = join(PASTA_QUARENTENA, carimbo())
    const destino = join(cofre, lote)
    const movidos: AnexoSemUso[] = []
    let ficaram = 0
    let falhas = 0
    for (const nome of new Set(escolhidos)) {
      const a = semUso.get(nome)
      if (!a) {
        ficaram++
        continue
      }
      try {
        await fs.mkdir(destino, { recursive: true })
        if (existsSync(join(destino, nome))) throw erro('já existe na quarentena')
        await fs.rename(join(cofre, 'anexos', nome), join(destino, nome))
        movidos.push(a)
      } catch (e) {
        falhas++
        registrar(
          'AVISO',
          `Anexos sem uso: não consegui mover ${nome} (${(e as NodeJS.ErrnoException)?.code ?? (e as Error)?.message})`
        )
      }
    }
    if (movidos.length) registrarArquivos('movidos para a quarentena', movidos)
    return {
      movidos: movidos.length,
      tamanho: movidos.reduce((t, a) => t + a.tamanho, 0),
      ficaram,
      falhas,
      pasta: lote
    }
  })
}

/** os arquivos da quarentena, do lote mais novo para o mais antigo */
async function arquivosDaQuarentena(
  cofre: string
): Promise<{ lote: string; nome: string; tamanho: number }[]> {
  const raiz = join(cofre, PASTA_QUARENTENA)
  const lotes = (await fs.readdir(raiz, { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && !d.isSymbolicLink())
    .map((d) => d.name)
    .sort()
    .reverse()
  const lista: { lote: string; nome: string; tamanho: number }[] = []
  for (const lote of lotes)
    for (const d of await fs.readdir(join(raiz, lote), { withFileTypes: true }).catch(() => [])) {
      if (!d.isFile() || !NOME_DE_ANEXO.test(d.name)) continue
      const st = await fs.stat(join(raiz, lote, d.name)).catch(() => null)
      if (st) lista.push({ lote, nome: d.name, tamanho: st.size })
    }
  return lista
}

/** tira as pastas de lote vazias (e a da quarentena, se ficou vazia) */
async function limparPastasVazias(cofre: string): Promise<void> {
  const raiz = join(cofre, PASTA_QUARENTENA)
  for (const d of await fs.readdir(raiz, { withFileTypes: true }).catch(() => []))
    if (d.isDirectory()) await fs.rmdir(join(raiz, d.name)).catch(() => undefined) // só se vazia
  await fs.rmdir(raiz).catch(() => undefined)
}

export function estadoQuarentena(cofre: string): Promise<EstadoQuarentena> {
  return naFila(async () => {
    const lista = await arquivosDaQuarentena(cofre)
    return {
      arquivos: lista.length,
      tamanho: lista.reduce((t, x) => t + x.tamanho, 0),
      lotes: new Set(lista.map((x) => x.lote)).size
    }
  })
}

/** devolve um arquivo da quarentena para "anexos". Se "anexos" já tem um com o mesmo nome (o
 *  nome é o hash do conteúdo: é o mesmo arquivo) e do mesmo tamanho, a cópia da quarentena sai */
async function devolverUm(
  cofre: string,
  x: { lote: string; nome: string; tamanho: number }
): Promise<boolean> {
  const origem = join(cofre, PASTA_QUARENTENA, x.lote, x.nome)
  const destino = join(cofre, 'anexos', x.nome)
  const atual = await fs.stat(destino).catch(() => null)
  if (atual) {
    if (atual.size === x.tamanho) await fs.unlink(origem).catch(() => undefined)
    return false
  }
  await fs.mkdir(join(cofre, 'anexos'), { recursive: true })
  await fs.rename(origem, destino)
  return true
}

/** devolve TODOS os arquivos da quarentena para a pasta "anexos" */
export function restaurarQuarentena(
  cofre: string
): Promise<{ devolvidos: number; tamanho: number; falhas: number }> {
  return naFila(async () => {
    const devolvidos: { nome: string; tamanho: number }[] = []
    let falhas = 0
    for (const x of await arquivosDaQuarentena(cofre)) {
      try {
        if (await devolverUm(cofre, x)) devolvidos.push(x)
      } catch (e) {
        falhas++
        registrar(
          'AVISO',
          `Anexos sem uso: não consegui devolver ${x.nome} (${(e as NodeJS.ErrnoException)?.code ?? (e as Error)?.message})`
        )
      }
    }
    await limparPastasVazias(cofre)
    if (devolvidos.length) registrarArquivos('devolvidos da quarentena', devolvidos)
    return {
      devolvidos: devolvidos.length,
      tamanho: devolvidos.reduce((t, x) => t + x.tamanho, 0),
      falhas
    }
  })
}

/** apaga de vez o que está na quarentena. Antes confere tudo de novo: um arquivo que voltou a
 *  ser citado (uma página restaurada, por exemplo) volta para "anexos" em vez de ser apagado.
 *  Se alguma página não puder ser lida, nada é apagado */
export function esvaziarQuarentena(
  cofre: string,
  emUsoAgora: string[]
): Promise<{ apagados: number; tamanho: number; devolvidos: number; falhas: number }> {
  return naFila(async () => {
    const { nomes } = await citadosNoCofre(cofre)
    for (const n of emUsoAgora) nomes.add(n)
    const apagados: { nome: string; tamanho: number }[] = []
    const devolvidos: { nome: string; tamanho: number }[] = []
    let falhas = 0
    for (const x of await arquivosDaQuarentena(cofre)) {
      try {
        if (nomes.has(x.nome)) {
          if (await devolverUm(cofre, x)) devolvidos.push(x)
        } else {
          await fs.unlink(join(cofre, PASTA_QUARENTENA, x.lote, x.nome))
          apagados.push(x)
        }
      } catch (e) {
        falhas++
        registrar(
          'AVISO',
          `Anexos sem uso: não consegui apagar ${x.nome} (${(e as NodeJS.ErrnoException)?.code ?? (e as Error)?.message})`
        )
      }
    }
    await limparPastasVazias(cofre)
    if (devolvidos.length) registrarArquivos('devolvidos (voltaram a ser usados)', devolvidos)
    if (apagados.length) registrarArquivos('apagados de vez', apagados)
    return {
      apagados: apagados.length,
      tamanho: apagados.reduce((t, x) => t + x.tamanho, 0),
      devolvidos: devolvidos.length,
      falhas
    }
  })
}

/** traz de volta da quarentena os anexos pedidos que não estão em "anexos" (restaurar um
 *  backup ou uma página, imagem mostrada, Desfazer). Devolve os nomes que voltaram */
export function devolverDaQuarentena(cofre: string, nomes: Iterable<string>): Promise<Set<string>> {
  const pedidos = [...new Set(nomes)].filter(
    (n) => NOME_DE_ANEXO.test(n) && !existsSync(join(cofre, 'anexos', n))
  )
  if (!pedidos.length || !existsSync(join(cofre, PASTA_QUARENTENA)))
    return Promise.resolve(new Set())
  return naFila(async () => {
    const querer = new Set(pedidos)
    const voltaram = new Set<string>()
    const lista: { nome: string; tamanho: number }[] = []
    for (const x of await arquivosDaQuarentena(cofre)) {
      if (!querer.has(x.nome) || voltaram.has(x.nome)) continue
      try {
        if (await devolverUm(cofre, x)) {
          voltaram.add(x.nome)
          lista.push(x)
        }
      } catch (e) {
        registrar(
          'AVISO',
          `Anexos sem uso: não consegui devolver ${x.nome} (${(e as NodeJS.ErrnoException)?.code ?? (e as Error)?.message})`
        )
      }
    }
    if (lista.length) {
      await limparPastasVazias(cofre)
      registrarArquivos('devolvidos da quarentena (usados de novo)', lista)
    }
    return voltaram
  })
}

/** depois de restaurar um backup: os anexos citados pelo caderno que não estão em "anexos"
 *  voltam da quarentena; devolve quantos continuam faltando */
export async function conferirAnexosDoCaderno(
  cofre: string
): Promise<{ devolvidos: number; faltando: number }> {
  let nomes: Set<string>
  try {
    nomes = (await citadosNoCofre(cofre)).nomes
  } catch {
    return { devolvidos: 0, faltando: 0 } // página ilegível: o resto do app avisa
  }
  const faltam = [...nomes].filter((n) => !existsSync(join(cofre, 'anexos', n)))
  const voltaram = await devolverDaQuarentena(cofre, faltam)
  const faltando = faltam.filter((n) => !voltaram.has(n)).length
  if (faltando)
    registrar('AVISO', `Anexos: ${faltando} anexo(s) citado(s) pelo caderno não existem`)
  return { devolvidos: voltaram.size, faltando }
}
