import { app, BrowserWindow, dialog, shell } from 'electron'
import { promises as fs, createReadStream, existsSync } from 'fs'
import { createHash, randomBytes } from 'crypto'
import { basename, extname, join, resolve } from 'path'
import { copiarAtomico, gravarAtomico } from './gravacao'
import { finalizarNome, limparNome } from './nomeArquivo'

/* =========================================================
   ANEXOS DO COFRE (pasta "anexos", nome = hash do conteúdo)
   - gravar: mesmo conteúdo = mesmo arquivo (não duplica)
   - abrir: só tipos "inofensivos" abrem no programa padrão; o resto só aparece na pasta.
     Nada é executado pelo app.
   ========================================================= */

/* "a b  c" → Set { a, b, c } */
const lista = (texto: string): Set<string> => new Set(texto.trim().split(/\s+/))

/** executáveis e scripts: a importação do Notion NÃO traz esses arquivos (ficam só o texto do link) */
export const EXT_PERIGOSAS = lista(`
  exe msi msp mst com scr pif cpl dll sys ocx drv
  appx appxbundle msix msixbundle appref-ms application gadget xbap
  bat cmd ps1 psm1 psd1 ps1xml psc1 vb vbs vbe js jse mjs cjs
  wsf wsh wsc ws sct hta jar py pyw pyc sh bash pl rb php
  lnk url scf inf reg msc library-ms searchconnector-ms settingcontent-ms
  chm diagcab xll iqy slk
  iso img vhd vhdx
`)
// linhas acima: programas e instaladores; scripts; atalhos, registro e afins (podem apontar
// para programas ou mudar o Windows); imagens de disco (o Windows "monta" e mostra os programas)

/** tipos que podem abrir no programa padrão do Windows (o resto: só "Mostrar na pasta").
 *  Fora de propósito: Office antigo (doc, xls, ppt) e rtf, que podem ter macros/exploits e, sem a
 *  marca "baixado da internet", abririam sem o Modo Protegido; e os formatos que aceitam macro
 *  (docm, xlsm, pptm, xlam, dotm..., e odt/ods/odp, que podem trazer macros do LibreOffice).
 *  Esses continuam podendo ser anexos: o clique só mostra na pasta. */
export const EXT_ABRIR = lista(`
  pdf txt csv tsv json md log
  xlsx docx pptx
  zip 7z rar
  mp3 wav ogg m4a flac mp4 webm mov mkv avi
  png jpg jpeg gif webp bmp
`)

/** extensão em minúsculas ("Planilha.XLSX" → "xlsx"). Pontos e espaços no fim são ignorados,
 *  como o Windows faz ("virus.exe." e "virus.exe " são .exe) */
export function extensaoDe(nome: string): string {
  const limpo = basename(nome.replace(/\\/g, '/')).replace(/[.\s]+$/, '')
  const m = /\.([^.]+)$/.exec(limpo)
  return m ? m[1].toLowerCase() : ''
}

/** extensão do nome do anexo no cofre: minúsculas, só letras e números, até 8 ("bin" se vazia) */
const extDoCofre = (ext: string): string =>
  String(ext)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8) || 'bin'

/** grava no cofre e devolve "cofre://anexo/<hash>.<ext>" */
export async function gravarAnexo(pasta: string, dados: Uint8Array, ext: string): Promise<string> {
  const buf = Buffer.from(dados.buffer, dados.byteOffset, dados.byteLength)
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 32)
  const nome = hash + '.' + extDoCofre(ext)
  const arq = join(pasta, nome)
  // mesmo conteúdo = mesmo arquivo (não duplica). Mas um arquivo com esse nome que não confere
  // (tamanho ou hash diferentes: gravação interrompida, disco cheio) é refeito com o conteúdo novo
  if (existsSync(arq)) {
    if (await anexoConfere(arq, buf.length, hash)) return 'cofre://anexo/' + nome
    console.warn('Anexo com problema no cofre (tamanho ou conteúdo diferentes): refeito', nome)
  }
  await gravarAtomico(arq, buf) // temporário + fsync + renomear: nunca fica pela metade
  return 'cofre://anexo/' + nome
}

/** traz para o cofre um anexo que está em outro lugar (o backup, na restauração de uma página)
 *  sem ler o arquivo inteiro na memória. Mesma regra do gravarAnexo: o nome é o hash do
 *  conteúdo; se o cofre já tem esse arquivo e ele confere (anexoConfere), não duplica; se não,
 *  a cópia é atômica (copiarAtomico: temporário + fsync + renomear). A origem só é lida. */
