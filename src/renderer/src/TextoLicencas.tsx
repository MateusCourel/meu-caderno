import { useMemo } from 'react'
import type { ReactNode } from 'react'

/* =========================================================
   LICENÇAS DE TERCEIROS formatadas (Configurações › Sobre e suporte)
   O AVISOS-DE-TERCEIROS.md é Markdown simples: títulos (#, ##, ###), parágrafos, uma tabela
   (o resumo) e blocos ``` com o texto de cada licença. Aqui ele vira elementos do React,
   montados um a um: nenhum HTML do arquivo vai para a tela (nada de innerHTML), e os links só
   viram link se forem https (abrem pelo caminho seguro de links, target="_blank").
   ========================================================= */

type Parte =
  | { tipo: 'titulo'; nivel: number; texto: string }
  | { tipo: 'paragrafo'; texto: string }
  | { tipo: 'tabela'; cabecalho: string[]; linhas: string[][] }
  | { tipo: 'bloco'; texto: string }

const celulas = (linha: string): string[] =>
  linha
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())

/** separa o Markdown em partes (títulos, parágrafos, tabelas e blocos de texto) */
function lerMarkdown(texto: string): Parte[] {
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n')
  const partes: Parte[] = []
  let paragrafo: string[] = []
  const fecharParagrafo = (): void => {
    if (paragrafo.length) partes.push({ tipo: 'paragrafo', texto: paragrafo.join(' ') })
    paragrafo = []
  }
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    if (/^\s*```/.test(l)) {
      fecharParagrafo()
      const bloco: string[] = []
      for (i++; i < linhas.length && !/^\s*```\s*$/.test(linhas[i]); i++) bloco.push(linhas[i])
      partes.push({ tipo: 'bloco', texto: bloco.join('\n') })
      continue
    }
    const t = /^(#{1,6})\s+(.*)$/.exec(l)
    if (t) {
      fecharParagrafo()
      partes.push({ tipo: 'titulo', nivel: t[1].length, texto: t[2].trim() })
      continue
    }
    if (/^\s*\|/.test(l)) {
      fecharParagrafo()
      const grupo: string[] = []
      for (; i < linhas.length && /^\s*\|/.test(linhas[i]); i++) grupo.push(linhas[i])
      i--
      const separador = (x: string): boolean => /^\s*\|?\s*:?-{3,}/.test(x)
      const [cab, ...resto] = grupo
      partes.push({
        tipo: 'tabela',
        cabecalho: celulas(cab),
        linhas: resto.filter((x) => !separador(x)).map(celulas)
      })
      continue
    }
    if (!l.trim()) fecharParagrafo()
    else paragrafo.push(l.trim())
  }
  fecharParagrafo()
  return partes
}

/** **negrito**, `código` e <https://link> dentro de um texto */
function emLinha(texto: string): ReactNode[] {
  const r: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|<https?:\/\/[^>\s]+>)/g
  let ultimo = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(texto))) {
    if (m.index > ultimo) r.push(texto.slice(ultimo, m.index))
    const x = m[0]
    if (x.startsWith('**')) r.push(<strong key={r.length}>{x.slice(2, -2)}</strong>)
    else if (x.startsWith('`')) r.push(<code key={r.length}>{x.slice(1, -1)}</code>)
    else {
      const url = x.slice(1, -1)
      r.push(
        url.startsWith('https://') ? (
          <a key={r.length} href={url} target="_blank" rel="noreferrer">
            {url}
          </a>
        ) : (
          url
        )
      )
    }
    ultimo = m.index + x.length
  }
  if (ultimo < texto.length) r.push(texto.slice(ultimo))
  return r
}

export default function TextoLicencas({ texto }: { texto: string }): React.JSX.Element {
  const partes = useMemo(() => lerMarkdown(texto), [texto])
  return (
    <div
      className="lic-corpo"
      tabIndex={0}
      role="document"
      aria-label="Avisos de terceiros"
      data-foco-inicial
    >
      {partes.map((p, n) => {
        if (p.tipo === 'titulo')
          return p.nivel <= 2 ? (
            <h3 key={n} className={'lic-h' + p.nivel}>
              {emLinha(p.texto)}
            </h3>
          ) : (
            <h4 key={n} className="lic-h3">
              {emLinha(p.texto)}
            </h4>
          )
        if (p.tipo === 'paragrafo') return <p key={n}>{emLinha(p.texto)}</p>
        if (p.tipo === 'bloco')
          return (
            <pre key={n} className="lic-texto">
              {p.texto}
            </pre>
          )
        return (
          <table key={n} className="lic-tabela">
            <thead>
              <tr>
                {p.cabecalho.map((c, k) => (
                  <th key={k} scope="col">
                    {emLinha(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.linhas.map((l, k) => (
                <tr key={k}>
                  {l.map((c, j) => (
                    <td key={j}>{emLinha(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )
      })}
    </div>
  )
}
