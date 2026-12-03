import { shell } from 'electron'
import { promises as fs, existsSync } from 'fs'
import { createHash } from 'crypto'
import { basename, join } from 'path'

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

/** grava no cofre e devolve "cofre://anexo/<hash>.<ext>" */
export async function gravarAnexo(pasta: string, dados: Uint8Array, ext: string): Promise<string> {
  const buf = Buffer.from(dados.buffer, dados.byteOffset, dados.byteLength)
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 32)
  const nome =
    hash +
    '.' +
    (String(ext)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 8) || 'bin')
  const arq = join(pasta, nome)
  if (!existsSync(arq)) await fs.writeFile(arq, buf) // mesmo conteúdo = mesmo arquivo (não duplica)
  return 'cofre://anexo/' + nome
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