export async function trazerAnexo(
  origem: string,
  pasta: string,
  ext: string
): Promise<{ url: string; copiado: boolean }> {
  const tamanho = (await fs.stat(origem)).size
  const h = createHash('sha256')
  await new Promise<void>((ok, falha) => {
    const ler = createReadStream(origem)
    ler.on('data', (parte) => h.update(parte))
    ler.on('error', falha)
    ler.on('end', () => ok())
  })
  const hash = h.digest('hex').slice(0, 32)
  const nome = hash + '.' + extDoCofre(ext)
  const arq = join(pasta, nome)
  if (existsSync(arq) && (await anexoConfere(arq, tamanho, hash)))
    return { url: 'cofre://anexo/' + nome, copiado: false }
  await copiarAtomico(origem, arq)
  // a origem mudou no meio da cópia? (não deveria: o backup não é alterado) Então não fica
  if (!(await anexoConfere(arq, tamanho, hash))) {
    await fs.unlink(arq).catch(() => undefined)
    throw new Error('o anexo mudou durante a cópia')
  }
  return { url: 'cofre://anexo/' + nome, copiado: true }
}

/** o arquivo do cofre tem mesmo o conteúdo esperado? (tamanho e o hash do nome) */
async function anexoConfere(arq: string, tamanho: number, hash: string): Promise<boolean> {
  try {
    if ((await fs.stat(arq)).size !== tamanho) return false
    const atual = await fs.readFile(arq)
    return createHash('sha256').update(atual).digest('hex').slice(0, 32) === hash
  } catch {
    return false
  }
}

/** "cofre://anexo/<arquivo>" → caminho na pasta de anexos (null se o endereço não for de anexo) */
function arquivoDoAnexo(pasta: string, url: unknown): string | null {
  const m = typeof url === 'string' ? /^cofre:\/\/anexo\/([A-Za-z0-9._-]+)$/.exec(url) : null
  if (!m || m[1].startsWith('.')) return null
  return join(pasta, basename(m[1]))
}

export type ResultadoAbrir = 'aberto' | 'pasta' | 'naoEncontrado'

/** abre um anexo: tipos da lista EXT_ABRIR no programa padrão; qualquer outro só é mostrado na pasta */
export async function abrirAnexo(pasta: string, url: unknown): Promise<ResultadoAbrir> {
  const arq = arquivoDoAnexo(pasta, url)
  if (!arq || !existsSync(arq)) return 'naoEncontrado'
  if (EXT_ABRIR.has(extensaoDe(arq)) && !EXT_PERIGOSAS.has(extensaoDe(arq))) {
    const erro = await shell.openPath(arq) // "" = abriu
    if (!erro) return 'aberto'
  }
  shell.showItemInFolder(arq)
  return 'pasta'
}

/** só mostra o anexo selecionado no Explorador de Arquivos */
export function mostrarAnexo(pasta: string, url: unknown): ResultadoAbrir {
  const arq = arquivoDoAnexo(pasta, url)
  if (!arq || !existsSync(arq)) return 'naoEncontrado'
  shell.showItemInFolder(arq)
  return 'pasta'
}

/* ---------- botão ⬇ da imagem e do bloco de arquivo: "Salvar como…" ----------
   Copia o anexo para onde a pessoa escolher. Nunca abre nem executa o arquivo salvo. */

const EXT_IMAGEM = lista('png jpg jpeg gif webp bmp avif svg tif tiff ico heic')

/** nome sugerido na janela de salvar: sem caracteres que o Windows recusa, com a extensão do anexo
 *  (mesma regra do exportar: ver nomeArquivo.ts) */
export function nomeParaSalvar(nome: unknown, ext: string): string {
  let base = limparNome(nome)
  // já termina com a extensão do anexo: não repete. Imagem guardada em outro formato (ex.:
  // "image.png" do Notion que o cofre guardou como .webp): troca a extensão, sem "image.png.webp"
  const extDoNome = extensaoDe(base)
  if (ext && (extDoNome === ext || (EXT_IMAGEM.has(ext) && EXT_IMAGEM.has(extDoNome)))) {
    base = base.slice(0, -(extDoNome.length + 1)).trim()
  }
  base = finalizarNome(base, 'arquivo', 150)
  return ext ? base + '.' + ext : base
}

