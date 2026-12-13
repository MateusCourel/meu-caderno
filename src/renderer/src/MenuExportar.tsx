import { useEffect, useRef, useState } from 'react'
import type { BlockNoteEditor } from '@blocknote/core'
import type { Formato } from './exportar'
import { avisar, TEMPO_ERRO, TEMPO_MOVIDO } from './moverBlocos'

const FORMATOS: { id: Formato; icone: string; nome: string; desc: string }[] = [
  { id: 'pdf', icone: '📕', nome: 'PDF', desc: 'Para imprimir ou enviar' },
  { id: 'docx', icone: '📘', nome: 'Word (.docx)', desc: 'Para editar no Word ou Google Docs' },
  {
    id: 'md',
    icone: '📝',
    nome: 'Markdown (.md)',
    desc: 'Obsidian, GitHub, VS Code (imagens numa pasta ao lado)'
  },
  {
    id: 'html',
    icone: '🌐',
    nome: 'HTML (.html)',
    desc: 'Página web num arquivo só, com as imagens'
  },
  { id: 'txt', icone: '📄', nome: 'Texto (.txt)', desc: 'Só o texto, sem formatação' }
]

interface Props {
  editor: BlockNoteEditor<any, any, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  titulo: string
  icone: string
}

export default function MenuExportar({ editor, titulo, icone }: Props): React.JSX.Element {
  const [aberto, setAberto] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent): void => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])

  // o resultado ("✓ Exportado!" ou o erro) vai para o aviso do canto, como os outros avisos:
  // some sozinho (o tempo para com o mouse em cima), tem o × e não fica preso a este menu
  const exportar = async (f: Formato): Promise<void> => {
    setAberto(false)
    setOcupado('Exportando…')
    try {
      // exportar.ts (com o gerador de Word) só é carregado na primeira exportação: não pesa na
      // abertura do app
      const { exportarPagina } = await import('./exportar')
      const caminho = await exportarPagina(editor, { titulo, icone }, f)
      if (caminho) avisar({ tipo: 'ok', texto: '✓ Exportado!', exportado: caminho }, TEMPO_MOVIDO)
    } catch (e) {
      const erro = (e as Error).message.replace(
        /^Error invoking remote method '[^']+': (Error: )?/,
        ''
      )
      avisar({ tipo: 'erro', texto: '⚠ ' + erro }, TEMPO_ERRO)
    } finally {
      setOcupado('')
    }
  }

  return (
    <div className="menu-exportar" ref={caixa}>
      <button
        className="botao-ia"
        disabled={!!ocupado}
        onClick={() => setAberto(!aberto)}
        title="Exportar esta página"
      >
        {ocupado || (
          <>
            <span aria-hidden="true">⬇</span> Exportar
          </>
        )}
      </button>

      {aberto && (
        <div className="popover-exportar">
          {FORMATOS.map((f) => (
            <button key={f.id} onClick={() => exportar(f.id)}>
              <span className="fmt-icone">{f.icone}</span>
              <span>
                <b>{f.nome}</b>
                <small>{f.desc}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
