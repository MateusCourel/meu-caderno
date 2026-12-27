import { useEffect, useState } from 'react'
import { tamanhoLegivel } from './util'
import { confirmar } from './Confirmar'
import { rascunhos } from './salvamento'

/* =========================================================
   ANEXOS SEM USO (1.3, rodada 2), em Configurações › Cofre
   "Procurar anexos sem uso" lista os anexos (imagens, arquivos) que nenhuma página, capa ou ícone
   usa, inclusive as da Lixeira (main/anexosSemUso.ts). Nada é apagado direto: os escolhidos vão
   para a quarentena (pasta anexos-sem-uso, dentro do cofre), de onde voltam com "Devolver
   todos". Só "Esvaziar a quarentena…", com confirmação, apaga de vez.
   Antes de procurar, tudo o que está aberto é gravado (salvarTudo) e a tela manda os anexos que
   ela mostra ou guarda na memória: esses nunca entram. Os de menos de 1 hora também não.
   ========================================================= */

interface Props {
  ocupado: boolean
  /** roda a ação com o painel ocupado e mostra o erro, se houver (Configuracoes.tsx) */
  tarefa: (f: () => Promise<void>) => Promise<void>
  mostrar: (texto: string, tipo: 'andamento' | 'ok' | 'erro') => void
  salvarTudo: () => Promise<void>
}

/** os anexos que a tela usa agora: a página aberta (e a capa), mais as páginas fechadas que
 *  ainda esperam gravação. A lista desta seção (miniaturas) fica de fora */
function anexosNaTela(): string[] {
  const nomes = new Set<string>()
  const achar = (t: string): void => {
    for (const m of t.matchAll(/cofre:\/\/anexo\/([A-Za-z0-9._-]+)/g)) nomes.add(m[1])
  }
  for (const e of document.querySelectorAll('.principal, .barra-lateral')) achar(e.innerHTML)
  for (const d of rascunhos.values()) achar(JSON.stringify(d))
  return [...nomes]
}

