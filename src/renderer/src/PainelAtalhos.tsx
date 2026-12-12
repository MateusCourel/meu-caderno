import Painel from './Painel'
import { ATALHOS, GRUPOS_ATALHOS, partesDaTecla } from './atalhos'

/* painel "Atalhos do teclado" (F1, Ctrl+/, item da busca Ctrl+K e link nas Configurações).
   A lista vem de atalhos.ts (um lugar só). */
export default function PainelAtalhos({ onFechar }: { onFechar: () => void }): React.JSX.Element {
  return (
    <Painel titulo="Atalhos do teclado" className="painel-atalhos" onFechar={onFechar}>
      <div className="atalhos-lista" tabIndex={0} data-foco-inicial aria-label="Lista de atalhos">
        {GRUPOS_ATALHOS.map((g) => (
          <section key={g} className="atalhos-grupo">
            <h3>{g}</h3>
            <table>
              <tbody>
                {ATALHOS.filter((a) => a.grupo === g).map((a) => (
                  <tr key={a.teclas + a.descricao} className="atalho">
                    <td className="atalho-teclas">
                      {a.teclas.split(' ou ').map((opcao, i) => (
                        <span key={i}>
                          {i > 0 && <span className="atalho-ou"> ou </span>}
                          {partesDaTecla(opcao).map((p, j) => (
                            <span key={j}>
                              {j > 0 && <span className="atalho-mais">+</span>}
                              <kbd>{p}</kbd>
                            </span>
                          ))}
                        </span>
                      ))}
                    </td>
                    <td className="atalho-descricao">{a.descricao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </Painel>
  )
}
