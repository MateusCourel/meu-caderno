import { useEffect, useRef, useState } from 'react'
import { tamanhoLegivel } from './util'
import { importarNotion } from './importarNotion'
import type { AlterarIndice } from './importarNotion'
import { SecaoIA } from './Assistente'
import { esquecerMover } from './moverBlocos'
import { CaixaAviso, TEMPO_AVISO_PAINEL } from './CaixaAviso'
import { instalarAtualizacao, useAtualizacao } from './atualizacao'
import { avisar, confirmar } from './Confirmar'
import Painel from './Painel'
import TextoLicencas from './TextoLicencas'
import { usePrenderFoco } from './prenderFoco'
import icone from './assets/icone.png'
import SecaoAnexosSemUso from './AnexosSemUso'

/** mensagem do painel: andamento (fica enquanto a tarefa roda), ok (some sozinha) ou erro
 *  (fica até fechar). `n` muda a cada mensagem (o tempo recomeça). */
interface Mensagem {
  texto: string
  tipo: 'andamento' | 'ok' | 'erro'
  n: number
}
let nMensagem = 0

interface Props {
  tema: Tema
  onTema: (t: Tema) => void
  salvarTudo: () => Promise<void>
  alterarIndice: AlterarIndice
  /** abre o painel "Atalhos do teclado" (por cima das Configurações) */
  onAtalhos: () => void
  /** abre a janela "Novidades da versão" (por cima das Configurações) */
  onNovidades: () => void
  /** abre "Medir desempenho" (as Configurações fecham quando a medição começa) */
  onDesempenho: () => void
  /** abre "Restaurar uma página de um backup" (por cima das Configurações) */
  onRestaurarPagina: () => void
  onFechar: () => void
}

/** política de privacidade (a mesma da página da Microsoft Store) */
export const LINK_PRIVACIDADE =
  'https://github.com/MateusCourel/meu-caderno/blob/main/PRIVACIDADE.md'
/** Sobre e suporte: site (repositório), suporte (issues) e licença. Abrem no navegador pelo
 *  caminho seguro de links (target="_blank" -> main/seguranca.ts, só https) */
const LINK_SITE = 'https://github.com/MateusCourel/meu-caderno'
const LINK_SUPORTE = 'https://github.com/MateusCourel/meu-caderno/issues'
const LINK_LICENCA = 'https://github.com/MateusCourel/meu-caderno/blob/main/LICENSE'

const dataHora = (ts?: number): string => (ts ? new Date(ts).toLocaleString('pt-BR') : 'nunca')