const quantos = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`
const LISTA_MAX = 300 // a lista mostra os maiores; o total vale para todos

export default function SecaoAnexosSemUso({
  ocupado,
  tarefa,
  mostrar,
  salvarTudo
}: Props): React.JSX.Element {
  const [achados, setAchados] = useState<ResultadoAnexosSemUso | null>(null)
  const [quarentena, setQuarentena] = useState<{ arquivos: number; tamanho: number } | null>(null)

  const lerQuarentena = async (): Promise<void> => {
    try {
      setQuarentena(await window.api.anexosSemUsoQuarentena())
    } catch {
      setQuarentena(null)
    }
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê a quarentena ao abrir o painel
    void lerQuarentena()
  }, [])

  /** grava o que está aberto: sem isso, um anexo colado agora pareceria sem uso */
  const gravarAntes = async (): Promise<void> => {
    try {
      await salvarTudo()
    } catch (e) {
      throw new Error(
        'Não deu para gravar a página aberta, então nada foi procurado (' +
          (e as Error).message +
          ').',
        { cause: e }
      )
    }
  }

  const procurar = (): Promise<void> =>
    tarefa(async () => {
      setAchados(null)
      mostrar('Procurando anexos sem uso…', 'andamento')
      await gravarAntes()
      const r = await window.api.anexosSemUsoProcurar(anexosNaTela())
      setAchados(r)
      const recentes = r.recentes
        ? ` ${quantos(r.recentes, 'anexo de menos de 1 hora ficou', 'anexos de menos de 1 hora ficaram')} de fora.`
        : ''
      mostrar(
        r.anexos.length
          ? `${quantos(r.anexos.length, 'anexo sem uso', 'anexos sem uso')} (${tamanhoLegivel(r.tamanho)}), em ${quantos(r.paginas, 'página lida', 'páginas lidas')}.${recentes}`
          : `✓ Nenhum anexo sem uso (${quantos(r.paginas, 'página lida', 'páginas lidas')}).${recentes}`,
        'ok'
      )
    })

  const mover = (): Promise<void> =>
    tarefa(async () => {
      if (!achados?.anexos.length) return
      const n = achados.anexos.length
      const ok = await confirmar({
        titulo: `Mover ${quantos(n, 'anexo', 'anexos')} para a quarentena?`,
        texto: `${tamanhoLegivel(achados.tamanho)} saem da pasta de anexos e vão para a pasta “anexos-sem-uso”, dentro do cofre.`,
        itens: [
          'Nada é apagado: “Devolver todos” traz tudo de volta.',
          'Se alguma página voltar a usar um deles (restaurar um backup, Desfazer), ele volta sozinho.'
        ],
        confirmar: 'Mover para a quarentena'
      })
      if (!ok) return
      const nomes = achados.anexos.map((a) => a.nome)
      setAchados(null) // as miniaturas saem antes: nenhuma é pedida depois de ir para a quarentena
      mostrar('Movendo para a quarentena…', 'andamento')
      await gravarAntes()
      const r = await window.api.anexosSemUsoMover(nomes, anexosNaTela())
      await lerQuarentena()
      const ficaram = r.ficaram
        ? ` ${quantos(r.ficaram, 'voltou a ser usado e ficou', 'voltaram a ser usados e ficaram')} onde estava${r.ficaram === 1 ? '' : 'm'}.`
        : ''
      const falhas = r.falhas
        ? ` ${quantos(r.falhas, 'não pôde ser movido', 'não puderam ser movidos')} (aberto em outro programa?).`
        : ''
      mostrar(
        `✓ ${quantos(r.movidos, 'anexo foi', 'anexos foram')} para a quarentena (${tamanhoLegivel(r.tamanho)}).${ficaram}${falhas}`,
        r.falhas ? 'erro' : 'ok'
      )
    })

  const devolver = (): Promise<void> =>
    tarefa(async () => {
      mostrar('Devolvendo…', 'andamento')
      const r = await window.api.anexosSemUsoDevolver()
      await lerQuarentena()
      setAchados(null)
      mostrar(
        `✓ ${quantos(r.devolvidos, 'anexo voltou', 'anexos voltaram')} para a pasta de anexos (${tamanhoLegivel(r.tamanho)}).` +
          (r.falhas ? ` ${quantos(r.falhas, 'não pôde', 'não puderam')} voltar.` : ''),
        r.falhas ? 'erro' : 'ok'
      )
    })

  const esvaziar = (): Promise<void> =>
    tarefa(async () => {
      if (!quarentena?.arquivos) return
      const ok = await confirmar({
        titulo: 'Apagar de vez a quarentena?',
        texto: `${quantos(quarentena.arquivos, 'arquivo', 'arquivos')} (${tamanhoLegivel(quarentena.tamanho)}) serão apagados de vez. Isso não pode ser desfeito.`,
        itens: [
          'Antes, tudo é conferido de novo: um anexo que voltou a ser usado volta para os anexos em vez de ser apagado.',
          'Backups já feitos continuam com a cópia deles.'
        ],
        confirmar: 'Apagar de vez',
        perigo: true
      })
      if (!ok) return
      mostrar('Apagando a quarentena…', 'andamento')
      await gravarAntes()
      const r = await window.api.anexosSemUsoEsvaziar(anexosNaTela())
      await lerQuarentena()
      mostrar(
        `✓ ${quantos(r.apagados, 'arquivo apagado', 'arquivos apagados')} (${tamanhoLegivel(r.tamanho)}).` +
          (r.devolvidos
            ? ` ${quantos(r.devolvidos, 'voltou a ser usado e foi devolvido', 'voltaram a ser usados e foram devolvidos')}.`
            : '') +
          (r.falhas ? ` ${quantos(r.falhas, 'não pôde', 'não puderam')} ser apagado(s).` : ''),
        r.falhas ? 'erro' : 'ok'
      )
    })

  const lista = achados?.anexos.slice(0, LISTA_MAX) ?? []
  return (
    <div className="anexos-sem-uso">
      <div className="botoes">
        <button className="botao" disabled={ocupado} onClick={procurar}>
          Procurar anexos sem uso
        </button>
        {!!achados?.anexos.length && (
          <button className="botao primario" disabled={ocupado} onClick={mover}>
            Mover {quantos(achados.anexos.length, 'anexo', 'anexos')} para a quarentena…
          </button>
        )}
      </div>
      {!!achados?.anexos.length && (
        <>
          <p className="sutil">
            {quantos(achados.anexos.length, 'anexo', 'anexos')} que nenhuma página, capa ou ícone
            usa (nem na Lixeira): {tamanhoLegivel(achados.tamanho)}.
            {achados.anexos.length > LISTA_MAX && ` A lista mostra os ${LISTA_MAX} maiores.`}
          </p>
          <ul className="anexos-lista" aria-label="Anexos sem uso">
            {lista.map((a) => (
              <li key={a.nome}>
                {a.imagem ? (
                  // ?miniatura: só mostra; não traz de volta da quarentena (main/index.ts)
                  <img src={`cofre://anexo/${a.nome}?miniatura=1`} alt="" loading="lazy" />
                ) : (
                  <span className="anexos-icone" aria-hidden="true">
                    📎
                  </span>
                )}
                <span className="anexos-nome" title={a.nome}>
                  {a.nome}
                </span>
                <span className="anexos-info">
                  {tamanhoLegivel(a.tamanho)} · {new Date(a.data).toLocaleDateString('pt-BR')}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!!quarentena?.arquivos && (
        <>
          <p className="sutil anexos-quarentena">
            Na quarentena: {quantos(quarentena.arquivos, 'arquivo', 'arquivos')} (
            {tamanhoLegivel(quarentena.tamanho)}).
          </p>
          <div className="botoes">
            <button className="botao" disabled={ocupado} onClick={devolver}>
              Devolver todos
            </button>
            <button className="botao perigo" disabled={ocupado} onClick={esvaziar}>
              Esvaziar a quarentena…
            </button>
          </div>
        </>
      )}
      <p className="sutil">
        Anexos sem uso são imagens e arquivos que ficaram no cofre depois de apagados da página.
        Nada é apagado direto: eles vão primeiro para a quarentena, dentro do cofre.
      </p>
    </div>
  )
}