/* Imagem: a janela oferece PNG (padrão), JPEG e WebP. O Electron não diz qual filtro foi
   escolhido, mas o Windows põe a extensão do filtro no nome; e quem digita ".jpg" no nome
   escolhe pela extensão. Então o formato salvo é o da extensão do caminho devolvido.
   GIF (pode ser animado), SVG e outros: só o formato original, sem conversão. */
export type FormatoImagem = 'png' | 'jpeg' | 'webp'
const FORMATO_DA_EXT: Record<string, FormatoImagem> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp'
}
/** imagens do cofre que a interface sabe converter (createImageBitmap + canvas) */
const EXT_CONVERTIVEL = lista('png jpg jpeg webp bmp avif')
/** o "Salvar como…" desta imagem do cofre oferece PNG/JPEG/WebP? (menu do botão direito: com
 *  submenu de formato só as convertíveis; GIF, SVG e o resto saem no formato original) */
export function anexoConvertivel(url: unknown): boolean {
  const arq = arquivoDoAnexo('.', url)
  return !!arq && EXT_CONVERTIVEL.has(extensaoDe(arq))
}
const FILTROS_IMAGEM: Electron.FileFilter[] = [
  { name: 'PNG', extensions: ['png'] },
  { name: 'JPEG', extensions: ['jpg', 'jpeg'] },
  { name: 'WebP', extensions: ['webp'] }
]
/** limite da imagem convertida que a interface manda para gravar */
export const LIMITE_CONVERTIDA = 100 * 1024 * 1024

type Salvo = { resultado: 'salvo'; caminho: string }
/** 'converter': a interface converte a imagem e manda os bytes para gravarConvertido(pedido) */
type Converter = { resultado: 'converter'; pedido: string; formato: FormatoImagem }
type Falhou = { resultado: 'cancelado' | 'naoEncontrado' | 'erro' }
export type ResultadoSalvarComo = Salvo | Converter | Falhou

/** caminhos que o "Salvar como…" gravou nesta sessão: só esses podem ir para "Mostrar na pasta" */
const salvosNestaSessao = new Set<string>()
/** conversões esperando os bytes: o caminho veio da janela de salvar, nunca da interface.
 *  Cada pedido vale uma vez só e por pouco tempo. */
const pedidos = new Map<string, { destino: string; formato: FormatoImagem; expira: number }>()
const VALIDADE_PEDIDO = 2 * 60 * 1000

async function copiar(arq: string, destino: string): Promise<ResultadoSalvarComo> {
  try {
    if (destino.toLowerCase() !== resolve(arq).toLowerCase()) await fs.copyFile(arq, destino)
  } catch (e) {
    // só o código do erro: a mensagem traz o caminho escolhido, com o nome do arquivo (registro.ts)
    console.error('Anexo não salvo:', (e as NodeJS.ErrnoException)?.code ?? 'erro')
    return { resultado: 'erro' }
  }
  salvosNestaSessao.add(destino.toLowerCase())
  return { resultado: 'salvo', caminho: destino }
}

/** extensão do arquivo salvo em cada formato */
const EXT_DO_FORMATO: Record<FormatoImagem, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }
const formatoValido = (f: unknown): FormatoImagem | null =>
  f === 'png' || f === 'jpeg' || f === 'webp' ? f : null

/** formato: o que a pessoa escolheu no menu do ⬇ (imagem). A janela abre com o nome nessa
 *  extensão e só o filtro dele; sem formato, oferece os três (PNG primeiro). */
