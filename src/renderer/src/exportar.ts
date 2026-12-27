import type { Block as BlockPadrao, BlockNoteEditor as EditorPadrao } from '@blocknote/core'
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  type IBaseParagraphStyleOptions,
  type IShadingAttributesProperties,
  ImageRun,
  LevelFormat,
  LineRuleType,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx'

import { coresDoDestaque, EMOJI_PADRAO } from './destaqueBase'
import { acertarTextoNosFortes, fundoClaro, fundoForte, TEXTO_EXTERNO } from './coresFundo'
import { lerIndice, linkDoArquivo, situacaoDaPagina } from './subpaginas'
import { ATRIBUTO_INDISPONIVEL } from './imagemIndisponivel'
import { pontasNoHtml } from './pontasDoFundo'

export type Formato = 'pdf' | 'docx' | 'md' | 'html' | 'txt'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Inline = any
/* blocos de qualquer schema (o editor tem o Destaque, que não é do BlockNote) */
type Block = BlockPadrao<any, any, any>
type BlockNoteEditor = EditorPadrao<any, any, any>

const escHtml = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/* U+FFFC ("object replacement", aparece como "OBJ"): marca o lugar de um objeto que não é
   texto (o Chrome põe um por imagem no texto simples que copia). Não é texto de verdade:
   nenhum formato exportado leva esse caractere (páginas antigas podem tê-lo; o colar já
   tira, ver limparColagem.ts) */
const OBJETO = /\uFFFC/g
const semObjeto = (t: string): string => t.replace(OBJETO, '')

/* ---------- texto puro das partes de um bloco ---------- */
function textoInline(conteudo: Inline): string {
  if (!conteudo) return ''
  if (typeof conteudo === 'string') return semObjeto(conteudo)
  if (!Array.isArray(conteudo)) return ''
  return conteudo
    .map((c: Inline) =>
      c.type === 'link'
        ? textoInline(c.content)
        : typeof c.text === 'string'
          ? semObjeto(c.text)
          : ''
    )
    .join('')
}

function celulas(bloco: Block): { conteudo: Inline; fundo?: string }[][] {
  const rows = (bloco.content as Inline)?.rows ?? []
  return rows.map((r: Inline) =>
    (r.cells ?? []).map((c: Inline) =>
      c?.type === 'tableCell'
        ? { conteudo: c.content, fundo: c.props?.backgroundColor }
        : { conteudo: c }
    )
  )
}

/** bloco "Página" fora do app: "📄 Título" (página excluída de vez: "📄 Página excluída") */
function textoDaSubpagina(b: Block): string {
  const s = situacaoDaPagina(lerIndice(), String((b.props as Inline)?.pagina ?? ''))
  return '📄 ' + (s.estado === 'excluida' ? 'Página excluída' : s.meta.titulo || 'Sem título')
}

/* ================= HTML (base do HTML e do PDF) ================= */
/** política de segurança do HTML exportado (e da janela que gera o PDF): nenhum script, nem
 *  formulário, nem quadro; estilo só o embutido; imagens embutidas (data:) ou por link */
const CSP_EXPORTADO =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:; media-src data: https: http:; base-uri 'none'; form-action 'none'"