export default function Configuracoes({
  tema,
  onTema,
  salvarTudo,
  alterarIndice,
  onAtalhos,
  onNovidades,
  onDesempenho,
  onRestaurarPagina,
  onFechar
}: Props): React.JSX.Element | null {
  const [info, setInfo] = useState<InfoCofre | null>(null)
  const [msg, setMensagem] = useState<Mensagem | null>(null)
  const mostrar = (texto: string, tipo: Mensagem['tipo']): void =>
    setMensagem(texto ? { texto, tipo, n: ++nMensagem } : null)
  const setMsg = (texto: string): void => mostrar(texto, 'andamento')
  const [ocupado, setOcupado] = useState(false)
  const [detalhes, setDetalhes] = useState<string[]>([]) // lista embaixo da mensagem (resumo da importação)
  const [importando, setImportando] = useState(false)
  const cancelarImportacao = useRef(false)

  const atualizar = async (): Promise<void> => setInfo(await window.api.info())
  // estado da IA lido junto com o cofre, antes de mostrar o painel: a seção do assistente fica
  // acima de "Importar do Notion" e, se chegasse depois, empurraria o painel com ele já na tela
  const [statusIA, setStatusIA] = useState<StatusIA | null>(null)
  useEffect(() => {
    void window.api
      .iaStatus()
      .then(setStatusIA)
      // se falhar, o painel abre mesmo assim (no modo manual) em vez de nunca aparecer
      .catch(() => setStatusIA({ provedor: 'manual', modelo: '', temChave: false, aviso: '' }))
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o cofre ao abrir (ver ROADMAP, item 12)
    void atualizar()
  }, [])
  // diálogo: foco preso dentro, Esc fecha e o foco volta para onde estava (prenderFoco.ts)
  const caixa = useRef<HTMLDivElement>(null)
  usePrenderFoco(caixa, onFechar, { pronto: !!info && !!statusIA })

  const tarefa = async (f: () => Promise<void>): Promise<void> => {
    setOcupado(true)
    setDetalhes([])
    try {
      await f()
    } catch (e) {
      mostrar(
        '⚠ ' +
          (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''),
        'erro'
      )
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
      mostrar(
        `✓ Backup feito: ${r.arquivo} (${tamanhoLegivel(r.tamanho)}${r.novosAnexos ? `, +${r.novosAnexos} anexo(s)` : ''})`,
        'ok'
      )
    })

  const restaurar = (): Promise<void> =>
    tarefa(async () => {
      const ok = await confirmar({
        titulo: 'Restaurar um backup?',
        texto:
          'Restaurar um backup substitui as páginas atuais.\n\nAntes disso, o estado atual é guardado num backup novo.',
        confirmar: 'Restaurar',
        perigo: true
      })
      if (!ok) return
      esquecerMover() // nada de colar no caderno restaurado blocos recortados antes
      await salvarTudo()
      const r = await window.api.restaurarBackup()
      if (!r) return
      // anexos citados pelas páginas restauradas que não estavam nem no backup nem na quarentena
      // de anexos sem uso (main/anexosSemUso.ts): avisa antes de recarregar
      if (r.anexosFaltando)
        await avisar({
          titulo: 'Backup restaurado, com anexos faltando',
          texto: `${r.anexosFaltando === 1 ? '1 imagem ou arquivo usado pelas páginas restauradas não foi encontrado' : `${r.anexosFaltando} imagens ou arquivos usados pelas páginas restauradas não foram encontrados`} nem no backup nem na quarentena de anexos sem uso. Eles aparecem como “Imagem indisponível”.`,
          itens: [
            'Se você esvaziou a quarentena, eles só voltam de um backup mais antigo que ainda os tenha, ou de uma cópia antiga da pasta “anexos” do cofre.'
          ]
        })
      location.reload()
    })

  const trocarCofre = (): Promise<void> =>
    tarefa(async () => {
      const ok = await confirmar({
        titulo: 'Trocar a pasta do cofre?',
        texto: 'Na próxima janela, escolha a pasta onde o caderno vai ficar.',
        itens: [
          'Pasta vazia = começa um caderno novo.',
          'Para levar suas páginas junto, copie antes o conteúdo da pasta atual para lá.'
        ],
        confirmar: 'Escolher pasta'
      })
      if (!ok) return
      esquecerMover() // nada de colar no cofre novo blocos recortados neste
      await salvarTudo()
      if (await window.api.escolherCofre()) location.reload()
    })

  const importar = (): Promise<void> =>
    tarefa(async () => {
      await salvarTudo()
      cancelarImportacao.current = false
      setImportando(true)
      let r
      try {
        r = await importarNotion(setMsg, alterarIndice, () => cancelarImportacao.current)
      } finally {
        setImportando(false)
      }
      if (!r) {
        mostrar(cancelarImportacao.current ? 'Importação cancelada. Nada foi importado.' : '', 'ok')
        return
      }
      setMsg('Salvando…')
      await salvarTudo() // grava já o índice da memória (com as páginas importadas)
      const lista: string[] = []
      if (r.falhas.length)
        lista.push(
          `${r.falhas.length} imagem(ns) não puderam ser baixadas (ficaram com o link original):`,
          ...r.falhas.map(
            (f) => `• ${f.url.length > 80 ? f.url.slice(0, 77) + '…' : f.url} — ${f.motivo}`
          )
        )
      if (r.recusadas)
        lista.push(
          `${r.recusadas} item(ns) do .zip ignorados por segurança:`,
          ...r.exemplosRecusadas.map((x) => `• ${x.nome.slice(0, 80)} — ${x.motivo}`),
          ...(r.recusadas > r.exemplosRecusadas.length
            ? [`• … e mais ${r.recusadas - r.exemplosRecusadas.length}`]
            : [])
        )
      setDetalhes(lista)
      // com a lista do que falhou (ou foi ignorado), fica até a pessoa fechar
      mostrar(
        r.cancelada
          ? `Importação cancelada: ${r.paginas} de ${r.total} página(s) já tinham sido importadas e ficaram na barra lateral.`
          : `✓ ${r.paginas} página(s) importada(s)! Elas já estão na barra lateral.`,
        lista.length ? 'erro' : 'ok'
      )
    })

  if (!info || !statusIA) return null
  const b = info.backup

  return (
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div
        ref={caixa}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-configuracoes"
      >
        <div className="modal-topo">
          <h2 id="titulo-configuracoes">Configurações</h2>
          <button className="fechar" aria-label="Fechar" title="Fechar (Esc)" onClick={onFechar}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        {/* mensagem + detalhes: presos no topo da área visível do painel (estilo.css), para
            aparecer mesmo com o painel rolado até a seção do botão que a gerou */}
        {(msg || detalhes.length > 0) && (
          <div className="avisos-painel">
            {msg && (
              <CaixaAviso
                key={msg.n}
                como="p"
                className="mensagem"
                papel={msg.tipo === 'erro' ? 'alert' : 'status'}
                tempo={msg.tipo === 'ok' ? TEMPO_AVISO_PAINEL : null}
                onFechar={() => {
                  setMensagem(null)
                  setDetalhes([])
                }}
              >
                <span className="aviso-texto">{msg.texto}</span>
              </CaixaAviso>
            )}
            {detalhes.length > 0 && (
              <ul className="mensagem-detalhes">
                {detalhes.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}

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
          <p className="sutil">
            {info.loja
              ? 'Versão da Microsoft Store.'
              : info.portatil
                ? 'Versão portátil: o cofre fica ao lado do .exe.'
                : 'Versão instalada.'}
          </p>
          <SecaoAnexosSemUso
            ocupado={ocupado}
            tarefa={tarefa}
            mostrar={mostrar}
            salvarTudo={salvarTudo}
          />
        </section>

        <SecaoIA statusInicial={statusIA} />

        <section>
          <h3>Importar do Notion</h3>
          <p className="sutil">
            No Notion: <b>Configurações → Exportar todo o conteúdo do espaço de trabalho</b> (ou ⋯ →
            Exportar numa página), formato <b>Markdown &amp; CSV</b>, com <b>subpáginas</b> e{' '}
            <b>pastas para subpáginas</b> ativadas. Depois escolha o <b>.zip</b> aqui. Suas páginas
            atuais não são alteradas.
          </p>
          <div className="botoes">
            <button className="botao primario" disabled={ocupado} onClick={importar}>
              Importar .zip do Notion…
            </button>
            {importando && (
              <button
                className="botao"
                onClick={() => {
                  cancelarImportacao.current = true
                  void window.api.notionCancelar() // para a descompactação e os downloads em andamento
                }}
              >
                Cancelar importação
              </button>
            )}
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
            <button
              className="botao botao-restaurar-pagina"
              disabled={ocupado}
              onClick={onRestaurarPagina}
            >
              Restaurar uma página…
            </button>
          </div>
          <p className="sutil">
            “Restaurar backup…” volta o caderno inteiro. “Restaurar uma página…” traz de volta só
            uma página (com ou sem as subpáginas) como uma cópia nova, sem mexer no resto.
          </p>
        </section>

        <SecaoAtualizacoes />

        <section className="secao-privacidade">
          <h3>Privacidade</h3>
          <p className="sutil">
            Suas anotações ficam só neste computador. O app não tem anúncios, telemetria nem coleta
            de dados.
          </p>
          <p className="sutil">
            <a href={LINK_PRIVACIDADE} target="_blank" rel="noreferrer">
              Política de privacidade
            </a>
          </p>
        </section>

        <SecaoSobre
          onAtalhos={onAtalhos}
          onNovidades={onNovidades}
          onDesempenho={onDesempenho}
          mostrar={mostrar}
        />
      </div>
    </div>
  )
}

/* ===== Sobre e suporte (no fim do painel) =====
   - quem fez, versão e de onde veio (Store / instalador do GitHub / portátil), links
   - "Copiar informações para suporte": mostra ANTES exatamente o texto (montado no processo
     principal, main/suporte.ts) e só copia quando a pessoa clica em "Copiar"
   - "Abrir a pasta dos registros", "Relatar um problema", "Atalhos do teclado" e
     "Licenças de terceiros" (o AVISOS-DE-TERCEIROS.md formatado num painel só de leitura,
     TextoLicencas.tsx) */
function SecaoSobre({
  onAtalhos,
  onNovidades,
  onDesempenho,
  mostrar
}: {
  onAtalhos: () => void
  onNovidades: () => void
  /** abre "Medir desempenho" (as Configurações fecham quando a medição começa) */
  onDesempenho: () => void
  mostrar: (texto: string, tipo: Mensagem['tipo']) => void
}): React.JSX.Element {
  const [sobre, setSobre] = useState<{ versao: string; origem: string } | null>(null)
  const [previa, setPrevia] = useState<string | null>(null)
  const [licencas, setLicencas] = useState<string | null>(null)
  const [copiando, setCopiando] = useState(false)
  useEffect(() => {
    void window.api
      .suporteInfo()
      .then(setSobre)
      .catch(() => setSobre(null))
  }, [])
  const erro = (e: unknown): void =>
    mostrar(
      '⚠ ' +
        String((e as Error)?.message ?? e).replace(
          /^Error invoking remote method '[^']+': (Error: )?/,
          ''
        ),
      'erro'
    )

  const verPrevia = async (): Promise<void> => {
    try {
      setPrevia(await window.api.suporteTexto())
    } catch (e) {
      erro(e)
    }
  }
  const copiar = async (): Promise<void> => {
    setCopiando(true)
    try {
      const ok = await window.api.suporteCopiar()
      setPrevia(null)
      if (ok) mostrar('✓ Copiado. Cole na mensagem de suporte ou na issue do GitHub.', 'ok')
      else mostrar('⚠ Não foi possível copiar. Tente de novo.', 'erro')
    } catch (e) {
      setPrevia(null)
      erro(e)
    } finally {
      setCopiando(false)
    }
  }

  return (
    <section className="secao-sobre">
      <h3>Sobre e suporte</h3>
      <div className="sobre-cabecalho">
        <img src={icone} alt="" className="sobre-icone" width={48} height={48} />
        <div>
          <div className="sobre-nome">Meu Caderno</div>
          <div className="sutil sobre-versao">
            {sobre ? `Versão ${sobre.versao} · ${sobre.origem}` : 'Versão…'}
          </div>
          <div className="sutil">Feito por Mateus Courel</div>
        </div>
      </div>
      <p className="sutil sobre-links">
        <a href={LINK_SITE} target="_blank" rel="noreferrer">
          Site do projeto
        </a>
        {' · '}
        <a href={LINK_PRIVACIDADE} target="_blank" rel="noreferrer">
          Política de privacidade
        </a>
        {' · '}
        <a href={LINK_SUPORTE} target="_blank" rel="noreferrer">
          Suporte
        </a>
        {' · '}
        <a href={LINK_LICENCA} target="_blank" rel="noreferrer">
          Licença MIT
        </a>
      </p>
      <div className="botoes">
        <button className="botao" onClick={() => void verPrevia()}>
          Copiar informações para suporte
        </button>
        <button
          className="botao"
          onClick={async () => {
            try {
              const r = await window.api.abrirRegistros()
              if (r) mostrar('⚠ Não foi possível abrir a pasta dos registros: ' + r, 'erro')
            } catch (e) {
              erro(e)
            }
          }}
        >
          Abrir a pasta dos registros
        </button>
        <button className="botao botao-desempenho" onClick={onDesempenho}>
          Medir desempenho
        </button>
      </div>
      <p className="sutil">
        O registro de erros fica só neste computador, sem o texto das suas páginas e sem chaves.
        Nada é enviado: ele só sai daqui se você copiar e mandar.
      </p>
      <p className="sutil sobre-links">
        <a className="link-relatar" href={LINK_SUPORTE} target="_blank" rel="noreferrer">
          Relatar um problema
        </a>
        {' · '}
        <button type="button" className="link-botao link-atalhos" onClick={onAtalhos}>
          Atalhos do teclado
        </button>
        {' · '}
        <button type="button" className="link-botao link-novidades" onClick={onNovidades}>
          Novidades da versão
        </button>
        {' · '}
        <button
          type="button"
          className="link-botao link-licencas"
          onClick={async () => {
            try {
              setLicencas(await window.api.licencasTerceiros())
            } catch (e) {
              erro(e)
            }
          }}
        >
          Licenças de terceiros
        </button>
      </p>

      {previa !== null && (
        <Painel
          titulo="Informações para suporte"
          className="painel-suporte"
          onFechar={() => setPrevia(null)}
          rodape={
            <>
              <button type="button" className="botao" onClick={() => setPrevia(null)}>
                Cancelar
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
            Copiar. Ele não tem o texto nem os títulos das suas páginas, nem chaves de API.
          </p>
          <textarea className="texto-leitura" readOnly value={previa} spellCheck={false} />
        </Painel>
      )}
      {licencas !== null && (
        <Painel
          titulo="Licenças de terceiros"
          className="painel-licencas"
          onFechar={() => setLicencas(null)}
          rodape={
            <button type="button" className="botao" onClick={() => setLicencas(null)}>
              Fechar
            </button>
          }
        >
          <TextoLicencas texto={licencas} />
        </Painel>
      )}
    </section>
  )
}

/* texto do resultado da verificação (o erro só aparece quando a pessoa clicou em "Verificar agora") */
function textoAtualizacao(e: EstadoAtualizacao): string {
  switch (e.fase) {
    case 'verificando':
      return 'Verificando…'
    case 'atualizado':
      return '✓ Você está na versão mais recente.'
    case 'baixando':
      return `Baixando a versão ${e.versao}… ${e.porcentagem}%`
    case 'pronta':
      return `✓ Versão ${e.versao} pronta para instalar.`
    case 'disponivel':
      return `Versão ${e.versao} disponível.`
    case 'erro':
      return '⚠ ' + e.motivo
    default:
      return ''
  }
}

function SecaoAtualizacoes(): React.JSX.Element | null {
  const info = useAtualizacao()
  const [pedindo, setPedindo] = useState(false)
  const [instalando, setInstalando] = useState(false)
  if (!info) return null
  if (info.loja)
    return (
      <section className="secao-atualizacoes-loja">
        <h3>Atualizações pela Microsoft Store</h3>
        <p className="sutil">
          Versão atual: <b>{info.versaoAtual}</b> (Microsoft Store)
        </p>
        <p className="sutil">
          A própria Microsoft Store baixa e instala as versões novas do Meu Caderno. Para ver se há
          alguma, abra a Microsoft Store e vá em <b>Biblioteca → Obter atualizações</b>.
        </p>
      </section>
    )
  const e = info.estado
  const ativo = !!info.modo
  const ocupado = pedindo || e.fase === 'verificando' || e.fase === 'baixando'
  const texto = ativo
    ? textoAtualizacao(e)
    : 'Nesta forma de abrir o app (desenvolvimento) não há atualização automática.'

  const verificarAgora = async (): Promise<void> => {
    setPedindo(true)
    try {
      await window.api.atualizacaoVerificar() // o resultado chega pelo aviso do main
    } catch {
      /* o main já registrou; o estado mostra o erro */
    } finally {
      setPedindo(false)
    }
  }

  return (
    <section>
      <h3>Atualizações</h3>
      <p className="sutil">
        Versão atual: <b>{info.versaoAtual}</b>
        {info.modo === 'portatil'
          ? ' (portátil)'
          : info.modo === 'instalador'
            ? ' (instalada)'
            : ''}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={info.automatica}
          disabled={!ativo}
          onChange={(ev) => void window.api.atualizacaoAutomatica(ev.target.checked)}
        />
        Verificar atualizações automaticamente
      </label>
      <div className="botoes">
        <button
          className="botao"
          disabled={!ativo || ocupado}
          onClick={() => void verificarAgora()}
        >
          Verificar agora
        </button>
        {ativo && e.fase === 'pronta' && (
          <button
            className="botao primario"
            disabled={instalando}
            onClick={async () => {
              setInstalando(true)
              if (!(await instalarAtualizacao())) setInstalando(false)
            }}
          >
            {instalando ? 'Salvando…' : 'Reiniciar e atualizar'}
          </button>
        )}
        {ativo && e.fase === 'disponivel' && (
          <button
            className="botao primario"
            onClick={() => void window.api.atualizacaoAbrirPagina()}
          >
            Abrir página de download
          </button>
        )}
      </div>
      <p className={'sutil' + (e.fase === 'erro' ? ' erro' : '')} role="status">
        {texto}
      </p>
      <p className="sutil">
        A verificação só consulta as versões publicadas no GitHub do projeto e não envia nenhuma
        anotação.
      </p>
    </section>
  )
}
