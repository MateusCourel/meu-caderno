import type { Block, BlockNoteEditor } from '@blocknote/core'
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx'

export type Formato = 'pdf' | 'docx' | 'md' | 'html' | 'txt'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Inline = any

const escHtml = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/* ---------- texto puro das partes de um bloco ---------- */
function textoInline(conteudo: Inline): string {
  if (!conteudo) return ''
  if (typeof conteudo === 'string') return conteudo
  if (!Array.isArray(conteudo)) return ''
  return conteudo
    .map((c: Inline) => (c.type === 'link' ? textoInline(c.content) : typeof c.text === 'string' ? c.text : ''))
    .join('')
}

function celulas(bloco: Block): Inline[][] {
  const rows = (bloco.content as Inline)?.rows ?? []
  return rows.map((r: Inline) => (r.cells ?? []).map((c: Inline) => (c?.type === 'tableCell' ? c.content : c)))
}

/* ================= HTML (base do HTML e do PDF) ================= */
const CSS = `
  @page { size: A4; }
  @media print { article { padding: 0; max-width: none; } }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', Inter, Arial, sans-serif; font-size: 15px; line-height: 1.6; color: #2b2b2b; }
  article { max-width: 780px; margin: 0 auto; padding: 32px 24px; }
  h1.titulo { font-size: 34px; margin: 0 0 18px; line-height: 1.2; }
  h1, h2, h3 { line-height: 1.3; break-after: avoid; }
  h1 { font-size: 28px; } h2 { font-size: 22px; margin-top: 28px; } h3 { font-size: 18px; margin-top: 22px; }
  img { max-width: 100%; border-radius: 4px; }
  img, table, pre, blockquote { break-inside: avoid; }
  pre { background: #f5f5f4; padding: 12px 14px; border-radius: 6px; overflow-x: auto; font-size: 13px; }
  code { font-family: Consolas, 'Courier New', monospace; background: #f1f1ef; padding: 1px 4px; border-radius: 4px; font-size: 90%; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 12px 0; padding: 4px 14px; border-left: 3px solid #c9c9c6; color: #555; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 14px; }
  th, td { border: 1px solid #d9d9d6; padding: 6px 10px; text-align: left; vertical-align: top; }
  a { color: #1f6fd1; }
  ul, ol { padding-left: 26px; }
  li input[type=checkbox] { margin-right: 6px; }
`

