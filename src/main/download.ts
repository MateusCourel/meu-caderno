import { app } from 'electron'
import * as http from 'http'
import * as https from 'https'
import { lookup as resolverNome } from 'dns'
import type { LookupAddress } from 'dns'
import { isIP } from 'net'
import { LIMITES_DOWNLOAD, tamanhoTexto } from './limites'

/* =========================================================
   DOWNLOAD SEGURO DE IMAGENS DA INTERNET
   - Só http:// e https://; nada de file:, data:, javascript: etc.
   - Recusa endereços do próprio computador e da rede interna, conferindo o IP DEPOIS de
     resolver o nome (o IP conferido é o mesmo usado na conexão) e em cada redirecionamento.
   - Tempo limite para começar a responder e para o download inteiro (AbortController).
   - Tamanho máximo contando os bytes que chegam.
   - Content-Type image/* E assinatura dos primeiros bytes; SVG com script é recusado.
   - No máximo LIMITES_DOWNLOAD.simultaneos downloads ao mesmo tempo (no app todo).
   ========================================================= */

/** erro com o motivo em português, curto ("passou de 25 MB") */
export class ErroDownload extends Error {}

/* ---------------- endereços proibidos ---------------- */
function ipv4Bloqueado(ip: string): boolean {
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b, c] = p
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10.0.0.0/8
    a === 127 || // 127.0.0.0/8 (o próprio computador)
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (rede da operadora)
    (a === 169 && b === 254) || // 169.254.0.0/16 (link local)
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 168) || // 192.168.0.0/16
    (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15
    a >= 224 // multicast e reservados
  )
}

/** "::ffff:1.2.3.4" / "fe80::1%3" → 8 grupos de 16 bits (null se inválido) */
function gruposIpv6(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0]
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s)
  if (v4) {
    const p = v4.slice(1).map(Number)
    s =
      s.slice(0, -v4[0].length) +
      ((p[0] << 8) | p[1]).toString(16) +
      ':' +
      ((p[2] << 8) | p[3]).toString(16)
  }
  const metades = s.split('::')
  if (metades.length > 2) return null
  const parte = (x: string): number[] => (x ? x.split(':').map((g) => parseInt(g, 16)) : [])
  const esq = parte(metades[0])
  const dir = metades.length === 2 ? parte(metades[1]) : []
  const faltam = 8 - esq.length - dir.length
  if (faltam < 0 || (metades.length === 1 && faltam !== 0)) return null
  const g = [...esq, ...Array(faltam).fill(0), ...dir]
  return g.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff) ? null : g
}

function ipv6Bloqueado(ip: string): boolean {
  const g = gruposIpv6(ip)
  if (!g) return true
  const v4De = (alto: number, baixo: number): string =>
    [alto >> 8, alto & 255, baixo >> 8, baixo & 255].join('.')
  if (g.slice(0, 7).every((x) => x === 0) && g[7] <= 1) return true // :: e ::1
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0))
    return ipv4Bloqueado(v4De(g[6], g[7])) // ::ffff:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0))
    return ipv4Bloqueado(v4De(g[6], g[7])) // NAT64
  if (g[0] === 0x2002) return ipv4Bloqueado(v4De(g[1], g[2])) // 6to4
  return (
    (g[0] & 0xfe00) === 0xfc00 || // fc00::/7 (rede interna)
    (g[0] & 0xffc0) === 0xfe80 || // fe80::/10 (link local)
    (g[0] & 0xffc0) === 0xfec0 || // fec0::/10 (site local, antigo)
    (g[0] & 0xff00) === 0xff00 // multicast
  )
}

/** o IP é do próprio computador, da rede interna ou reservado? */
export function ipBloqueado(ip: string): boolean {
  const v = isIP(ip)
  return v === 4 ? ipv4Bloqueado(ip) : v === 6 ? ipv6Bloqueado(ip) : true
}

/* SÓ PARA OS TESTES AUTOMÁTICOS: fora do app instalado (app.isPackaged = false) e com a
   variável MEU_CADERNO_TESTE_LIBERAR="127.0.0.1:porta", aquele endereço EXATO é aceito.
   No app instalado isso nunca vale, nem com a variável. */
function liberadoParaTeste(host: string, porta: string): boolean {
  if (app.isPackaged) return false
  const v = process.env.MEU_CADERNO_TESTE_LIBERAR
  return !!v && v === `${host}:${porta}`
}

const MSG_LOCAL = 'endereço do próprio computador ou da rede interna não é permitido'

/* ---------------- fila (no máximo N ao mesmo tempo) ---------------- */
let ativos = 0
const fila: { vai: () => void }[] = []

function esperarVez(sinal?: AbortSignal): Promise<void> {
  if (sinal?.aborted) return Promise.reject(new ErroDownload('download cancelado'))
  if (ativos < LIMITES_DOWNLOAD.simultaneos) {
    ativos++
    return Promise.resolve()
  }
  return new Promise((ok, falha) => {
    const aoCancelar = (): void => {
      const i = fila.indexOf(item)
      if (i >= 0) fila.splice(i, 1)
      falha(new ErroDownload('download cancelado'))
    }
    const item = {
      vai: (): void => {
        sinal?.removeEventListener('abort', aoCancelar)
        ok()
      }
    }
    sinal?.addEventListener('abort', aoCancelar, { once: true })
    fila.push(item)
  })
}

