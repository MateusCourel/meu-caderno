import { useEffect, useState } from 'react'
import Painel from './Painel'
import { comecarMedicao, pararMedicao, terminarAgora, type ResultadoTela } from './medirDesempenho'

/* =========================================================
   "MEDIR DESEMPENHO" (1.2, rodada 2): Ctrl+K e Configurações › Sobre e suporte
   1. explicação + "Começar" (janela com foco preso, como as outras)
   2. medindo: a janela some e fica só um aviso pequeno embaixo (role="status", sem pegar o foco)
      com o tempo que falta e "Parar agora": a pessoa usa o app normalmente
   3. resumo: o texto exato (montado no processo principal, main/desempenho.ts), "Copiar" e
      "Fechar". Copiar só quando a pessoa clica; o que vai é o texto mostrado
   Sem conteúdo nem títulos de páginas, nada gravado no cofre, nada enviado pela internet.
   ========================================================= */

const SEGUNDOS = 20

type Fase = { tipo: 'intro' } | { tipo: 'medindo'; fim: number } | { tipo: 'resumo'; texto: string }

export default function PainelDesempenho({
  onFechar,
  aoComecar
}: {
  onFechar: () => void
  /** a medição começou: quem abriu fecha o que estiver por cima (Configurações) */
  aoComecar: () => void
}): React.JSX.Element {
  const [fase, setFase] = useState<Fase>({ tipo: 'intro' })
  const [agora, setAgora] = useState(() => Date.now())
  const [erro, setErro] = useState('')
  const [copiando, setCopiando] = useState(false)
  const [copiado, setCopiado] = useState<'' | 'ok' | 'erro'>('')

  // fechar a janela no meio (ou o componente sair) cancela a medição
  useEffect(() => () => pararMedicao(), [])

  const medindo = fase.tipo === 'medindo'
  useEffect(() => {
    if (!medindo) return
    const t = setInterval(() => setAgora(Date.now()), 250)
    return () => clearInterval(t)
  }, [medindo])

  const comecar = async (): Promise<void> => {
    setErro('')
    try {
      await window.api.desempenhoComecar()
    } catch {
      setErro('Não foi possível começar a medição. Tente de novo.')
      return
    }
    const fim = Date.now() + SEGUNDOS * 1000
    setAgora(Date.now())
    setFase({ tipo: 'medindo', fim })
    aoComecar()
    await comecarMedicao(SEGUNDOS, (r: ResultadoTela) => {
      void window.api
        .desempenhoTexto(r)
        .then((texto) => setFase({ tipo: 'resumo', texto }))
        .catch(() => {
          setErro('Não foi possível montar o resumo. Tente de novo.')
          setFase({ tipo: 'intro' })
        })
    })
  }

  const copiar = async (): Promise<void> => {
    setCopiando(true)
    try {
      setCopiado((await window.api.desempenhoCopiar()) ? 'ok' : 'erro')
    } catch {
      setCopiado('erro')
    } finally {
      setCopiando(false)
    }
  }

  if (fase.tipo === 'medindo') {
    const falta = Math.max(0, Math.ceil((fase.fim - agora) / 1000))
    return (
      <div className="aviso-desempenho" role="status">
        <span className="aviso-texto">
          Medindo o desempenho… {falta} s. Use o app normalmente: digite, ande com as setas, troque
          de página e role.
        </span>
        <button type="button" onClick={terminarAgora}>
          Parar agora
        </button>
      </div>
    )
  }

  if (fase.tipo === 'resumo')
    return (
      <Painel
        titulo="Resultado da medição"
        className="painel-desempenho"
        onFechar={onFechar}
        rodape={
          <>
            <button type="button" className="botao" onClick={onFechar}>
              Fechar
            </button>
            <button
              type="button"
              className="botao primario"
              data-foco-inicial
              disabled={copiando}
              onClick={() => void copiar()}
            >
              Copiar
            </button>
          </>
        }
      >
        <p className="sutil">
          Este é exatamente o texto que vai para a área de transferência quando você clicar em
          Copiar. Só tem números: nada do texto nem dos títulos das suas páginas.
        </p>
        <textarea className="texto-leitura" readOnly value={fase.texto} spellCheck={false} />
        <p className={'sutil' + (copiado === 'erro' ? ' erro' : '')} role="status">
          {copiado === 'ok'
            ? '✓ Copiado. Cole na mensagem de suporte ou na issue do GitHub.'
            : copiado === 'erro'
              ? '⚠ Não foi possível copiar. Tente de novo.'
              : ''}
        </p>
      </Painel>
    )

  return (
    <Painel
      titulo="Medir desempenho"
      className="painel-desempenho"
      onFechar={onFechar}
      rodape={
        <>
          <button type="button" className="botao" onClick={onFechar}>
            Cancelar
          </button>
          <button
            type="button"
            className="botao primario"
            data-foco-inicial
            onClick={() => void comecar()}
          >
            Começar
          </button>
        </>
      }
    >
      <p>
        Durante {SEGUNDOS} segundos, o app mede quanto tempo a tela leva para mostrar cada tecla e
        cada movimento do cursor, quanto demora para trocar de página e se a rolagem perde quadros,
        além do uso de processador e de memória.
      </p>
      <p>
        Depois de clicar em <b>Começar</b>, use o app normalmente: digite numa página, ande com as
        setas, troque de página e role com a roda do mouse.
      </p>
      <p className="sutil">
        No fim aparece um resumo só com números (versão, de onde o app veio, tamanho da página
        aberta e zoom, sem o texto nem os títulos das páginas). Nada é gravado no seu caderno e nada
        é enviado: o resumo só sai daqui se você copiar e mandar.
      </p>
      {erro && (
        <p className="erro" role="alert">
          ⚠ {erro}
        </p>
      )}
    </Painel>
  )
}
