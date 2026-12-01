import { useEffect, useRef, useState } from 'react'
import type { BlockNoteEditor } from '@blocknote/core'
import { exportarPagina } from './exportar'
import type { Formato } from './exportar'

const FORMATOS: { id: Formato; icone: string; nome: string; desc: string }[] = [
  { id: 'pdf', icone: '📕', nome: 'PDF', desc: 'Para imprimir ou enviar' },
  { id: 'docx', icone: '📘', nome: 'Word (.docx)', desc: 'Para editar no Word ou Google Docs' },
  { id: 'md', icone: '📝', nome: 'Markdown (.md)', desc: 'Obsidian, GitHub, VS Code (imagens numa pasta ao lado)' },
  { id: 'html', icone: '🌐', nome: 'HTML (.html)', desc: 'Página web num arquivo só, com as imagens' },
  { id: 'txt', icone: '📄', nome: 'Texto (.txt)', desc: 'Só o texto, sem formatação' }
]

interface Props {
  editor: BlockNoteEditor<any, any, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  titulo: string
  icone: string
}

export default function MenuExportar({ editor, titulo, icone }: Props) {
  const [aberto, setAberto] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [salvo, setSalvo] = useState('')
  const [erro, setErro] = useState('')
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto && !salvo && !erro) return
    const fora = (e: MouseEvent): void => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) {
        setAberto(false)
        setSalvo('')
        setErro('')
      }
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto, salvo, erro])

  const exportar = async (f: Formato): Promise<void> => {
    setAberto(false)
    setErro('')
    setSalvo('')
    setOcupado('Exportando…')
    try {
      const caminho = await exportarPagina(editor, { titulo, icone }, f)
      if (caminho) setSalvo(caminho)
    } catch (e) {
      setErro((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setOcupado('')
    }
  }

  return (
    <div className="menu-exportar" ref={caixa}>
      <button className="botao-ia" disabled={!!ocupado} onClick={() => setAberto(!aberto)} title="Exportar esta página">
        {ocupado || '⬇ Exportar'}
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

      {salvo && (
        <div className="popover-exportar aviso-salvo">
          <p>✓ Exportado!</p>
          <p className="caminho">{salvo}</p>
          <div className="botoes">
            <button className="botao primario" onClick={() => window.api.exportarAbrir(salvo)}>
              Abrir
            </button>
            <button className="botao" onClick={() => window.api.exportarMostrar(salvo)}>
              Mostrar na pasta
            </button>
          </div>
        </div>
      )}

      {erro && (
        <div className="popover-exportar aviso-salvo">
          <p className="erro">⚠ {erro}</p>
        </div>
      )}
    </div>
  )
}