export async function salvarAnexoComo(
  pasta: string,
  url: unknown,
  nome: unknown,
  janela: BrowserWindow | null,
  formatoPedido?: unknown
): Promise<ResultadoSalvarComo> {
  const arq = arquivoDoAnexo(pasta, url)
  if (!arq || !existsSync(arq)) return { resultado: 'naoEncontrado' }
  const ext = extensaoDe(arq)
  const converte = EXT_CONVERTIVEL.has(ext)
  const escolhido = converte ? formatoValido(formatoPedido) : null
  const extSugerida = converte ? EXT_DO_FORMATO[escolhido ?? 'png'] : ext
  const filtroDoFormato = (f: FormatoImagem): Electron.FileFilter[] =>
    FILTROS_IMAGEM.filter((x) => x.extensions.includes(EXT_DO_FORMATO[f]))
  const opcoes: Electron.SaveDialogOptions = {
    title: 'Salvar como',
    defaultPath: join(app.getPath('downloads'), nomeParaSalvar(nome, extSugerida)),
    filters: converte
      ? escolhido
        ? filtroDoFormato(escolhido)
        : FILTROS_IMAGEM
      : ext
        ? [
            { name: ext.toUpperCase(), extensions: [ext] },
            { name: 'Todos os arquivos', extensions: ['*'] }
          ]
        : undefined
  }
  const r = await (janela ? dialog.showSaveDialog(janela, opcoes) : dialog.showSaveDialog(opcoes))
  if (r.canceled || !r.filePath) return { resultado: 'cancelado' }
  let destino = resolve(r.filePath).replace(/[.\s]+$/, '')
  if (!converte) {
    const digitada = extensaoDe(destino)
    if (EXT_IMAGEM.has(ext) && digitada !== ext) {
      // GIF, SVG...: salvos só no formato original. Outra extensão de imagem digitada é trocada
      // pela certa ("animada.png" → "animada.gif"); qualquer outra ganha a certa no fim
      if (EXT_IMAGEM.has(digitada)) destino = destino.slice(0, -(digitada.length + 1))
      destino += '.' + ext
    } else if (ext && !extname(destino)) destino += '.' + ext // digitou o nome sem extensão
    return copiar(arq, destino)
  }
  // imagem: vale a extensão digitada (.png, .jpg, .jpeg, .webp); sem ela (ou outra qualquer),
  // o formato escolhido no menu (ou PNG, o padrão)
  let formato = FORMATO_DA_EXT[extensaoDe(destino)]
  if (!formato) {
    formato = escolhido ?? 'png'
    destino += '.' + EXT_DO_FORMATO[formato]
  }
  if (formato === FORMATO_DA_EXT[ext]) return copiar(arq, destino) // mesmo formato: cópia exata
  for (const [id, p] of pedidos) if (p.expira < Date.now()) pedidos.delete(id)
  const pedido = randomBytes(16).toString('hex')
  pedidos.set(pedido, { destino, formato, expira: Date.now() + VALIDADE_PEDIDO })
  return { resultado: 'converter', pedido, formato }
}

/** confere pela assinatura que os bytes são mesmo do formato pedido */
const ASSINATURA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
function assinaturaConfere(b: Buffer, formato: FormatoImagem): boolean {
  const texto = (de: number, ate: number): string => b.subarray(de, ate).toString('latin1')
  if (formato === 'png') return b.subarray(0, 8).equals(ASSINATURA_PNG)
  if (formato === 'jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  return texto(0, 4) === 'RIFF' && texto(8, 12) === 'WEBP'
}

/** grava a imagem que a interface converteu, no caminho que a janela de salvar devolveu.
 *  dados = null: a conversão falhou (o pedido é descartado). */
export async function gravarConvertido(
  pedido: unknown,
  dados: unknown
): Promise<ResultadoSalvarComo> {
  const p = typeof pedido === 'string' ? pedidos.get(pedido) : undefined
  if (!p) return { resultado: 'erro' }
  pedidos.delete(pedido as string) // vale uma vez só
  if (p.expira < Date.now() || !(dados instanceof Uint8Array)) return { resultado: 'erro' }
  if (dados.byteLength === 0 || dados.byteLength > LIMITE_CONVERTIDA) return { resultado: 'erro' }
  const buf = Buffer.from(dados.buffer, dados.byteOffset, dados.byteLength)
  if (!assinaturaConfere(buf, p.formato)) return { resultado: 'erro' }
  try {
    await fs.writeFile(p.destino, buf)
  } catch (e) {
    console.error('Imagem não salva:', (e as NodeJS.ErrnoException)?.code ?? 'erro')
    return { resultado: 'erro' }
  }
  salvosNestaSessao.add(p.destino.toLowerCase())
  return { resultado: 'salvo', caminho: p.destino }
}

/** botão "Mostrar na pasta" do aviso "Salvo em …": só para um caminho que o próprio app salvou */
export function mostrarSalvo(caminho: unknown): boolean {
  if (typeof caminho !== 'string') return false
  const c = resolve(caminho)
  if (!salvosNestaSessao.has(c.toLowerCase()) || !existsSync(c)) return false
  shell.showItemInFolder(c)
  return true
}
