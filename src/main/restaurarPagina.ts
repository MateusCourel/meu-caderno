import { promises as fs, existsSync } from 'fs'
import { basename, dirname, isAbsolute, join, relative } from 'path'
import { randomUUID } from 'crypto'
import { tratar } from './seguranca'
import { aguardarFila, gravarAtomico } from './gravacao'
import { EXT_PERIGOSAS, extensaoDe, trazerAnexo } from './anexos'
import { limparNome, RESERVADOS_WINDOWS } from './nomeArquivo'
import {
  dataDoBackup,
  ehObjeto,
  idValido,
  lerPacoteDoBackup,
  listarBackups,
  NOME_BACKUP,
  semBOM
} from './backupLer'
import type { PacoteBackup } from './backupLer'

/* =========================================================
   RESTAURAR UMA PÁGINA DE UM BACKUP (1.1, rodada 4)
   Lê os backups do mesmo jeito da restauração completa (backupLer.ts) e traz UMA página (com
   ou sem as subpáginas) como CÓPIA NOVA, com ids novos. Nunca grava por cima de nada.
   - o backup é só lido: nada aqui grava, renomeia ou apaga na pasta de backup
   - a tela nunca manda caminhos: pede pelo nome do arquivo de backup (conferido com a regra
     dos nomes e com o que existe em <pasta de backup>\versoes, pelo caminho real, sem atalhos
     para fora) e pelo id da página
   - o JSON lido é conferido (formato, tamanhos, ids) antes de ser usado; problema = mensagem
     em português
   - o índice continua sendo gravado só pela tela (App.tsx): aqui são gravados os arquivos das
     páginas novas (gravarAtomico) e os anexos (trazerAnexo: nome = hash, sem duplicar, cópia
     atômica); a tela acrescenta as páginas novas ao índice
   - backups grandes: a tela recebe só a árvore (títulos) e a página escolhida; o último backup
     aberto fica na memória enquanto o painel está aberto (e no máximo 5 minutos)
   ========================================================= */

interface Dependencias {
  pastaBackup: () => string
  dirPaginas: () => string
  dirAnexos: () => string
  arqIndice: () => string
  marcarAlterado: () => void
  /** traz de volta da quarentena de anexos sem uso (anexosSemUso.ts); true = voltou */
  daQuarentena: (nome: string) => Promise<boolean>
}

/* ---------- limites ---------- */
const MAX_PAGINAS = 100_000
const MAX_PROFUNDIDADE = 100 // o mesmo do caminhoAte da tela
const MAX_TITULO = 300
const MAX_ICONE = 32
const MAX_BLOCOS = 200_000 // blocos de uma restauração (página + subpáginas)
const MAX_FUNDO_BLOCO = 60 // blocos dentro de blocos dentro de blocos...
const MAX_PREVIA = 400 // blocos do nível de cima mostrados na prévia
const MAX_BYTES_PREVIA = 2 * 1024 * 1024

/* ---------- tipos que a tela recebe (os mesmos de preload/index.d.ts) ---------- */
interface ItemBackup {
  id: string
  data: number | null
  paginas: number | null
  naLixeira: number | null
  motivo: string | null
}
interface NoBackup {
  id: string
  titulo: string
  icone: string
  filhos: string[]
  /** a própria página estava na Lixeira do backup */
  lixeira: boolean
  /** ela ou uma página acima dela estava na Lixeira do backup */
  naLixeira: boolean
  /** o backup tem o conteúdo dela */
  temConteudo: boolean
}
interface ArvoreBackup {
  id: string
  data: number | null
  raiz: string[]
  paginas: Record<string, NoBackup>
}

const erro = (texto: string): Error => new Error(texto)
const ERRO_SUMIU =
  'Este backup não está mais na pasta de backup (foi apagado, movido ou a pasta mudou). Feche e abra de novo a lista.'

/** `filho` fica dentro de `pai` (ou é ele)? Compara caminhos reais; no Windows sem ligar para
 *  maiúsculas (o relative já faz isso) */
function dentroDe(pai: string, filho: string): boolean {
  const r = relative(pai, filho)
  return r === '' || (!!r && !r.startsWith('..') && !isAbsolute(r))
}

const textoCurto = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? Array.from(v.replace(/\p{Cc}/gu, ' '))
        .slice(0, max)
        .join('')
    : ''

