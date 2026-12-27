import { useState } from 'react'
import { esquecerMover } from './moverBlocos'
import { CaixaAviso } from './CaixaAviso'
import { avisar, confirmar } from './Confirmar'

/* =========================================================
   TELA DE RECUPERAÇÃO
   Aparece no lugar do app quando o indice.json está inválido/ausente
   (o arquivo ruim já foi renomeado pelo main, nunca sobrescrito)
   ou quando nem deu para ler o arquivo.
   ========================================================= */
type Problema = Extract<EstadoIndice, { estado: 'problema' }>

interface Props {
  /** problema no índice; ou, quando nem deu para ler, só a mensagem de erro */
  problema: Problema | { erroLeitura: string }
  onTentarDeNovo: () => void
}

const msgErro = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    ''
  )

const dataLegivel = (ms?: number): string => (ms ? new Date(ms).toLocaleString('pt-BR') : '')

export default function Recuperacao({ problema, onTentarDeNovo }: Props): React.JSX.Element {
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  const tarefa = async (fn: () => Promise<void>): Promise<void> => {
    setOcupado(true)
    setErro('')
    try {
      await fn()
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setOcupado(false)
    }
  }

  const abrirPasta = (): Promise<void> => tarefa(async () => void (await window.api.abrirCofre()))

  if ('erroLeitura' in problema) {
    return (
      <div className="recuperacao">
        <div className="recuperacao-caixa" role="alert">
          <h1>⚠ Não consegui abrir o caderno</h1>
          <p>{problema.erroLeitura}</p>
          <p className="sutil">Nada foi alterado no seu cofre.</p>
          <div className="recuperacao-acoes">
            <button className="botao primario" disabled={ocupado} onClick={onTentarDeNovo}>
              Tentar de novo
            </button>
            <button className="botao" disabled={ocupado} onClick={abrirPasta}>
              Abrir a pasta do cofre
            </button>
          </div>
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

  const restaurar = (): Promise<void> =>
    tarefa(async () => {
      const ok = await confirmar({
        titulo: 'Restaurar o backup mais recente?',
        texto:
          'As páginas que estão hoje na pasta do cofre não são apagadas: ficam guardadas numa pasta ' +
          '"paginas.antes-da-restauracao-…" dentro do cofre.',
        confirmar: 'Restaurar',
        perigo: true
      })
      if (!ok) return
      esquecerMover()
      const r = await window.api.restaurarUltimoBackup()
      await avisar({
        titulo: 'Backup restaurado',
        texto:
          `O caderno voltou ao backup de ${r.data ? dataLegivel(r.data) : r.arquivo}.` +
          (r.anexosFaltando
            ? ` ${r.anexosFaltando === 1 ? '1 imagem ou arquivo usado pelas páginas não foi encontrado' : `${r.anexosFaltando} imagens ou arquivos usados pelas páginas não foram encontrados`} (nem no backup nem na quarentena de anexos sem uso).`
            : '') +
          ' A tela vai recarregar.'
      })
      location.reload()
    })

  const reconstruir = (): Promise<void> =>
    tarefa(async () => {
      const ok = await confirmar({
        titulo: 'Reconstruir o índice?',
        texto:
          `O índice será refeito a partir das ${problema.paginas} página(s) da pasta do cofre.\n\n` +
          'Todas entram no nível principal (a hierarquia, favoritos, ícones e capas se perdem), ' +
          'com o título tirado do primeiro título ou linha de cada página.',
        confirmar: 'Reconstruir',
        perigo: true
      })
      if (!ok) return
      esquecerMover()
      await window.api.reconstruirIndice()
      location.reload()
    })

  return (
    <div className="recuperacao">
      <div className="recuperacao-caixa" role="alert">
        <h1>⚠ O índice do caderno está com problema</h1>
        <p>
          O índice (a lista e a organização das páginas) não pôde ser usado:{' '}
          <strong>{problema.motivo}</strong>
        </p>
        {problema.copia ? (
          <p className="sutil">
            O arquivo com problema <strong>não foi apagado nem sobrescrito</strong>: foi renomeado
            para <code>{problema.copia}</code> na pasta do cofre.
          </p>
        ) : null}
        <p className="sutil">
          O conteúdo das páginas fica em arquivos separados ({problema.paginas} encontrado
          {problema.paginas === 1 ? '' : 's'} na pasta <code>paginas</code>). Escolha como
          recuperar:
        </p>

        <div className="recuperacao-opcoes">
          <button
            className="recuperacao-opcao"
            disabled={ocupado || !problema.ultimoBackup}
            onClick={restaurar}
          >
            <strong>Restaurar o último backup</strong>
            <span className="sutil">
              {problema.ultimoBackup
                ? `Backup mais recente: ${dataLegivel(problema.ultimoBackup)}. Recupera a organização das páginas; o que mudou depois dele fica guardado à parte.`
                : 'Nenhum backup encontrado na pasta de backup.'}
            </span>
          </button>
          <button className="recuperacao-opcao" disabled={ocupado} onClick={reconstruir}>
            <strong>Reconstruir o índice a partir das páginas</strong>
            <span className="sutil">
              Cria uma entrada para cada página existente, todas no nível principal. Mantém o texto
              mais recente, mas perde a hierarquia, ícones, capas e favoritos.
            </span>
          </button>
          <button className="recuperacao-opcao" disabled={ocupado} onClick={abrirPasta}>
            <strong>Abrir a pasta do cofre</strong>
            <span className="sutil">
              Para consertar ou trocar o arquivo à mão. Depois de colocar um indice.json válido,
              clique em “Tentar de novo”.
            </span>
          </button>
        </div>
        <div className="recuperacao-acoes">
          <button className="botao" disabled={ocupado} onClick={onTentarDeNovo}>
            Tentar de novo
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