function liberarVez(): void {
  const proximo = fila.shift()
  if (proximo)
    proximo.vai() // passa a vaga direto para o próximo
  else ativos--
}

/* ---------------- conferência do conteúdo ---------------- */
function tipoPelaAssinatura(b: Buffer): string | null {
  const ascii = (de: number, ate: number): string => b.subarray(de, ate).toString('latin1')
  if (
    b.length >= 8 &&
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'image/gif'
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (b.length >= 16 && ascii(4, 8) === 'ftyp') {
    const tamCaixa = Math.min(b.readUInt32BE(0), b.length, 256)
    const marcas = [ascii(8, 12)]
    for (let i = 16; i + 4 <= tamCaixa; i += 4) marcas.push(ascii(i, i + 4))
    if (marcas.includes('avif') || marcas.includes('avis')) return 'image/avif'
  }
  if (
    b.length >= 26 &&
    ascii(0, 2) === 'BM' &&
    [12, 40, 52, 56, 64, 108, 124].includes(b.readUInt32LE(14))
  )
    return 'image/bmp'
  const inicio = b.subarray(0, 4096).toString('utf8').trimStart() // trimStart também tira o BOM
  if (inicio.startsWith('<') && /<svg[\s>]/i.test(inicio)) return 'image/svg+xml'
  return null
}

/** SVG pode ter código: recusa se tiver script, atributos on…, javascript: ou HTML embutido */
function conferirSvg(dados: Buffer): void {
  // &#106; / &#x6a; viram letras antes de conferir (truque comum para esconder "javascript:")
  const texto = dados
    .toString('utf8')
    .replace(/&#x([0-9a-f]+);?/gi, (_m, h: string) =>
      String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff))
    )
    .replace(/&#(\d+);?/g, (_m, d: string) => String.fromCodePoint(Math.min(Number(d), 0x10ffff)))
  const semEspacos = texto.replace(/[\t\n\r]/g, '')
  if (/<\s*script\b/i.test(texto)) throw new ErroDownload('SVG com script')
  if (/[\s"'/]on[a-z]+\s*=/i.test(texto)) throw new ErroDownload('SVG com código (atributos on…)')
  if (/(javascript|vbscript)\s*:|data\s*:\s*text\/html/i.test(semEspacos))
    throw new ErroDownload('SVG com link javascript:')
  if (/<\s*(foreignObject|iframe|embed|object)\b/i.test(texto))
    throw new ErroDownload('SVG com HTML embutido')
  if (/<!ENTITY/i.test(texto)) throw new ErroDownload('SVG com entidades XML')
}

/* ---------------- uma requisição (sem seguir redirecionamentos) ---------------- */
function conferirEndereco(u: URL): void {
  if (u.protocol !== 'http:' && u.protocol !== 'https:')
    throw new ErroDownload('só links http:// e https://')
  if (u.username || u.password) throw new ErroDownload('link com usuário e senha não é aceito')
}

function requisitar(u: URL, sinal: AbortSignal): Promise<http.IncomingMessage> {
  return new Promise((ok, falha) => {
    const host = u.hostname.replace(/^\[|\]$/g, '')
    const porta = u.port || (u.protocol === 'https:' ? '443' : '80')
    const liberado = liberadoParaTeste(host, porta)
    if (isIP(host) && ipBloqueado(host) && !liberado) return falha(new ErroDownload(MSG_LOCAL))

    // resolve o nome e confere TODOS os IPs; a conexão usa exatamente o IP conferido
    const lookup = (
      nome: string,
      opcoes: { all?: boolean; family?: number },
      cb: (
        erro: NodeJS.ErrnoException | null,
        end: string | LookupAddress[],
        familia?: number
      ) => void
    ): void => {
      resolverNome(nome, { family: opcoes.family ?? 0, all: true }, (erro, lista) => {
        if (erro) return cb(erro, '')
        if (!lista.length) return cb(new ErroDownload('endereço não encontrado'), '')
        if (!liberado && lista.some((e) => ipBloqueado(e.address)))
          return cb(new ErroDownload(MSG_LOCAL), '')
        if (opcoes.all) cb(null, lista)
        else cb(null, lista[0].address, lista[0].family)
      })
    }

    const modulo = u.protocol === 'https:' ? https : http
    const req = modulo.request(
      u,
      {
        method: 'GET',
        agent: false, // conexão nova a cada pedido (nada de reaproveitar socket de outro endereço)
        lookup: lookup as never,
        signal: sinal,
        headers: {
          'User-Agent': 'MeuCaderno/1.0',
          Accept: 'image/*',
          'Accept-Encoding': 'identity'
        }
      },
      ok
    )
    req.on('error', falha)
    req.end()
  })
}

function explicarErroDeRede(e: unknown): string {
  const codigo = (e as NodeJS.ErrnoException)?.code ?? ''
  if (codigo === 'ENOTFOUND' || codigo === 'EAI_AGAIN')
    return 'endereço não encontrado (confira o link e a internet)'
  if (codigo === 'ECONNREFUSED') return 'o servidor recusou a conexão'
  if (codigo === 'ECONNRESET' || codigo === 'EPIPE') return 'a conexão caiu'
  if (/CERT|SSL|TLS/i.test(codigo)) return 'o certificado de segurança do site não é válido'
  return 'falha de rede' + (codigo ? ` (${codigo})` : '')
}

/** extensão do arquivo no cofre para o tipo conferido pela assinatura ("image/svg+xml" → "svg").
 *  A mesma na importação do Notion e na imagem colada: mesmos bytes = mesmo anexo. */
export function extensaoDoTipo(tipo: string): string {
  return tipo.split('/')[1]?.replace('svg+xml', 'svg') || 'img'
}

/* ---------------- download completo ---------------- */
/** Baixa uma imagem com todas as conferências. Lança ErroDownload com o motivo em português.
 *  `sinal`: cancelar de fora (ex.: o usuário cancelou a importação). */
export async function baixarImagemSegura(
  endereco: string,
  sinal?: AbortSignal
): Promise<{ dados: Buffer; tipo: string }> {
  let u: URL
  try {
    u = new URL(endereco)
  } catch {
    throw new ErroDownload('link inválido')
  }
  conferirEndereco(u)

  await esperarVez(sinal)
  const ctrl = new AbortController()
  let motivoParada = ''
  const parar = (motivo: string): void => {
    if (ctrl.signal.aborted) return
    motivoParada = motivo
    ctrl.abort()
  }
  const aoCancelar = (): void => parar('download cancelado')
  sinal?.addEventListener('abort', aoCancelar)
  if (sinal?.aborted) aoCancelar()
  const tempoTotal = setTimeout(
    () => parar(`o download passou de ${LIMITES_DOWNLOAD.esperaTotal / 1000} s`),
    LIMITES_DOWNLOAD.esperaTotal
  )
  let tempoResposta: NodeJS.Timeout | undefined

  try {
    for (let saltos = 0; ; saltos++) {
      tempoResposta = setTimeout(
        () =>
          parar(
            `o servidor demorou mais de ${LIMITES_DOWNLOAD.esperaResposta / 1000} s para responder`
          ),
        LIMITES_DOWNLOAD.esperaResposta
      )
      const res = await requisitar(u, ctrl.signal)
      clearTimeout(tempoResposta)
      const status = res.statusCode ?? 0

      if ([301, 302, 303, 307, 308].includes(status)) {
        res.destroy()
        const destino = res.headers.location
        if (!destino) throw new ErroDownload('redirecionamento sem destino')
        if (saltos >= LIMITES_DOWNLOAD.redirecionamentos)
          throw new ErroDownload(
            `redirecionamentos demais (máximo ${LIMITES_DOWNLOAD.redirecionamentos})`
          )
        try {
          u = new URL(destino, u)
        } catch {
          throw new ErroDownload('redirecionamento para um link inválido')
        }
        conferirEndereco(u)
        continue
      }
      if (status < 200 || status > 299) {
        res.destroy()
        throw new ErroDownload(`o servidor respondeu com erro ${status}`)
      }

      const tipoDeclarado = String(res.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase()
      if (!tipoDeclarado.startsWith('image/')) {
        res.destroy()
        throw new ErroDownload(
          `o link não é de uma imagem (o servidor diz "${tipoDeclarado || 'sem tipo'}")`
        )
      }
      const maxTexto = tamanhoTexto(LIMITES_DOWNLOAD.tamanho)
      if (Number(res.headers['content-length']) > LIMITES_DOWNLOAD.tamanho) {
        res.destroy()
        throw new ErroDownload(`imagem grande demais (máximo ${maxTexto})`)
      }

      // conta os bytes que chegam de verdade (o Content-Length pode mentir ou faltar)
      const pedacos: Buffer[] = []
      let recebidos = 0
      for await (const pedaco of res as AsyncIterable<Buffer>) {
        recebidos += pedaco.length
        if (recebidos > LIMITES_DOWNLOAD.tamanho) {
          res.destroy()
          throw new ErroDownload(`imagem grande demais (máximo ${maxTexto})`)
        }
        pedacos.push(pedaco)
      }
      if (!res.complete) throw new ErroDownload('a conexão caiu no meio do download')
      const dados = Buffer.concat(pedacos)

      const tipo = tipoPelaAssinatura(dados)
      if (!tipo)
        throw new ErroDownload(
          `o conteúdo não é uma imagem de verdade (o servidor diz "${tipoDeclarado}")`
        )
      if (tipo === 'image/svg+xml') conferirSvg(dados)
      return { dados, tipo }
    }
  } catch (e) {
    if (motivoParada) throw new ErroDownload(motivoParada)
    if (e instanceof ErroDownload) throw e
    throw new ErroDownload(explicarErroDeRede(e))
  } finally {
    clearTimeout(tempoTotal)
    clearTimeout(tempoResposta)
    sinal?.removeEventListener('abort', aoCancelar)
    liberarVez()
  }
}
