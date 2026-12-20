import { useState } from 'react'
import { CaixaAviso } from './CaixaAviso'
import { instalarAtualizacao, useAtualizacao } from './atualizacao'

/* versão cujo aviso a pessoa fechou ("Depois" ou ×): não volta nesta sessão, mesmo com as
   verificações seguintes (sem aviso insistente). Uma versão mais nova avisa de novo. */
let dispensadaNaSessao = ''

/* =========================================================
   AVISO DA VERSÃO NOVA (no alto, à direita; fica até a pessoa responder)
   - Instalador: "Versão X.Y.Z pronta para instalar" — Reiniciar e atualizar | Depois
     ("Depois" = instala sozinho quando o app for fechado)
   - Portátil: "Versão X.Y.Z disponível" — Abrir página de download | Depois
     ("Depois" ou × = a versão fica guardada na configuração do app e o aviso só volta quando
     sair uma versão maior; 1.2, rodada 2)
   ========================================================= */
export default function AvisoAtualizacao(): React.JSX.Element | null {
  const info = useAtualizacao()
  const [dispensada, setDispensada] = useState(dispensadaNaSessao)
  const [instalando, setInstalando] = useState(false)
  const e = info?.estado
  if (!info?.modo || !e || (e.fase !== 'pronta' && e.fase !== 'disponivel')) return null
  if (e.versao === dispensada || (e.fase === 'disponivel' && e.dispensada)) return null

  const dispensar = (): void => {
    dispensadaNaSessao = e.versao
    setDispensada(e.versao)
    if (e.fase === 'disponivel') void window.api.atualizacaoDispensar()
  }
  const instalar = async (): Promise<void> => {
    setInstalando(true)
    // fecha para instalar; se não deu (salvamento cancelado...), o aviso volta ao normal
    if (!(await instalarAtualizacao())) setInstalando(false)
  }

  return (
    <CaixaAviso key={e.fase + e.versao} className="aviso-atualizacao" onFechar={dispensar}>
      {e.fase === 'pronta' ? (
        <>
          <span className="aviso-texto">Versão {e.versao} pronta para instalar</span>
          <button disabled={instalando} onClick={() => void instalar()}>
            {instalando ? 'Salvando…' : 'Reiniciar e atualizar'}
          </button>
          <button disabled={instalando} onClick={dispensar}>
            Depois
          </button>
        </>
      ) : (
        <>
          <span className="aviso-texto">Versão {e.versao} disponível</span>
          <button onClick={() => void window.api.atualizacaoAbrirPagina()}>
            Abrir página de download
          </button>
          <button onClick={dispensar}>Depois</button>
        </>
      )}
    </CaixaAviso>
  )
}
