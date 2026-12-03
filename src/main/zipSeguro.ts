import { open, mkdir, rm } from 'fs/promises'
import type { FileHandle } from 'fs/promises'
import { createInflateRaw } from 'zlib'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { join, resolve, sep } from 'path'
import { LIMITES_ZIP, tamanhoTexto } from './limites'

/* =========================================================
   ABRIR .ZIP COM SEGURANÇA
   - Zip Slip: nome com "..", caminho absoluto, letra de unidade, ":" ou nome reservado do
     Windows (CON, NUL, COM1...) é recusado; o caminho final tem que ficar dentro da pasta.
   - Links simbólicos são ignorados (nunca criados).
   - Bomba de zip: limites de total, por arquivo, de itens e de razão de compressão
     (src/main/limites.ts), contando os bytes de verdade enquanto descompacta.
   - Zip dentro de zip: abre até LIMITES_ZIP.profundidade níveis, com os limites somados.
   Os arquivos vão para a pasta temporária com nomes numerados (1, 2, 3...): o nome que veio
   no zip só serve de "chave". Assim nem dois nomes que só mudam maiúsculas/minúsculas nem
   caminhos longos demais dão problema no Windows.
   ========================================================= */

/** um limite foi atingido: a importação inteira é cancelada */
export class ErroLimiteZip extends Error {}
/** o usuário cancelou */
export class ErroCancelado extends Error {
  constructor() {
    super('Importação cancelada.')
  }
}

export interface EntradaRecusada {
  nome: string
  motivo: string
}
export interface ResultadoZip {
  /** caminho dentro do zip (sempre com "/") → arquivo na pasta temporária */
  arquivos: Map<string, string>
  /** itens ignorados por segurança (nome perigoso, link simbólico...) */
  recusadas: EntradaRecusada[]
}

interface Contexto {
  pasta: string
  sinal?: AbortSignal
  entradas: number // itens vistos (somando os zips de dentro)
  bytes: number // bytes descompactados (somando os zips de dentro)
  seq: number // próximo nome numerado na pasta temporária
  arquivos: Map<string, string>
  recusadas: EntradaRecusada[]
}

interface Registro {
  nome: string
  flags: number
  metodo: number
  compactado: number
  posLocal: number
  ehPasta: boolean
  ehLink: boolean
}

const invalido = (detalhe = ''): Error =>
  new Error(
    'Esse arquivo não é um .zip válido ou está corrompido' +
      (detalhe ? ` (${detalhe})` : '') +
      '. Nada foi importado.'
  )
const limite = (motivo: string): ErroLimiteZip =>
  new ErroLimiteZip(
    `Importação cancelada: ${motivo}. Nada foi importado e seu caderno não foi alterado.`
  )

function checarCancelado(ctx: Contexto): void {
  if (ctx.sinal?.aborted) throw new ErroCancelado()
}

/* ---------------- nomes ---------------- */
const RESERVADOS = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)$/i

/** confere o nome de um item do zip. Devolve o nome limpo ("pasta/arquivo.md") ou o motivo da recusa */
export function validarNome(nome: string, pasta: string): { nome: string } | { motivo: string } {
  // eslint-disable-next-line no-control-regex
  if (!nome || /[\u0000-\u001f\u007f]/.test(nome))
    return { motivo: 'nome com caracteres inválidos' }
  const n = nome.replace(/\\/g, '/') // barra invertida conta como separador (e passa pelas mesmas regras)
  if (n.startsWith('/')) return { motivo: 'caminho absoluto' }
  if (/^[a-z]:/i.test(n)) return { motivo: 'caminho com letra de unidade' }
  if (n.includes(':')) return { motivo: 'nome com ":"' }
  const partes = n.split('/').filter((p) => p && p !== '.')
  if (!partes.length) return { motivo: 'nome vazio' }
  if (partes.includes('..')) return { motivo: 'caminho com ".." (sairia da pasta)' }
  if (partes.some((p) => RESERVADOS.test(p.split('.')[0].trim())))
    return { motivo: 'nome reservado do Windows (CON, NUL, COM1...)' }
  // conferência final: o caminho resolvido tem que ficar dentro da pasta de destino
  const base = resolve(pasta)
  const final = resolve(base, ...partes)
  const dentro =
    process.platform === 'win32'
      ? final.toLowerCase().startsWith(base.toLowerCase() + sep)
      : final.startsWith(base + sep)
  if (!dentro) return { motivo: 'sairia da pasta de destino' }
  return { nome: partes.join('/') }
}