const CSS = `
  @page { size: A4; }
  @media print { article { padding: 0; max-width: none; } }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', Inter, Arial, sans-serif; font-size: 15px; line-height: 1.6; color: ${TEXTO_EXTERNO}; }
  article { max-width: 780px; margin: 0 auto; padding: 32px 24px; }
  h1.titulo { font-size: 34px; margin: 0 0 18px; line-height: 1.2; }
  h1, h2, h3, h4 { line-height: 1.3; break-after: avoid; }
  h1 { font-size: 28px; } h2 { font-size: 22px; margin-top: 28px; } h3 { font-size: 18px; margin-top: 22px; }
  h4 { font-size: 16px; margin-top: 20px; }
  img { max-width: 100%; border-radius: 4px; }
  img, table, pre, blockquote { break-inside: avoid; }
  pre { background: #f5f5f4; padding: 12px 14px; border-radius: 6px; overflow-x: auto; font-size: 13px; }
  code { font-family: Consolas, 'Courier New', monospace; background: #f1f1ef; padding: 1px 4px; border-radius: 4px; font-size: 90%; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 12px 0; padding: 4px 14px; border-left: 3px solid #c9c9c6; color: #555; }
  blockquote[data-destaque] { border-left: none; border-radius: 6px; padding: 12px 14px; color: inherit; }
  blockquote[data-destaque] p { margin: 0; }
  hr { border: none; border-top: 1px solid #e3e2e0; margin: 18px 0; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 14px; }
  th, td { border: 1px solid #d9d9d6; padding: 6px 10px; text-align: left; vertical-align: top; }
  a { color: #1f6fd1; }
  [data-forte] a { color: inherit; }
  [data-forte] code { color: ${TEXTO_EXTERNO}; }
  p.arquivo { margin: 6px 0; }
  ul, ol { padding-left: 26px; }
  li input[type=checkbox] { margin-right: 6px; }
  [data-style-type="backgroundColor"] { padding: 0.0625em 0; -webkit-box-decoration-break: slice; box-decoration-break: slice; }
  .folga-ini { padding-left: 2.5px; margin-left: -2.5px; }
  .folga-fim { padding-right: 2.5px; margin-right: -2.5px; }
  .faixa-meio, .faixa-ponta-ini, .faixa-ponta-fim { padding: 0.0625em 0; -webkit-box-decoration-break: clone; box-decoration-break: clone; box-shadow: 2.5px 0 0 0 var(--faixa, transparent); }
  .faixa-ponta-fim { box-shadow: -2.5px 0 0 0 var(--faixa, transparent); }
  .faixa-meio.faixa-esq { box-shadow: -2.5px 0 0 0 var(--faixa, transparent), 2.5px 0 0 0 var(--faixa, transparent); }
`