async function documentoHtml(editor: BlockNoteEditor, titulo: string, icone: string): Promise<string> {
  const corpo = await editor.blocksToHTMLLossy(editor.document)
  const t = escHtml(titulo || 'Sem título')
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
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
      for (const linha of celulas(b)) saida.push(recuo + linha.map(textoInline).join(' | '))
    } else if (b.type === 'image' || b.type === 'file' || b.type === 'video' || b.type === 'audio') {
      saida.push(recuo + `[${b.type === 'image' ? 'imagem' : 'arquivo'}${props?.caption ? ': ' + props.caption : ''}]`)
    } else {
      const t = textoInline(b.content)
      const prefixo =
        b.type === 'bulletListItem'
          ? '• '
          : b.type === 'numberedListItem'
            ? numero + '. '
            : b.type === 'checkListItem'
              ? (props?.checked ? '[x] ' : '[ ] ')
              : b.type === 'quote'
                ? '> '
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
async function imagemParaPng(url: string): Promise<{ dados: Uint8Array; w: number; h: number } | null> {
  try {
    const r = url.startsWith('cofre://') ? await window.api.anexoLer(url) : await window.api.baixarImagem(url)
    if (!r) return null
    const bmp = await createImageBitmap(new Blob([new Uint8Array(r.dados)], { type: r.tipo }))
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    canvas.getContext('2d')!.drawImage(bmp, 0, 0)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
    if (!blob) return null
    const largura = Math.min(600, bmp.width)
    return { dados: new Uint8Array(await blob.arrayBuffer()), w: largura, h: Math.round((bmp.height * largura) / bmp.width) }
  } catch {
    return null
  }
}

function runs(conteudo: Inline, extra: { code?: boolean } = {}): (TextRun | ExternalHyperlink)[] {
  if (!conteudo) return []
  if (typeof conteudo === 'string') return [new TextRun({ text: conteudo })]
  const saida: (TextRun | ExternalHyperlink)[] = []
  for (const c of conteudo as Inline[]) {
    if (c.type === 'link') {
      saida.push(
        new ExternalHyperlink({
          link: c.href,
          children: [new TextRun({ text: textoInline(c.content), style: 'Hyperlink' })]
        })
      )
      continue
    }
    const s = c.styles ?? {}
    const codigo = s.code || extra.code
    saida.push(
      new TextRun({
        text: String(c.text ?? ''),
        bold: !!s.bold,
        italics: !!s.italic,
        strike: !!s.strike,
        underline: s.underline ? {} : undefined,
        font: codigo ? 'Consolas' : undefined,
        shading: s.code ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F1EF' } : undefined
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

async function paragrafosDocx(blocos: Block[], nivel: number, estado: { lista: number }): Promise<(Paragraph | Table)[]> {
  const saida: (Paragraph | Table)[] = []
  let anterior = ''
  for (const b of blocos) {
    const props = b.props as Inline
    const recuo = nivel ? { left: 720 * nivel } : undefined

    if (b.type === 'numberedListItem' && anterior !== 'numberedListItem') estado.lista++ // nova lista recomeça do 1
    anterior = b.type

    switch (b.type) {
      case 'heading': {
        const n = Math.min(6, Math.max(1, Number(props?.level) || 1))
        saida.push(new Paragraph({ heading: NIVEIS_TITULO[n - 1], children: runs(b.content) }))
        break
      }
      case 'bulletListItem':
        saida.push(new Paragraph({ bullet: { level: Math.min(nivel, 8) }, children: runs(b.content) }))
        break
      case 'numberedListItem':
        saida.push(
          new Paragraph({
            numbering: { reference: 'numeros', level: Math.min(nivel, 8), instance: estado.lista },
            children: runs(b.content)
          })
        )
        break
      case 'checkListItem':
        saida.push(
          new Paragraph({
            indent: recuo,
            children: [new TextRun({ text: props?.checked ? '☑ ' : '☐ ' }), ...runs(b.content)]
          })
        )
        break
      case 'quote':
        saida.push(
          new Paragraph({
            indent: { left: 360 + 720 * nivel },
            border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'BBBBBB', space: 8 } },
            children: runs(b.content)
          })
        )
        break
      case 'codeBlock':
        for (const linha of textoInline(b.content).split('\n')) {
          saida.push(
            new Paragraph({
              indent: recuo,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F5F5F4' },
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
                    children: linha.map(
                      (cel) =>
                        new TableCell({
                          children: [new Paragraph({ children: i === 0 ? [new TextRun({ text: textoInline(cel), bold: true })] : runs(cel) })]
                        })
                    )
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
              children: [new ImageRun({ type: 'png', data: img.dados, transformation: { width: img.w, height: img.h } })]
            })
          )
        }
        if (props?.caption) {
          saida.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ text: String(props.caption), italics: true, size: 18 })]
            })
          )
        }
        break
      }
      case 'file':
      case 'video':
      case 'audio':
        saida.push(new Paragraph({ indent: recuo, children: [new TextRun({ text: `[arquivo: ${props?.name || props?.url || ''}]`, italics: true })] }))
        break
      default:
        saida.push(new Paragraph({ indent: recuo, children: runs(b.content) }))
    }

    if (b.children?.length) saida.push(...(await paragrafosDocx(b.children, nivel + 1, estado)))
  }
  return saida
}

async function documentoDocx(editor: BlockNoteEditor, titulo: string, icone: string): Promise<Uint8Array> {
  const corpo = await paragrafosDocx(editor.document, 0, { lista: 0 })
  const doc = new Document({
    creator: 'Meu Caderno',
    title: titulo || 'Sem título',
    styles: { default: { document: { run: { font: 'Calibri', size: 23 } } } },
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
          new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: (icone ? icone + ' ' : '') + (titulo || 'Sem título') })] }),
          ...corpo
        ]
      }
    ]
  })
  const blob = await Packer.toBlob(doc)
  return new Uint8Array(await blob.arrayBuffer())
}

/* ================= ponto de entrada ================= */
export async function exportarPagina(
  editor: BlockNoteEditor,
  meta: { titulo: string; icone: string },
  formato: Formato
): Promise<string | null> {
  const titulo = meta.titulo || 'Sem título'
  let conteudo: string | Uint8Array

  if (formato === 'pdf' || formato === 'html') conteudo = await documentoHtml(editor, titulo, meta.icone)
  else if (formato === 'md') conteudo = `# ${titulo}\n\n` + (await editor.blocksToMarkdownLossy(editor.document))
  else if (formato === 'txt') conteudo = [titulo, '='.repeat(Math.min(60, titulo.length)), '', ...textoSimples(editor.document)].join('\r\n')
  else conteudo = await documentoDocx(editor, titulo, meta.icone)

  return window.api.exportarSalvar(titulo, formato, conteudo)
}