function decodificarNome(bytes: Buffer, utf8: boolean): string {
  if (utf8) return bytes.toString('utf8')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes) // muitos programas gravam UTF-8 sem avisar
  } catch {
    return bytes.toString('latin1')
  }
}

/* ---------------- leitura do arquivo ---------------- */
async function lerTrecho(fh: FileHandle, pos: number, tam: number): Promise<Buffer> {
  const b = Buffer.alloc(tam)
  let lidos = 0
  while (lidos < tam) {
    const { bytesRead } = await fh.read(b, lidos, tam - lidos, pos + lidos)
    if (!bytesRead) throw invalido('terminou antes do esperado')
    lidos += bytesRead
  }
  return b
}

function u64(b: Buffer, o: number): number {
  const v = b.readBigUInt64LE(o)
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw invalido('tamanho impossível')
  return Number(v)
}

/** lê o "diretório central" (a lista de itens no fim do zip) */
async function lerDiretorio(fh: FileHandle, tamArq: number, ctx: Contexto): Promise<Registro[]> {
  if (tamArq < 22) throw invalido()
  const tamCauda = Math.min(tamArq, 22 + 0xffff)
  const cauda = await lerTrecho(fh, tamArq - tamCauda, tamCauda)
  let p = -1
  for (let i = cauda.length - 22; i >= 0; i--)
    if (cauda.readUInt32LE(i) === 0x06054b50) {
      p = i
      break
    }
  if (p < 0) throw invalido()
  let total = cauda.readUInt16LE(p + 10)
  let tamDir = cauda.readUInt32LE(p + 12)
  let posDir = cauda.readUInt32LE(p + 16)

  // ZIP64 (zips muito grandes ou com muitos itens)
  if (total === 0xffff || tamDir === 0xffffffff || posDir === 0xffffffff) {
    const posFim = tamArq - tamCauda + p
    if (posFim >= 20) {
      const loc = await lerTrecho(fh, posFim - 20, 20)
      if (loc.readUInt32LE(0) === 0x07064b50) {
        const pos64 = u64(loc, 8)
        if (pos64 + 56 > tamArq) throw invalido()
        const f64 = await lerTrecho(fh, pos64, 56)
        if (f64.readUInt32LE(0) !== 0x06064b50) throw invalido()
        total = u64(f64, 32)
        tamDir = u64(f64, 40)
        posDir = u64(f64, 48)
      }
    }
  }

  if (ctx.entradas + total > LIMITES_ZIP.entradas)
    throw limite(`o .zip tem mais de ${LIMITES_ZIP.entradas.toLocaleString('pt-BR')} itens`)
  if (posDir + tamDir > tamArq || tamDir > 256 * 1024 * 1024) throw invalido()

  const dir = await lerTrecho(fh, posDir, tamDir)
  const regs: Registro[] = []
  let o = 0
  for (let i = 0; i < total; i++) {
    if (o + 46 > dir.length || dir.readUInt32LE(o) !== 0x02014b50) throw invalido()
    if (++ctx.entradas > LIMITES_ZIP.entradas)
      throw limite(`o .zip tem mais de ${LIMITES_ZIP.entradas.toLocaleString('pt-BR')} itens`)
    const feitoEm = dir.readUInt16LE(o + 4) >> 8 // sistema que criou o item
    const flags = dir.readUInt16LE(o + 8)
    const metodo = dir.readUInt16LE(o + 10)
    let compactado = dir.readUInt32LE(o + 20)
    const descompactado = dir.readUInt32LE(o + 24) // tamanho declarado: só serve para achar os campos ZIP64
    const tamNome = dir.readUInt16LE(o + 28)
    const tamExtra = dir.readUInt16LE(o + 30)
    const tamComentario = dir.readUInt16LE(o + 32)
    const atributos = dir.readUInt32LE(o + 38)
    let posLocal = dir.readUInt32LE(o + 42)
    const fimReg = o + 46 + tamNome + tamExtra + tamComentario
    if (fimReg > dir.length) throw invalido()
    const nome = decodificarNome(dir.subarray(o + 46, o + 46 + tamNome), (flags & 0x800) !== 0)

    // ZIP64: tamanhos e posição de verdade ficam no campo extra 0x0001
    let e = o + 46 + tamNome
    const fimExtra = e + tamExtra
    while (e + 4 <= fimExtra) {
      const id = dir.readUInt16LE(e)
      const tam = dir.readUInt16LE(e + 2)
      if (id === 0x0001) {
        // os campos aparecem nesta ordem, só os que estavam "cheios" (0xffffffff) no registro
        let q = e + 4
        const fimCampo = e + 4 + tam
        if (descompactado === 0xffffffff && q + 8 <= fimCampo) q += 8 // tamanho declarado: não usamos
        if (compactado === 0xffffffff && q + 8 <= fimCampo) {
          compactado = u64(dir, q)
          q += 8
        }
        if (posLocal === 0xffffffff && q + 8 <= fimCampo) posLocal = u64(dir, q)
      }
      e += 4 + tam
    }

    const modoUnix = (atributos >>> 16) & 0xf000
    const unix = feitoEm === 3 || feitoEm === 19 // Unix ou macOS
    regs.push({
      nome,
      flags,
      metodo,
      compactado,
      posLocal,
      ehPasta:
        nome.endsWith('/') ||
        nome.endsWith('\\') ||
        (unix ? modoUnix === 0x4000 : (atributos & 0x10) !== 0),
      // link simbólico (Unix) ou ponto de nova análise/junção (Windows)
      ehLink: unix ? modoUnix === 0xa000 : (atributos & 0x400) !== 0
    })
    o = fimReg
  }
  return regs
}