async function documentoHtml(
  editor: BlockNoteEditor,
  titulo: string,
  icone: string
): Promise<string> {
  // blocos "Página" (blocoPagina.tsx) saem com link para "Título.md": no HTML, "Título.html"
  const dom = new DOMParser().parseFromString(
    await editor.blocksToHTMLLossy(editor.document),
    'text/html'
  )
  // o exportador do BlockNote põe um U+FFFC ("OBJ") em todo bloco de texto VAZIO (linha em
  // branco, título ou destaque sem texto), para o bloco não sumir ao colar em outro programa.
  // Aqui a linha vazia vira <br> (continua ocupando uma linha); U+FFFC no meio do texto
  // (página antiga com o caractere colado) é tirado
  const andar = dom.createTreeWalker(dom.body, NodeFilter.SHOW_TEXT)
  const comObjeto: Text[] = []
  for (let n = andar.nextNode(); n; n = andar.nextNode())
    if (n.nodeValue?.includes('\uFFFC')) comObjeto.push(n as Text)
  for (const t of comObjeto) {
    if (t.nodeValue === '\uFFFC' && t.parentElement?.childNodes.length === 1)
      t.replaceWith(dom.createElement('br'))
    else t.nodeValue = semObjeto(t.nodeValue ?? '')
  }
  dom.querySelectorAll('a[data-subpagina]').forEach((a) => {
    a.setAttribute('href', linkDoArquivo((a.textContent ?? '').replace(/^📄 /, ''), 'html'))
    a.removeAttribute('data-subpagina')
  })
  // bloco de arquivo (sai como <a href="cofre://anexo/...">nome</a>): fora do app esse endereço
  // não abre, e embutir o arquivo inteiro deixaria o HTML/PDF enorme. Fica "📎 nome", um por
  // linha como no app: o <a> do bloco sai solto (sem parágrafo), então vira um <p> próprio
  // (dentro de um texto, como numa legenda, fica <span>)
  dom.querySelectorAll('a[href^="cofre://anexo/"]').forEach((a) => {
    const pai = a.parentElement?.tagName ?? ''
    const dentroDeTexto = /^(P|H[1-6]|SPAN|STRONG|EM|U|S|CODE|TD|TH|FIGCAPTION|LABEL)$/.test(pai)
    const nome = dom.createElement(dentroDeTexto ? 'span' : 'p')
    nome.className = 'arquivo'
    nome.textContent = '📎 ' + (a.textContent || 'arquivo')
    a.replaceWith(nome)
  })
  // imagem que não carrega no app (cartão "Imagem indisponível", imagemIndisponivel.ts): sai
  // como texto, sem ícone quebrado no arquivo
  const indisponiveis = new Set<string>()
  editor.domElement?.querySelectorAll(`[${ATRIBUTO_INDISPONIVEL}]`).forEach((el) => {
    const id = el.closest('[data-id]')?.getAttribute('data-id')
    const url = id ? (editor.getBlock(id)?.props as { url?: unknown } | undefined)?.url : undefined
    if (typeof url === 'string' && url) indisponiveis.add(url)
  })
  dom.querySelectorAll('img').forEach((img) => {
    if (!indisponiveis.has(img.getAttribute('src') ?? '')) return
    const aviso = dom.createElement('p')
    aviso.className = 'arquivo'
    aviso.textContent = '🖼 Imagem indisponível'
    img.replaceWith(aviso)
  })
  acertarTextoNosFortes(dom.body)
  // marca-texto: cantos e folga nas pontas de cada trecho pintado, como no app (pontasDoFundo.ts)
  pontasNoHtml(dom.body)
  const corpo = dom.body.innerHTML
  const t = escHtml(titulo || 'Sem título')
  // o arquivo exportado (e a janela que gera o PDF) não roda script nenhum: só o estilo da
  // página e as imagens (do cofre já viram data:; links http/https que ainda não foram guardados)
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP_EXPORTADO}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<style>${CSS}</style>
</head>
<body>
<article>
<h1 class="titulo">${icone ? escHtml(icone) + ' ' : ''}${t}</h1>
${corpo}
</article>
</body>
</html>`
}

/* ================= TEXTO SIMPLES ================= */
function textoSimples(blocos: Block[], nivel = 0, saida: string[] = []): string[] {
  let numero = 0
  for (const b of blocos) {
    const recuo = '    '.repeat(nivel)
    numero = b.type === 'numberedListItem' ? numero + 1 : 0
    const props = b.props as Inline
    if (b.type === 'table') {
      for (const linha of celulas(b))
        saida.push(recuo + linha.map((c) => textoInline(c.conteudo)).join(' | '))
    } else if (b.type === 'divider') {
      saida.push(recuo + '-'.repeat(40))
    } else if (b.type === 'pagina') {
      saida.push(recuo + textoDaSubpagina(b))
    } else if (
      b.type === 'image' ||
      b.type === 'file' ||
      b.type === 'video' ||
      b.type === 'audio'
    ) {
      const nome = b.type === 'image' ? '' : String(props?.name ?? '')
      const legenda = [nome, String(props?.caption ?? '')].filter(Boolean).join(' — ')
      const tipo = b.type === 'image' ? 'imagem' : 'arquivo'
      saida.push(recuo + `[${tipo}${legenda ? ': ' + legenda : ''}]`)
    } else {
      const t = textoInline(b.content)
      const prefixo =
        b.type === 'bulletListItem'
          ? '• '
          : b.type === 'numberedListItem'
            ? numero + '. '
            : b.type === 'checkListItem'
              ? props?.checked
                ? '[x] '
                : '[ ] '
              : b.type === 'quote'
                ? '> '
                : b.type === 'callout'
                  ? (props?.emoji || EMOJI_PADRAO) + ' '
                  : ''
      if (b.type === 'heading' && saida.length) saida.push('')
      saida.push(recuo + prefixo + t)
      if (b.type === 'heading') saida.push(recuo + '-'.repeat(Math.min(60, Math.max(3, t.length))))
    }
    if (b.children?.length) textoSimples(b.children, nivel + 1, saida)
  }
  return saida
}

/* ================= WORD (.docx) ================= */
async function imagemParaPng(
  url: string
): Promise<{ dados: Uint8Array; w: number; h: number } | null> {
  try {
    const r = url.startsWith('cofre://')
      ? await window.api.anexoLer(url)
      : await window.api.baixarImagem(url)
    if (!r) return null
    const bmp = await createImageBitmap(new Blob([new Uint8Array(r.dados)], { type: r.tipo }))
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    canvas.getContext('2d')!.drawImage(bmp, 0, 0)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
    if (!blob) return null
    const largura = Math.min(600, bmp.width)
    return {
      dados: new Uint8Array(await blob.arrayBuffer()),
      w: largura,
      h: Math.round((bmp.height * largura) / bmp.width)
    }
  } catch {
    return null
  }
}

/** cores em vigor num trecho do .docx (sem o "#"). `forte`: em cima de um fundo forte (o texto tem
 *  que ser `cor`, até nos links); `fundo`: fundo a pôr nos parágrafos (numa caixa de destaque quem
 *  pinta é a célula) */
interface Tinta {
  cor?: string
  forte?: boolean
  fundo?: string
  /** id do bloco dono do fundo (o próprio bloco, ou o pai pintado de quem ele herda a faixa) */
  dono?: string
  /** fundo da caixa de destaque em volta (quem pinta é a célula, não os parágrafos) */
  caixa?: string
  /** tudo em negrito (primeira linha da tabela) */
  negrito?: boolean
}
const semCerquilha = (cor: string): string => cor.slice(1).toUpperCase()
const sombra = (fundo: string): IShadingAttributesProperties => ({
  type: ShadingType.CLEAR,
  color: 'auto',
  fill: fundo
})

function runs(conteudo: Inline, extra: Tinta = {}): (TextRun | ExternalHyperlink)[] {
  if (!conteudo) return []
  if (typeof conteudo === 'string')
    return [
      new TextRun({ text: semObjeto(conteudo), color: extra.cor, bold: extra.negrito || undefined })
    ]
  const saida: (TextRun | ExternalHyperlink)[] = []
  for (const c of conteudo as Inline[]) {
    if (c.type === 'link') {
      saida.push(
        new ExternalHyperlink({
          link: c.href,
          children: [
            new TextRun({
              text: textoInline(c.content),
              style: 'Hyperlink',
              bold: extra.negrito || undefined,
              color: extra.forte ? extra.cor : undefined
            })
          ]
        })
      )
      continue
    }
    const s = c.styles ?? {}
    // fundo do texto: forte (com a letra dele) ou claro (desde a 1.2, rodada 1b: por cima do fundo
    // do bloco, como no app). Num claro dentro de um forte, a letra volta à cor normal
    const marca = fundoForte(s.backgroundColor)
    const claro = marca ? undefined : fundoClaro(s.backgroundColor)
    saida.push(
      new TextRun({
        text: semObjeto(String(c.text ?? '')),
        // só quando ligado: um "false" explícito (<w:b w:val="false"/>) desligaria o negrito
        // que vem do estilo do parágrafo (os títulos são negritos pelo estilo Heading1–6)
        bold: s.bold || extra.negrito ? true : undefined,
        italics: s.italic ? true : undefined,
        strike: s.strike ? true : undefined,
        underline: s.underline ? {} : undefined,
        color: marca
          ? semCerquilha(marca.texto)
          : (s.code || claro) && extra.forte
            ? semCerquilha(TEXTO_EXTERNO) // o código e o fundo claro: letra normal
            : extra.cor,
        font: s.code ? 'Consolas' : undefined,
        shading: marca
          ? sombra(semCerquilha(marca.fundo))
          : claro
            ? sombra(semCerquilha(claro))
            : s.code
              ? sombra('F1F1EF')
              : undefined
      })
    )
  }
  return saida
}

const NIVEIS_TITULO = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6
]

/** estilos de título do .docx (tamanho em meios-pontos; espaço em twips: 20 = 1pt) */
const titulo = (
  pt: number,
  antes: number,
  depois: number,
  nivel: number
): IBaseParagraphStyleOptions => ({
  run: { size: pt * 2, bold: true, italics: false, color: 'auto' },
  paragraph: {
    spacing: { before: antes * 20, after: depois * 20 },
    keepNext: true,
    outlineLevel: nivel
  }
})
export const ESTILOS_TITULO = {
  heading1: titulo(24, 24, 8, 0),
  heading2: titulo(18, 18, 6, 1),
  heading3: titulo(14, 14, 4, 2),
  heading4: titulo(12, 12, 4, 3),
  // 5 e 6 (só em páginas antigas): do tamanho do texto, em negrito
  heading5: titulo(11.5, 10, 4, 4),
  heading6: titulo(11.5, 10, 4, 5)
}

/** tabela sem nenhuma borda visível (caixa do destaque) */
const SEM_BORDA = { style: BorderStyle.NONE, size: 0, color: 'auto' }
const TABELA_SEM_BORDAS = {
  top: SEM_BORDA,
  bottom: SEM_BORDA,
  left: SEM_BORDA,
  right: SEM_BORDA,
  insideHorizontal: SEM_BORDA,
  insideVertical: SEM_BORDA
}

/** separação entre dois blocos pintados seguidos (1.2, rodada 1b). No Word, parágrafos seguidos
 *  com fundo viram uma faixa só; no app há um respiro entre eles. Uma linha fina de 3 pt, sem
 *  texto: branca entre blocos de cima, ou da cor do pai quando os dois estão dentro de um bloco
 *  pintado (os filhos continuam na faixa do pai, como no app) */
const separacao = (fundo: string | undefined, nivel: number): Paragraph =>
  new Paragraph({
    indent: nivel > 1 ? { left: 720 * (nivel - 1) } : undefined,
    spacing: { before: 0, after: 0, line: 60, lineRule: LineRuleType.EXACT },
    shading: fundo ? sombra(fundo) : undefined,
    run: { size: 2 },
    children: []
  })

/** `herdada`: cores que vêm do bloco de cima (os filhos de um destaque usam a cor dele, e os de um
 *  bloco com fundo forte ficam no mesmo fundo, como no app). `estado.dono`: de quem é o fundo do
 *  último parágrafo escrito (undefined = sem fundo) */
async function paragrafosDocx(
  blocos: Block[],
  nivel: number,
  estado: { lista: number; dono?: string },
  herdada: Tinta = {}
): Promise<(Paragraph | Table)[]> {
  const saida: (Paragraph | Table)[] = []
  let anterior = ''
  for (const b of blocos) {
    const props = b.props as Inline
    const recuo = nivel ? { left: 720 * nivel } : undefined
    const forte = b.type === 'callout' ? undefined : fundoForte(props?.backgroundColor)
    const tinta: Tinta = forte
      ? {
          cor: semCerquilha(forte.texto),
          forte: true,
          fundo: semCerquilha(forte.fundo),
          dono: b.id
        }
      : herdada
    const { cor } = tinta
    const shading = tinta.fundo ? sombra(tinta.fundo) : undefined
    // destaque e tabela têm caixa própria: separa de qualquer fundo logo acima
    const caixa = b.type === 'callout' || b.type === 'table' || b.type === 'codeBlock'
    if (estado.dono && (caixa ? true : tinta.fundo && tinta.dono !== estado.dono))
      saida.push(separacao(herdada.fundo ?? herdada.caixa, nivel))
    estado.dono = caixa ? undefined : tinta.fundo ? tinta.dono : undefined

    if (b.type === 'numberedListItem' && anterior !== 'numberedListItem') estado.lista++ // nova lista recomeça do 1
    anterior = b.type

    switch (b.type) {
      case 'heading': {
        const n = Math.min(6, Math.max(1, Number(props?.level) || 1))
        saida.push(
          new Paragraph({
            heading: NIVEIS_TITULO[n - 1],
            shading,
            children: runs(b.content, tinta)
          })
        )
        break
      }
      case 'bulletListItem':
        saida.push(
          new Paragraph({
            bullet: { level: Math.min(nivel, 8) },
            shading,
            children: runs(b.content, tinta)
          })
        )
        break
      case 'numberedListItem':
        saida.push(
          new Paragraph({
            numbering: { reference: 'numeros', level: Math.min(nivel, 8), instance: estado.lista },
            shading,
            children: runs(b.content, tinta)
          })
        )
        break
      case 'checkListItem':
        saida.push(
          new Paragraph({
            indent: recuo,
            shading,
            children: [
              new TextRun({ text: props?.checked ? '☑ ' : '☐ ', color: cor }),
              ...runs(b.content, tinta)
            ]
          })
        )
        break
      case 'quote':
        saida.push(
          new Paragraph({
            indent: { left: 360 + 720 * nivel },
            shading,
            border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'BBBBBB', space: 8 } },
            children: runs(b.content, tinta)
          })
        )
        break
      case 'divider':
        // linha fina cinza: borda de baixo de um parágrafo vazio
        saida.push(
          new Paragraph({
            indent: recuo,
            spacing: { before: 120, after: 240 },
            shading,
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D9D9D6', space: 1 } },
            children: []
          })
        )
        break
      case 'callout': {
        // Caixa = tabela de 1 célula com o fundo (cinza claro ou a cor escolhida) e sem bordas
        // visíveis, com o destaque e os FILHOS dentro. Parágrafos separados com fundo/borda só
        // formam uma caixa contínua no Word se tiverem o mesmo recuo — e os filhos são
        // recuados; a célula mantém o fundo contínuo com qualquer recuo, lista ou tabela dentro.
        const cores = coresDoDestaque(props?.backgroundColor, props?.textColor)
        // a cor do texto do destaque vale para os filhos (como no app); a de um fundo forte em
        // volta não entra aqui (a caixa tem o próprio fundo)
        const dentroDela: Tinta = {
          cor: cores.texto ? semCerquilha(cores.texto) : herdada.forte ? undefined : herdada.cor,
          forte: cores.forte
        }
        const dentro: (Paragraph | Table)[] = [
          new Paragraph({
            children: [
              // UM espaço depois do emoji (com dois o Word marca "espaço duplo")
              new TextRun({ text: (props?.emoji || EMOJI_PADRAO) + ' ' }),
              ...runs(b.content, dentroDela)
            ]
          }),
          ...(await paragrafosDocx(b.children ?? [], 1, estado, {
            ...dentroDela,
            caixa: semCerquilha(cores.fundo)
          }))
        ]
        saida.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            indent: nivel ? { size: 720 * nivel, type: WidthType.DXA } : undefined,
            borders: TABELA_SEM_BORDAS,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    shading: sombra(semCerquilha(cores.fundo)),
                    margins: { top: 140, bottom: 140, left: 180, right: 180 },
                    children: dentro
                  })
                ]
              })
            ]
          })
        )
        // parágrafo depois da tabela: o Word junta duas tabelas vizinhas (dois destaques
        // seguidos virariam uma caixa só)
        saida.push(new Paragraph({ spacing: { before: 0, after: 0 }, children: [] }))
        estado.dono = undefined
        continue // os filhos já estão dentro da caixa
      }
      case 'codeBlock':
        for (const linha of textoInline(b.content).split('\n')) {
          saida.push(
            new Paragraph({
              indent: recuo,
              shading: sombra('F5F5F4'),
              spacing: { before: 0, after: 0 },
              children: [new TextRun({ text: linha || ' ', font: 'Consolas', size: 19 })]
            })
          )
        }
        saida.push(new Paragraph({ children: [] }))
        break
      case 'table': {
        const linhas = celulas(b)
        if (linhas.length) {
          saida.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: linhas.map(
                (linha, i) =>
                  new TableRow({
                    tableHeader: i === 0,
                    children: linha.map((cel) => {
                      const c = fundoForte(cel.fundo)
                      // célula com fundo forte, ou tabela dentro de um bloco com fundo forte
                      const t: Tinta = c
                        ? { cor: semCerquilha(c.texto), forte: true, fundo: semCerquilha(c.fundo) }
                        : tinta.forte
                          ? tinta
                          : {}
                      return new TableCell({
                        shading: t.fundo ? sombra(t.fundo) : undefined,
                        children: [
                          // a primeira linha em negrito, com os fundos e cores de cada trecho
                          new Paragraph({
                            children: runs(cel.conteudo, { ...t, negrito: i === 0 })
                          })
                        ]
                      })
                    })
                  })
              )
            })
          )
          saida.push(new Paragraph({ children: [] }))
        }
        break
      }
      case 'image': {
        const img = props?.url ? await imagemParaPng(String(props.url)) : null
        if (img) {
          saida.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new ImageRun({
                  type: 'png',
                  data: img.dados,
                  transformation: { width: img.w, height: img.h }
                })
              ]
            })
          )
        }
        if (props?.caption) {
          saida.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              shading,
              children: [
                new TextRun({ text: String(props.caption), italics: true, size: 18, color: cor })
              ]
            })
          )
        }
        break
      }
      case 'pagina':
        // "📄 Título" sublinhado, como o link no app
        saida.push(
          new Paragraph({
            indent: recuo,
            shading,
            children: [new TextRun({ text: textoDaSubpagina(b), underline: {}, color: cor })]
          })
        )
        break
      case 'file':
      case 'video':
      case 'audio':
        saida.push(
          new Paragraph({
            indent: recuo,
            shading,
            children: [
              new TextRun({
                text: `[arquivo: ${props?.name || props?.url || ''}]`,
                italics: true,
                color: cor
              })
            ]
          })
        )
        break
      default:
        saida.push(new Paragraph({ indent: recuo, shading, children: runs(b.content, tinta) }))
    }

    if (b.children?.length)
      saida.push(...(await paragrafosDocx(b.children, nivel + 1, estado, tinta)))
  }
  return saida
}

async function documentoDocx(
  editor: BlockNoteEditor,
  titulo: string,
  icone: string
): Promise<Uint8Array> {
  const corpo = await paragrafosDocx(editor.document, 0, { lista: 0 })
  const doc = new Document({
    creator: 'Meu Caderno',
    title: titulo || 'Sem título',
    styles: {
      default: {
        document: { run: { font: 'Calibri', size: 23 } },
        // títulos parecidos com os do app (negrito, cor do texto, tamanhos proporcionais),
        // em vez do azul padrão do Word. Continuam sendo os estilos de título de verdade
        // (Heading1–4): Painel de Navegação e Sumário funcionam.
        ...ESTILOS_TITULO
      }
    },
    numbering: {
      config: [
        {
          reference: 'numeros',
          levels: Array.from({ length: 9 }, (_, n) => ({
            level: n,
            format: LevelFormat.DECIMAL,
            text: `%${n + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (n + 1), hanging: 360 } } }
          }))
        }
      ]
    },
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            children: [new TextRun({ text: (icone ? icone + ' ' : '') + (titulo || 'Sem título') })]
          }),
          ...corpo
        ]
      }
    ]
  })
  const blob = await Packer.toBlob(doc)
  return new Uint8Array(await blob.arrayBuffer())
}

