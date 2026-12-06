import { tratar } from './seguranca'
import { promises as fs } from 'fs'
import { join } from 'path'

/* =========================================================
   BUSCA: devolve o texto puro de todas as páginas (a interface guarda e pesquisa)
   ========================================================= */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function textoDosBlocos(blocos: any[]): string {
  const partes: string[] = []
  const inline = (c: any): void => {
    if (!c) return
    if (typeof c === 'string') partes.push(c)
    else if (Array.isArray(c)) {
      for (const x of c) {
        if (x?.type === 'link') inline(x.content)
        else if (typeof x?.text === 'string') partes.push(x.text)
      }
    } else if (c.type === 'tableContent') {
      for (const r of c.rows ?? [])
        for (const cel of r.cells ?? []) inline(cel?.type === 'tableCell' ? cel.content : cel)
    }
  }
  const percorrer = (bs: any[]): void => {
    for (const b of bs ?? []) {
      inline(b?.content)
      if (b?.props?.caption) partes.push(String(b.props.caption))
      if (b?.type === 'file' && b?.props?.name) partes.push(String(b.props.name)) // nome do arquivo anexado
      percorrer(b?.children)
      partes.push('\n')
    }
  }
  percorrer(blocos)
  return partes
    .join(' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

export function registrarBusca(dirPaginas: () => string): void {
  tratar('busca:textos', async () => {
    const r: Record<string, string> = {}
    for (const f of await fs.readdir(dirPaginas())) {
      if (!f.endsWith('.json')) continue
      try {
        const j = JSON.parse(await fs.readFile(join(dirPaginas(), f), 'utf8'))
        r[f.slice(0, -5)] = textoDosBlocos(j.blocos ?? [])
      } catch {
        /* página corrompida: ignora */
      }
    }
    return r
  })
}