/** dd/mm/aaaa da data do backup (sem depender do idioma do Windows) */
function dataCurta(ms: number | null): string {
  const d = new Date(ms ?? Date.now())
  const dois = (n: number): string => String(n).padStart(2, '0')
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`
}

export function registrarRestaurarPagina(dep: Dependencias): void {
  /* ---------- onde ficam os backups (caminhos reais, sem atalhos para fora) ---------- */
  const pastasReais = async (): Promise<{ pasta: string; versoes: string }> => {
    const pasta = await fs.realpath(dep.pastaBackup())
    const versoes = await fs.realpath(join(pasta, 'versoes'))
    if (!dentroDe(pasta, versoes)) throw erro(ERRO_SUMIU)
    return { pasta, versoes }
  }

  /** nome do backup (o "identificador" que a tela manda) -> caminho real do arquivo. Recusa
   *  qualquer coisa que não seja um nome de backup da pasta "versoes" (sem barras, sem "..",
   *  sem atalho apontando para fora) */
  async function arquivoDoBackup(id: unknown): Promise<string> {
    if (typeof id !== 'string' || id.length > 64 || !NOME_BACKUP.test(id)) {
      console.warn('Restaurar página: identificador de backup recusado')
      throw erro('Backup não encontrado. Escolha um dos backups da lista.')
    }
    let versoes: string
    try {
      versoes = (await pastasReais()).versoes
    } catch {
      throw erro(ERRO_SUMIU)
    }
    const arq = join(versoes, id)
    const st = await fs.lstat(arq).catch(() => null)
    if (!st || !st.isFile() || st.isSymbolicLink()) throw erro(ERRO_SUMIU)
    const real = await fs.realpath(arq)
    if (
      relative(versoes, dirname(real)) !== '' ||
      basename(real).toLowerCase() !== id.toLowerCase()
    )
      throw erro(ERRO_SUMIU)
    return real
  }

  /* ---------- memória: o último backup aberto ---------- */
  interface Aberto {
    id: string
    arquivo: string
    marca: string
    pacote: PacoteBackup
    arvore: ArvoreBackup
  }
  let aberto: Aberto | null = null
  let timerAberto: NodeJS.Timeout | undefined
  const esquecer = (): void => {
    clearTimeout(timerAberto)
    aberto = null
  }
  // resumo de cada backup da lista (número de páginas ou o motivo), pelo nome + tamanho + data
  const resumos = new Map<string, Omit<ItemBackup, 'id' | 'data'>>()

  const marcaDe = async (arq: string): Promise<string> => {
    const st = await fs.stat(arq)
    return st.size + ':' + Math.round(st.mtimeMs)
  }

  async function abrirBackup(id: unknown): Promise<Aberto> {
    const arquivo = await arquivoDoBackup(id)
    const marca = await marcaDe(arquivo)
    if (aberto && aberto.id === id && aberto.marca === marca) {
      renovar()
      return aberto
    }
    esquecer()
    const pacote = await lerPacoteDoBackup(arquivo)
    const arvore = montarArvore(id as string, arquivo, pacote)
    aberto = { id: id as string, arquivo, marca, pacote, arvore }
    renovar()
    return aberto
  }
  function renovar(): void {
    clearTimeout(timerAberto)
    timerAberto = setTimeout(esquecer, 5 * 60_000)
  }

  /* ---------- árvore do backup (só títulos, ícones e a ordem) ---------- */
  function montarArvore(id: string, arquivo: string, pacote: PacoteBackup): ArvoreBackup {
    const invalido = (motivo: string): Error =>
      erro('Backup inválido: ' + motivo + ' Nada foi alterado no seu caderno.')
    const metas = pacote.indice.paginas as Record<string, Record<string, unknown>>
    const ids = Object.keys(metas)
    if (ids.length > MAX_PAGINAS) throw invalido('ele tem páginas demais.')
    const paginas: Record<string, NoBackup> = {}
    for (const pid of ids) {
      const m = metas[pid]
      const c = pacote.paginas[pid]
      paginas[pid] = {
        id: pid,
        titulo: textoCurto(m.titulo, MAX_TITULO),
        icone: textoCurto(m.icone, MAX_ICONE) || '📄',
        filhos: [],
        lixeira: !!m.lixeira,
        naLixeira: false,
        temConteudo: ehObjeto(c) && Array.isArray(c.blocos)
      }
    }
    // a árvore sai das listas "raiz" e "filhos", na ordem. Cada página entra uma vez só (id
    // repetido, ciclo ou página que não existe no índice são pulados); fundo demais também
    const colocadas = new Set<string>()
    const descer = (pid: string, nivel: number, lixeiraAcima: boolean): boolean => {
      const no = paginas[pid]
      if (!no || colocadas.has(pid) || nivel > MAX_PROFUNDIDADE) return false
      colocadas.add(pid)
      no.naLixeira = lixeiraAcima || no.lixeira
      const filhos = metas[pid].filhos as string[]
      for (const f of filhos) if (descer(f, nivel + 1, no.naLixeira)) no.filhos.push(f)
      return true
    }
    const raiz: string[] = []
    for (const pid of pacote.indice.raiz as string[]) if (descer(pid, 0, false)) raiz.push(pid)
    // páginas que nenhuma lista alcança (pai sumido ou que não as lista): no nível principal,
    // para não sumirem da escolha
    for (const pid of ids) if (!colocadas.has(pid) && descer(pid, 0, false)) raiz.push(pid)
    return { id, data: dataDoBackup(arquivo) ?? null, raiz, paginas }
  }

  /* ---------- conteúdo de uma página do backup, conferido ---------- */
  function blocosDaPagina(a: Aberto, pid: string): unknown[] {
    const c = a.pacote.paginas[pid]
    if (!ehObjeto(c) || !Array.isArray(c.blocos))
      throw erro('O conteúdo desta página não está neste backup (o backup está incompleto).')
    return c.blocos
  }

  /** subpáginas que vão junto (na ordem da árvore), menos as que estavam na Lixeira do backup
   *  por conta própria (foram apagadas antes do backup) */
  function descendentes(arv: ArvoreBackup, pid: string): string[] {
    const r: string[] = []
    const ir = (id: string): void => {
      for (const f of arv.paginas[id]?.filhos ?? []) {
        if (arv.paginas[f].lixeira) continue
        r.push(f)
        ir(f)
      }
    }
    ir(pid)
    return r
  }

  /** endereços "cofre://anexo/<nome>" que aparecem em qualquer texto dos blocos */
  const ANEXO = /^cofre:\/\/anexo\/(.+)$/
  function anexosDe(v: unknown, nomes: Set<string>, fundo = 0): void {
    if (fundo > 200) return
    if (typeof v === 'string') {
      const m = ANEXO.exec(v)
      if (m) nomes.add(m[1])
    } else if (Array.isArray(v)) for (const x of v) anexosDe(x, nomes, fundo + 1)
    else if (ehObjeto(v)) for (const x of Object.values(v)) anexosDe(x, nomes, fundo + 1)
  }

  /** nome de anexo aceitável (o mesmo formato dos anexos do cofre, sem nada que o Windows
   *  trate de um jeito especial, nem executáveis/scripts) */
  function nomeDeAnexoOk(nome: string): boolean {
    return (
      nome.length <= 120 &&
      /^[A-Za-z0-9._-]+$/.test(nome) &&
      !nome.startsWith('.') &&
      limparNome(nome) === nome &&
      !RESERVADOS_WINDOWS.test(nome) &&
      !EXT_PERIGOSAS.has(extensaoDe(nome))
    )
  }

  /* ---------- situação da página no caderno de hoje ---------- */
  async function situacaoAtual(
    pid: string,
    no: NoBackup,
    blocos: unknown[]
  ): Promise<{ situacao: 'igual' | 'diferente' | 'naoExiste'; naLixeiraAtual: boolean }> {
    let indice: unknown
    try {
      indice = JSON.parse(semBOM(await fs.readFile(dep.arqIndice(), 'utf8')))
    } catch {
      return { situacao: 'naoExiste', naLixeiraAtual: false }
    }
    const metas = ehObjeto(indice) && ehObjeto(indice.paginas) ? indice.paginas : {}
    const atual = metas[pid]
    if (!ehObjeto(atual)) return { situacao: 'naoExiste', naLixeiraAtual: false }
    // na Lixeira de hoje: ela ou uma página acima
    let naLixeiraAtual = false
    let p: unknown = atual
    for (let n = 0; ehObjeto(p) && n < MAX_PROFUNDIDADE; n++) {
      if (p.lixeira) naLixeiraAtual = true
      p = typeof p.pai === 'string' ? metas[p.pai] : undefined
    }
    const arq = join(dep.dirPaginas(), pid + '.json')
    await aguardarFila(arq)
    let blocosHoje: unknown = null
    try {
      blocosHoje = JSON.parse(await fs.readFile(arq, 'utf8')).blocos ?? null
    } catch {
      /* sem arquivo: diferente */
    }
    const igual =
      textoCurto(atual.titulo, MAX_TITULO) === no.titulo &&
      (textoCurto(atual.icone, MAX_ICONE) || '📄') === no.icone &&
      JSON.stringify(blocosHoje) === JSON.stringify(blocos)
    return { situacao: igual ? 'igual' : 'diferente', naLixeiraAtual }
  }

  /* ---------- cópia dos blocos com ids novos ---------- */
  /** copia os blocos conferindo o formato: cada bloco é um objeto com "type" (texto curto);
   *  ganha um id novo; bloco "Página" de uma subpágina que vem junto aponta para o id novo
   *  dela; o de uma que não vem vira um parágrafo com o título (para a cópia não ficar ligada
   *  a páginas do caderno de hoje) */
  function copiarBlocos(
    blocos: unknown[],
    novosIds: Map<string, string>,
    arv: ArvoreBackup,
    contagem: { total: number }
  ): unknown[] {
    const copiar = (lista: unknown[], fundo: number): unknown[] => {
      if (fundo > MAX_FUNDO_BLOCO)
        throw erro('Backup inválido: a página tem blocos aninhados demais.')
      const r: unknown[] = []
      for (const b of lista) {
        if (!ehObjeto(b) || typeof b.type !== 'string' || !b.type || b.type.length > 64)
          throw erro('Backup inválido: a página tem um bloco com formato errado.')
        if (++contagem.total > MAX_BLOCOS) throw erro('Backup inválido: a página é grande demais.')
        const novo: Record<string, unknown> = { ...b, id: randomUUID() }
        if (b.children !== undefined) {
          if (!Array.isArray(b.children))
            throw erro('Backup inválido: a página tem um bloco com formato errado.')
          novo.children = copiar(b.children, fundo + 1)
        }
        if (b.props !== undefined && !ehObjeto(b.props))
          throw erro('Backup inválido: a página tem um bloco com formato errado.')
        if (b.type === 'pagina' && ehObjeto(b.props)) {
          const alvo = b.props.pagina
          const novoAlvo = typeof alvo === 'string' ? novosIds.get(alvo) : undefined
          if (novoAlvo) novo.props = { ...b.props, pagina: novoAlvo }
          else {
            const no = typeof alvo === 'string' ? arv.paginas[alvo] : undefined
            const nome = no ? `${no.icone} ${no.titulo || 'Sem título'}` : 'Página'
            r.push({
              id: novo.id,
              type: 'paragraph',
              content: [
                { type: 'text', text: `${nome} (subpágina não restaurada junto)`, styles: {} }
              ],
              children: Array.isArray(novo.children) ? novo.children : []
            })
            continue
          }
        }
        r.push(novo)
      }
      return r
    }
    return copiar(blocos, 0)
  }

  /** troca os endereços de anexos (nos blocos e na capa) pelos do cofre */
  function trocarAnexos(v: unknown, troca: Map<string, string>, fundo = 0): unknown {
    if (fundo > 200) return v
    if (typeof v === 'string') {
      const m = ANEXO.exec(v)
      return m && troca.has(m[1]) ? troca.get(m[1]) : v
    }
    if (Array.isArray(v)) return v.map((x) => trocarAnexos(x, troca, fundo + 1))
    if (ehObjeto(v)) {
      const r: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v)) r[k] = trocarAnexos(x, troca, fundo + 1)
      return r
    }
    return v
  }

  /** capa da página do backup, se tiver formato certo */
  function capaOk(c: unknown): Record<string, unknown> | undefined {
    if (!ehObjeto(c) || (c.tipo !== 'imagem' && c.tipo !== 'gradiente')) return undefined
    if (typeof c.valor !== 'string' || c.valor.length > 4000) return undefined
    const capa: Record<string, unknown> = { tipo: c.tipo, valor: c.valor }
    if (typeof c.posY === 'number' && Number.isFinite(c.posY)) capa.posY = c.posY
    return capa
  }

  /* ---------- IPC ---------- */

  /** passo 1: os backups da pasta, do mais novo para o mais antigo, com o número de páginas.
   *  Um backup ilegível vem com o motivo (a lista continua) */
  tratar('backupPagina:listar', async (): Promise<ItemBackup[]> => {
    let versoes: string
    try {
      versoes = (await pastasReais()).versoes
    } catch {
      return [] // a pasta de backup (ou a "versoes") não existe ainda
    }
    const lista: ItemBackup[] = []
    const vistos = new Set<string>()
    for (const caminho of await listarBackups(dep.pastaBackup())) {
      const id = basename(caminho)
      const data = dataDoBackup(caminho) ?? null
      let resumo: Omit<ItemBackup, 'id' | 'data'>
      try {
        const st = await fs.lstat(join(versoes, id))
        if (!st.isFile() || st.isSymbolicLink()) throw erro('não é um arquivo')
        const chave = id + '|' + st.size + ':' + Math.round(st.mtimeMs)
        vistos.add(chave)
        const guardado = resumos.get(chave)
        if (guardado) resumo = guardado
        else {
          try {
            const a = await abrirBackup(id)
            const nos = Object.values(a.arvore.paginas)
            resumo = {
              paginas: nos.length,
              naLixeira: nos.filter((n) => n.naLixeira).length,
              motivo: nos.length ? null : 'este backup não tem nenhuma página.'
            }
          } catch {
            resumo = { paginas: null, naLixeira: null, motivo: 'não foi possível ler este backup.' }
          }
          resumos.set(chave, resumo)
        }
      } catch {
        resumo = { paginas: null, naLixeira: null, motivo: 'não foi possível ler este backup.' }
      }
      lista.push({ id, data, ...resumo })
    }
    for (const k of [...resumos.keys()]) if (!vistos.has(k)) resumos.delete(k)
    // a lista não deixa o último backup lido preso na memória (só o que a pessoa abrir)
    esquecer()
    return lista
  })

  /** passo 2: a árvore de páginas do backup (sem o conteúdo) */
  tratar('backupPagina:arvore', async (_e, id: unknown): Promise<ArvoreBackup> => {
    const a = await abrirBackup(id)
    if (!Object.keys(a.arvore.paginas).length) throw erro('Este backup não tem nenhuma página.')
    return a.arvore
  })

  /** a página escolhida: prévia (só leitura) e como ela está no caderno de hoje */
  tratar('backupPagina:previa', async (_e, id: unknown, pid: unknown) => {
    const a = await abrirBackup(id)
    if (!idValido(pid) || !a.arvore.paginas[pid]) throw erro('Esta página não está neste backup.')
    const no = a.arvore.paginas[pid]
    const blocos = blocosDaPagina(a, pid)
    const nomes = new Set<string>()
    anexosDe(blocos, nomes)
    // prévia: os primeiros blocos, sem passar de ~2 MB
    let previa = blocos.slice(0, MAX_PREVIA)
    let cortada = blocos.length > MAX_PREVIA
    while (previa.length > 1 && JSON.stringify(previa).length > MAX_BYTES_PREVIA) {
      previa = previa.slice(0, Math.floor(previa.length / 2))
      cortada = true
    }
    const s = await situacaoAtual(pid, no, blocos)
    return {
      titulo: no.titulo,
      icone: no.icone,
      lixeira: no.naLixeira,
      blocos: previa,
      cortada,
      ...s,
      subpaginas: descendentes(a.arvore, pid).length,
      anexos: nomes.size
    }
  })

  /** passo 3: restaura como cópia nova (ids novos), com ou sem as subpáginas */
  tratar('backupPagina:restaurar', async (_e, id: unknown, pid: unknown, comSub: unknown) => {
    const a = await abrirBackup(id)
    if (!idValido(pid) || !a.arvore.paginas[pid]) throw erro('Esta página não está neste backup.')
    const arv = a.arvore
    blocosDaPagina(a, pid) // a escolhida tem que ter conteúdo
    const ids = [pid, ...(comSub === true ? descendentes(arv, pid) : [])]
    const novosIds = new Map(ids.map((x) => [x, randomUUID()]))
    const metasBk = a.pacote.indice.paginas as Record<string, Record<string, unknown>>
    const paiDe = new Map<string, string>()
    for (const x of ids) for (const f of arv.paginas[x].filhos) paiDe.set(f, x)

    // 1) copia e confere os blocos de todas (nada é gravado se alguma estiver errada)
    const contagem = { total: 0 }
    let semConteudo = 0
    const copias = new Map<string, unknown[]>()
    for (const x of ids) {
      const c = a.pacote.paginas[x]
      if (!ehObjeto(c) || !Array.isArray(c.blocos)) {
        semConteudo++ // subpágina sem conteúdo no backup: volta vazia
        copias.set(x, [])
      } else copias.set(x, copiarBlocos(c.blocos, novosIds, arv, contagem))
    }
    const capas = new Map(ids.map((x) => [x, capaOk(metasBk[x].capa)]))

    // 2) anexos usados (blocos e capas): do backup para o cofre, sem duplicar
    const nomes = new Set<string>()
    for (const x of ids) {
      anexosDe(copias.get(x), nomes)
      anexosDe(capas.get(x), nomes)
    }
    const troca = new Map<string, string>()
    let faltando = 0
    let recusados = 0
    let copiados = 0
    let anexosBk: string | null = null
    if (nomes.size) {
      try {
        const { pasta } = await pastasReais()
        const d = await fs.realpath(join(pasta, 'anexos'))
        if (dentroDe(pasta, d)) anexosBk = d
      } catch {
        anexosBk = null // sem a pasta "anexos" no backup: todos faltam
      }
    }
    for (const nome of nomes) {
      if (!nomeDeAnexoOk(nome)) {
        recusados++
        console.warn('Restaurar página: anexo com nome recusado no backup')
        continue
      }
      const origem = anexosBk ? join(anexosBk, nome) : null
      const st = origem ? await fs.lstat(origem).catch(() => null) : null
      if (!origem || !st || !st.isFile() || st.isSymbolicLink()) {
        // fora do backup: já está no cofre, ou volta da quarentena de anexos sem uso?
        const noCofre = existsSync(join(dep.dirAnexos(), nome))
        if (noCofre || (await dep.daQuarentena(nome).catch(() => false))) {
          troca.set(nome, 'cofre://anexo/' + nome)
          if (!noCofre) copiados++
        } else faltando++
        continue
      }
      try {
        const real = await fs.realpath(origem)
        if (relative(anexosBk as string, dirname(real)) !== '') throw erro('fora da pasta')
        const r = await trazerAnexo(real, dep.dirAnexos(), extensaoDe(nome))
        troca.set(nome, r.url)
        if (r.copiado) copiados++
      } catch (e) {
        faltando++
        console.warn('Restaurar página: anexo não trazido do backup', (e as Error)?.message ?? e)
      }
    }

    // 3) grava as páginas novas (ids novos: nunca há arquivo com o mesmo nome)
    const agora = Date.now()
    const gravados: string[] = []
    const metas: Record<string, unknown>[] = []
    try {
      for (const x of ids) {
        const novo = novosIds.get(x) as string
        const arq = join(dep.dirPaginas(), novo + '.json')
        if (existsSync(arq)) throw erro('já existe uma página com o id novo')
        const blocos = trocarAnexos(copias.get(x), troca)
        await gravarAtomico(arq, JSON.stringify({ blocos }))
        gravados.push(arq)
        const no = arv.paginas[x]
        const m = metasBk[x]
        const capa = capas.get(x)
        metas.push({
          id: novo,
          titulo:
            x === pid
              ? `${no.titulo || 'Sem título'} (restaurada de ${dataCurta(arv.data)})`
              : no.titulo,
          icone: no.icone,
          pai: x === pid ? null : novosIds.get(paiDe.get(x) as string),
          filhos: no.filhos.filter((f) => novosIds.has(f)).map((f) => novosIds.get(f)),
          favorito: false,
          criado: typeof m.criado === 'number' && Number.isFinite(m.criado) ? m.criado : agora,
          atualizado: agora,
          ...(capa ? { capa: trocarAnexos(capa, troca) } : {})
        })
      }
    } catch (e) {
      for (const arq of gravados) await fs.unlink(arq).catch(() => undefined)
      throw erro(
        'Não consegui gravar a página restaurada (' +
          ((e as Error)?.message ?? e) +
          '). Nada foi alterado no seu caderno.'
      )
    }
    dep.marcarAlterado()
    return {
      raiz: novosIds.get(pid) as string,
      paginas: metas,
      anexosFaltando: faltando + recusados,
      anexosCopiados: copiados,
      semConteudo
    }
  })

  tratar('backupPagina:fechar', () => esquecer())
}