/* ================= MARKDOWN ================= */
/** o BlockNote escreve o divisor como "***"; no arquivo ele sai como "---" (como no Notion).
 *  Só troca a linha que é só "***" fora de bloco de código (um texto "***" sai escapado: \*\*\*). */
function divisoresComTracos(md: string): string {
  let cerca: string | null = null // ``` ou ~~~ do bloco de código aberto
  return md
    .split('\n')
    .map((linha) => {
      const f = /^\s*(`{3,}|~{3,})/.exec(linha)
      if (f) {
        if (!cerca) cerca = f[1]
        else if (f[1].startsWith(cerca)) cerca = null
        return linha
      }
      return !cerca && /^\s*\*\*\*\s*$/.test(linha) ? linha.replace('***', '---') : linha
    })
    .join('\n')
}

/* ================= ponto de entrada ================= */
export async function exportarPagina(
  editor: BlockNoteEditor,
  meta: { titulo: string; icone: string },
  formato: Formato
): Promise<string | null> {
  const titulo = meta.titulo || 'Sem título'
  let conteudo: string | Uint8Array

  if (formato === 'pdf' || formato === 'html')
    conteudo = await documentoHtml(editor, titulo, meta.icone)
  else if (formato === 'md')
    // o Markdown do BlockNote já sai sem U+FFFC; semObjeto garante (título e páginas antigas)
    conteudo = semObjeto(
      `# ${titulo}\n\n` + divisoresComTracos(await editor.blocksToMarkdownLossy(editor.document))
    )
  else if (formato === 'txt')
    conteudo = [
      titulo,
      '='.repeat(Math.min(60, titulo.length)),
      '',
      ...textoSimples(editor.document)
    ].join('\r\n')
  else conteudo = await documentoDocx(editor, titulo, meta.icone)

  return window.api.exportarSalvar(titulo, formato, conteudo)
}
