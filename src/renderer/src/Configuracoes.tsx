import { useEffect, useState } from 'react'
import { tamanhoLegivel } from './util'
import { importarNotion } from './importarNotion'
import type { AlterarIndice } from './importarNotion'
import { SecaoIA } from './Assistente'
import { esquecerMover } from './moverBlocos'

interface Props {
  tema: Tema
  onTema: (t: Tema) => void
  salvarTudo: () => Promise<void>
  alterarIndice: AlterarIndice
  onFechar: () => void
}

const dataHora = (ts?: number): string => (ts ? new Date(ts).toLocaleString('pt-BR') : 'nunca')

export default function Configuracoes({ tema, onTema, salvarTudo, alterarIndice, onFechar }: Props) {
  const [info, setInfo] = useState<InfoCofre | null>(null)
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const atualizar = async (): Promise<void> => setInfo(await window.api.info())
  useEffect(() => {
    void atualizar()
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onFechar()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onFechar])

  const tarefa = async (f: () => Promise<void>): Promise<void> => {
    setOcupado(true)
    try {
      await f()
    } catch (e) {
      setMsg('⚠ ' + (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setOcupado(false)
      void atualizar()
    }
  }

  const backupAgora = (): Promise<void> =>
    tarefa(async () => {
      setMsg('Fazendo backup…')
      await salvarTudo()
      const r = await window.api.backupAgora()
      setMsg(`✓ Backup feito: ${r.arquivo} (${tamanhoLegivel(r.tamanho)}${r.novosAnexos ? `, +${r.novosAnexos} anexo(s)` : ''})`)
    })

  const restaurar = (): Promise<void> =>
    tarefa(async () => {
      if (!confirm('Restaurar um backup substitui as páginas atuais.\nAntes disso, o estado atual é guardado num backup novo.\n\nContinuar?')) return
      esquecerMover() // nada de colar no caderno restaurado blocos recortados antes
      await salvarTudo()
      if (await window.api.restaurarBackup()) location.reload()
    })

  const trocarCofre = (): Promise<void> =>
    tarefa(async () => {
      if (!confirm('Escolha a pasta do cofre.\n\n• Pasta vazia = começa um caderno novo.\n• Para levar suas páginas junto, copie antes o conteúdo da pasta atual para lá.\n\nContinuar?')) return
      esquecerMover() // nada de colar no cofre novo blocos recortados neste
      await salvarTudo()
      if (await window.api.escolherCofre()) location.reload()
    })

  const importar = (): Promise<void> =>
    tarefa(async () => {
      await salvarTudo()
      const n = await importarNotion(setMsg, alterarIndice)
      if (n === 0) {
        setMsg('')
        return
      }
      setMsg('Salvando…')
      await salvarTudo() // grava já o índice da memória (com as páginas importadas)
      setMsg(`✓ ${n} página(s) importada(s)! Elas já estão na barra lateral.`)
    })

  if (!info) return null
  const b = info.backup

  return (
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="modal">
        <div className="modal-topo">
          <h2>Configurações</h2>
          <button className="fechar" onClick={onFechar}>
            ✕
          </button>
        </div>
        {msg && <p className="mensagem">{msg}</p>}

        <section>
          <h3>Aparência</h3>
          <div className="segmentado">
            {(['sistema', 'claro', 'escuro'] as Tema[]).map((t) => (
              <button key={t} className={tema === t ? 'sel' : ''} onClick={() => onTema(t)}>
                {t === 'sistema' ? '💻 Sistema' : t === 'claro' ? '☀️ Claro' : '🌙 Escuro'}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Cofre (onde ficam suas páginas)</h3>
          <div className="caminho">{info.cofre}</div>
          <div className="botoes">
            <button className="botao" onClick={() => window.api.abrirCofre()}>
              Abrir pasta
            </button>
            <button className="botao" disabled={ocupado} onClick={trocarCofre}>
              Trocar pasta…
            </button>
          </div>
          <p className="sutil">{info.portatil ? 'Versão portátil: o cofre fica ao lado do .exe.' : 'Versão instalada.'}</p>
        </section>

        <SecaoIA />
        
        <section>
          <h3>Importar do Notion</h3>
          <p className="sutil">
            No Notion: <b>Configurações → Exportar todo o conteúdo do espaço de trabalho</b> (ou ⋯ → Exportar numa
            página), formato <b>Markdown &amp; CSV</b>, com <b>subpáginas</b> e <b>pastas para subpáginas</b> ativadas.
            Depois escolha o <b>.zip</b> aqui. Suas páginas atuais não são alteradas.
          </p>
          <div className="botoes">
            <button className="botao primario" disabled={ocupado} onClick={importar}>
              Importar .zip do Notion…
            </button>
          </div>
        </section>

        <section>
          <h3>Backup</h3>
          <label className="check">
            <input
              type="checkbox"
              checked={b.ativo}
              onChange={async (e) => {
                await window.api.definirBackupAtivo(e.target.checked)
                void atualizar()
              }}
            />
            Backup automático (a cada 30 min, se algo mudou, e ao fechar o app)
          </label>
          <div className="caminho">{b.pasta}</div>
          <div className="botoes">
            <button className="botao" onClick={() => window.api.abrirPastaBackup()}>
              Abrir pasta
            </button>
            <button
              className="botao"
              disabled={ocupado}
              onClick={() => tarefa(async () => void (await window.api.escolherPastaBackup()))}
            >
              Trocar pasta…
            </button>
          </div>
          <p className="sutil">
            Último backup: {dataHora(b.ultimo)}
            {b.erro && <span className="erro"> — último erro: {b.erro}</span>}
          </p>
          <div className="botoes">
            <button className="botao primario" disabled={ocupado} onClick={backupAgora}>
              Fazer backup agora
            </button>
            <button className="botao" disabled={ocupado} onClick={restaurar}>
              Restaurar backup…
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}