/* ---------------- extração de um item ---------------- */
async function extrairItem(
  fh: FileHandle,
  tamArq: number,
  r: Registro,
  nome: string,
  destino: string,
  ehZip: boolean,
  ctx: Contexto
): Promise<number> {
  if (r.posLocal + 30 > tamArq) throw invalido()
  const local = await lerTrecho(fh, r.posLocal, 30)
  if (local.readUInt32LE(0) !== 0x04034b50) throw invalido()
  const inicio = r.posLocal + 30 + local.readUInt16LE(26) + local.readUInt16LE(28)
  if (inicio + r.compactado > tamArq) throw invalido()

  // o menor dos limites vale; a mensagem diz qual foi
  const opcoes = [
    {
      // um .zip dentro do zip não é importado como arquivo: para ele vale só o total
      max: ehZip ? Infinity : LIMITES_ZIP.porArquivo,
      motivo: `o arquivo "${nome}" passa de ${tamanhoTexto(LIMITES_ZIP.porArquivo)} descompactado`
    },
    {
      max: LIMITES_ZIP.totalDescompactado - ctx.bytes,
      motivo: `o conteúdo do .zip passa de ${tamanhoTexto(LIMITES_ZIP.totalDescompactado)} descompactado (somando os .zip de dentro)`
    },
    {
      max: Math.max(LIMITES_ZIP.razaoAPartirDe, r.compactado * LIMITES_ZIP.razaoCompressao),
      motivo: `o arquivo "${nome}" cresce mais de ${LIMITES_ZIP.razaoCompressao} vezes ao descompactar (típico de "bomba de zip")`
    }
  ]
  const max = Math.min(...opcoes.map((x) => x.max))
  const motivo = opcoes.find((x) => x.max === max)!.motivo

  const PEDACO = 1024 * 1024
  async function* compactado(): AsyncGenerator<Buffer> {
    for (let p = 0; p < r.compactado; p += PEDACO) {
      checarCancelado(ctx)
      yield await lerTrecho(fh, inicio + p, Math.min(PEDACO, r.compactado - p))
    }
  }

  const saida = await open(destino, 'wx')
  let escritos = 0
  // conta os bytes REAIS que saem do descompactador e para assim que passar do limite
  const gravar = async (dados: AsyncIterable<Buffer>): Promise<void> => {
    for await (const pedaco of dados) {
      escritos += pedaco.length
      if (escritos > max) throw limite(motivo)
      checarCancelado(ctx)
      await saida.write(pedaco)
    }
  }
  try {
    if (r.metodo === 8) await pipeline(Readable.from(compactado()), createInflateRaw(), gravar)
    else await pipeline(Readable.from(compactado()), gravar)
  } catch (e) {
    if (e instanceof ErroLimiteZip || e instanceof ErroCancelado) throw e
    throw invalido(`"${nome}" não pôde ser descompactado`)
  } finally {
    await saida.close()
  }
  ctx.bytes += escritos
  return escritos
}

