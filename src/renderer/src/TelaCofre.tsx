import { useState } from 'react'
import { CaixaAviso } from './CaixaAviso'
import { motivoDoErro } from './salvamento'

/* =========================================================
   TELA DO COFRE
   Aparece no lugar do app (antes de ler qualquer página) quando:
   - a pasta do cofre não está acessível (pen drive removido, unidade de rede, letra de unidade
     que não existe mais): o main nunca cria a pasta padrão nem troca a configuração sozinho
   - o arquivo de configuração existe mas não pôde ser lido: o main guardou uma cópia e não
     regrava nada até a pessoa escolher a pasta do cofre
   Qualquer escolha que dê certo recarrega o app já com o cofre escolhido.
   ========================================================= */

interface Props {
  estado: EstadoCofre & { problema: ProblemaCofre }
}

export default function TelaCofre({ estado: inicial }: Props): React.JSX.Element {
  const [estado, setEstado] = useState(inicial)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const p = estado.problema

  /** roda a ação; resolvido (sem problema) = recarrega o app com o cofre escolhido */
  const tarefa = async (fn: () => Promise<EstadoCofre | boolean>): Promise<void> => {
    setOcupado(true)
    setErro('')
    try {
      const r = await fn()
      if (r === false) return // escolher pasta: cancelou a janela
      const novo = r === true ? await window.api.estadoCofre() : r
      if (!novo.problema) {
        location.reload()
        return
      }
      setEstado({ ...novo, problema: novo.problema })
      setErro(
        novo.problema.tipo === 'inacessivel'
          ? 'A pasta continua inacessível: ' + novo.problema.motivo
          : 'O arquivo de configuração continua ilegível.'
      )
    } catch (e) {
      setErro(motivoDoErro(e))
    } finally {
      setOcupado(false)
    }
  }

  const tentarDeNovo = (): Promise<void> => tarefa(() => window.api.cofreTentarDeNovo())
  const escolher = (): Promise<void> => tarefa(() => window.api.escolherCofre())
  const usarPadrao = (): Promise<void> => tarefa(() => window.api.cofreUsarPadrao())
  const usarRecuperado = (): Promise<void> => tarefa(() => window.api.cofreUsarRecuperado())

  return (
    <div className="recuperacao">
      <div className="recuperacao-caixa tela-cofre" role="alert">
        {p.tipo === 'inacessivel' ? (
          <>
            <h1>⚠ A pasta do seu caderno não está acessível</h1>
            <p>
              O Meu Caderno guarda as páginas em <code className="caminho-cofre">{p.cofre}</code>,
              mas não conseguiu abrir essa pasta: {p.motivo}
            </p>
            <p className="sutil">
              Nada foi alterado. Se a pasta fica num pen drive, HD externo ou unidade de rede,
              conecte e clique em “Tentar de novo”.
            </p>
          </>
        ) : (
          <>
            <h1>⚠ As configurações não puderam ser lidas</h1>
            <p>
              O arquivo de configuração do Meu Caderno (<code>{p.arquivo}</code>) está danificado —
              isso pode acontecer se o computador desligar no meio de uma gravação.
            </p>
            <p className="sutil">
              {p.copia ? (
                <>
                  Ele <strong>não foi apagado nem sobrescrito</strong>, e uma cópia foi guardada em{' '}
                  <code>{p.copia}</code>.{' '}
                </>
              ) : (
                <>
                  Ele <strong>não foi apagado nem sobrescrito</strong>.{' '}
                </>
              )}
              Suas páginas não ficam nesse arquivo. Escolha a pasta do seu caderno para continuar.
            </p>
            {p.cofreRecuperado && (
              <p>
                A pasta que estava nas configurações era{' '}
                <code className="caminho-cofre">{p.cofreRecuperado}</code>.
              </p>
            )}
          </>
        )}

        <div className="recuperacao-opcoes">
          {p.tipo === 'config' && p.cofreRecuperado && (
            <button className="recuperacao-opcao" disabled={ocupado} onClick={usarRecuperado}>
              <strong>Usar a pasta que estava nas configurações</strong>
              <span className="sutil">{p.cofreRecuperado}</span>
            </button>
          )}
          <button className="recuperacao-opcao" disabled={ocupado} onClick={tentarDeNovo}>
            <strong>Tentar de novo</strong>
            <span className="sutil">
              {p.tipo === 'inacessivel'
                ? 'Depois de conectar o pen drive, o HD ou a rede.'
                : 'Depois de consertar ou trocar o arquivo de configuração à mão.'}
            </span>
          </button>
          <button className="recuperacao-opcao" disabled={ocupado} onClick={escolher}>
            <strong>Escolher outra pasta</strong>
            <span className="sutil">A pasta onde estão (ou vão ficar) as páginas do caderno.</span>
          </button>
          <button className="recuperacao-opcao" disabled={ocupado} onClick={usarPadrao}>
            <strong>Usar a pasta padrão ({estado.padrao})</strong>
            <span className="sutil">
              Se ela ainda não existir, é criada vazia. A pasta anterior não é apagada.
            </span>
          </button>
        </div>

        {ocupado && <p className="sutil">Trabalhando…</p>}
        {erro && (
          <CaixaAviso
            como="p"
            className="recuperacao-erro"
            papel="alert"
            onFechar={() => setErro('')}
          >
            <span className="aviso-texto">{erro}</span>
          </CaixaAviso>
        )}
      </div>
    </div>
  )
}
