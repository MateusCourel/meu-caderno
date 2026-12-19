import { useEffect } from 'react'
import Painel from './Painel'
import { LINK_VERSOES, novidadesEntre } from './novidades'

/* =========================================================
   JANELA "NOVIDADES DA VERSÃO"
   - sozinha, UMA vez, quando o app abre numa versão nova (main/novidades.ts guarda a última
     vista na configuração do app); na primeira instalação, não aparece
   - também pelo Ctrl+K e por Configurações › Sobre e suporte (aí, com todas as versões da lista)
   - Painel.tsx: role="dialog", foco preso, Esc, ✕ e clique fora fecham
   - "Ver todas as versões" abre as Releases do GitHub pelo caminho seguro de links (target
     _blank → main/seguranca.ts)
   ========================================================= */

export default function PainelNovidades({
  versao,
  desde,
  aoAbrir,
  onFechar
}: {
  versao: string
  /** a última versão vista (só as mais novas que ela); null = todas */
  desde: string | null
  /** chamado quando a janela aparece de fato (para gravar a versão como vista) */
  aoAbrir?: () => void
  onFechar: () => void
}): React.JSX.Element {
  const listas = novidadesEntre(desde, versao)
  useEffect(() => {
    aoAbrir?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Painel
      titulo={`Novidades da versão ${versao}`}
      className="painel-novidades"
      onFechar={onFechar}
      rodape={
        <>
          <a className="link-versoes" href={LINK_VERSOES} target="_blank" rel="noreferrer">
            Ver todas as versões
          </a>
          <button type="button" className="botao primario" data-foco-inicial onClick={onFechar}>
            Entendi
          </button>
        </>
      }
    >
      {listas.length ? (
        listas.map((n) => (
          <section key={n.versao} className="novidades-versao">
            {listas.length > 1 && <h3>Versão {n.versao}</h3>}
            <ul>
              {n.itens.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="sutil">Nada de novo anotado para esta versão.</p>
      )}
    </Painel>
  )
}