/* ---------------- um zip (e os zips de dentro) ---------------- */
async function processarZip(arquivo: string, profundidade: number, ctx: Contexto): Promise<void> {
  const fh = await open(arquivo, 'r')
  try {
    const { size } = await fh.stat()
    const regs = await lerDiretorio(fh, size, ctx)
    for (const r of regs) {
      checarCancelado(ctx)
      if (r.ehPasta) continue
      const v = validarNome(r.nome, ctx.pasta)
      if ('motivo' in v) {
        ctx.recusadas.push({ nome: r.nome, motivo: v.motivo })
        continue
      }
      const nome = v.nome
      if (nome.startsWith('__MACOSX/')) continue
      const recusar = (motivo: string): void => void ctx.recusadas.push({ nome, motivo })
      if (r.ehLink) {
        recusar('link simbólico')
        continue
      }
      if (r.flags & 1) {
        recusar('protegido por senha')
        continue
      }
      if (r.metodo !== 0 && r.metodo !== 8) {
        recusar('tipo de compressão não suportado')
        continue
      }
      const ehZip = nome.toLowerCase().endsWith('.zip')
      if (ehZip && profundidade >= LIMITES_ZIP.profundidade) {
        recusar(`.zip dentro de .zip além de ${LIMITES_ZIP.profundidade} níveis (não foi aberto)`)
        continue
      }
      const destino = join(ctx.pasta, String(++ctx.seq))
      const bytes = await extrairItem(fh, size, r, nome, destino, ehZip, ctx)
      if (ehZip) {
        ctx.bytes -= bytes // o .zip de dentro em si não conta: contam os arquivos que saem dele
        await processarZip(destino, profundidade + 1, ctx)
        await rm(destino, { force: true })
      } else ctx.arquivos.set(nome, destino)
    }
  } finally {
    await fh.close()
  }
}

/** Descompacta `arquivoZip` em `pasta` (criada aqui). Se der qualquer erro, apaga a pasta
 *  inteira antes de lançar o erro: nunca fica nada pela metade. */
export async function extrairZipSeguro(
  arquivoZip: string,
  pasta: string,
  sinal?: AbortSignal
): Promise<ResultadoZip> {
  await mkdir(pasta, { recursive: true })
  const ctx: Contexto = {
    pasta,
    sinal,
    entradas: 0,
    bytes: 0,
    seq: 0,
    arquivos: new Map(),
    recusadas: []
  }
  try {
    checarCancelado(ctx)
    await processarZip(arquivoZip, 1, ctx)
    return { arquivos: ctx.arquivos, recusadas: ctx.recusadas }
  } catch (e) {
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined)
    throw e
  }
}
