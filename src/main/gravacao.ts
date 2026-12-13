import { app } from 'electron'
import {
  promises as fs,
  closeSync,
  fsyncSync,
  openSync,
  renameSync,
  unlinkSync,
  writeSync
} from 'fs'
import { resolve } from 'path'
import { randomBytes } from 'crypto'

/* =========================================================
   GRAVAÇÃO SEGURA DE ARQUIVOS
   - fila por arquivo: gravações do mesmo caminho acontecem uma de cada vez, na ordem
     em que foram pedidas (uma gravação antiga e lenta nunca passa por cima de uma nova)
   - grava num .tmp, força os dados para o disco (fsync) e só então renomeia por cima:
     se faltar luz no meio, fica o arquivo antigo inteiro ou o novo inteiro
   - se o renomear falhar (antivírus/OneDrive segurando o arquivo), tenta de novo
     algumas vezes antes de cair na gravação direta
   - desligar o Windows (session-end): gravarPendentesSincrono() grava na hora, sem esperar a
     fila, a versão mais nova de cada arquivo que ainda não chegou ao disco
   - página excluída de vez: bloquearArquivo() faz qualquer gravação desse arquivo (já na fila
     ou pedida depois) ser ignorada, para ela não "voltar" depois de apagada
   ========================================================= */

/** esperas (ms) entre as tentativas de renomear: ~1,5 s no total */
const ESPERAS_RENOMEAR = [50, 100, 200, 400, 800]

/** erros de "arquivo ocupado/bloqueado" no Windows, que costumam passar sozinhos */
const ERROS_TEMPORARIOS = new Set(['EPERM', 'EACCES', 'EBUSY'])

/** SÓ PARA OS TESTES (fora do app empacotado): atraso antes de cada gravação, para a bateria do
 *  desligamento conseguir pegar gravações ainda na fila. No app empacotado vale sempre 0. */
const ATRASO_TESTE = app.isPackaged
  ? 0
  : Math.min(10_000, Number(process.env.MEU_CADERNO_TESTE_GRAVACAO_LENTA) || 0)

const filas = new Map<string, Promise<void>>()
/** a versão mais nova pedida de cada arquivo que ainda não terminou de gravar */
const naoGravados = new Map<string, { arq: string; dados: string | Buffer; versao: number }>()
/** maior versão de cada arquivo já gravada pelo caminho síncrono (desligamento) */
const gravadoNaHora = new Map<string, number>()
/** arquivos de páginas excluídas de vez: nenhuma gravação pode recriá-los */
const bloqueados = new Set<string>()
let ultimaVersao = 0

const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const nomeTemporario = (arq: string): string => arq + '.' + randomBytes(4).toString('hex') + '.tmp'

/** no Windows "C:\\A.json" e "c:\\a.json" são o mesmo arquivo: a fila usa o caminho normalizado */
const chaveDaFila = (arq: string): string => {
  const c = resolve(arq)
  return process.platform === 'win32' ? c.toLowerCase() : c
}

/** grava e força os dados para o disco antes de fechar */
async function gravarComSync(arq: string, dados: string | Buffer): Promise<void> {
  const h = await fs.open(arq, 'w')
  try {
    await h.writeFile(dados)
    await h.sync()
  } finally {
    await h.close()
  }
}

async function renomearComTentativas(de: string, para: string): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      return await fs.rename(de, para)
    } catch (e) {
      const codigo = (e as NodeJS.ErrnoException).code ?? ''
      if (i >= ESPERAS_RENOMEAR.length || !ERROS_TEMPORARIOS.has(codigo)) throw e
      await esperar(ESPERAS_RENOMEAR[i])
    }
  }
}

/** `aindaVale`: conferido logo antes de pôr o arquivo no lugar (false = uma versão mais nova já
 *  foi gravada pelo caminho síncrono, ou o arquivo foi bloqueado: não grava por cima) */
async function gravarAgora(
  arq: string,
  dados: string | Buffer,
  aindaVale: () => boolean
): Promise<void> {
  if (ATRASO_TESTE) await esperar(ATRASO_TESTE)
  if (!aindaVale()) return
  const tmp = nomeTemporario(arq)
  try {
    await gravarComSync(tmp, dados)
    if (!aindaVale()) return
    try {
      await renomearComTentativas(tmp, arq)
    } catch (e) {
      // último recurso: grava direto no arquivo (não é atômico, mas não perde a alteração)
      console.warn('Não consegui renomear', tmp, '->', arq, '; gravando direto.', e)
      if (aindaVale()) await gravarComSync(arq, dados)
    }
  } finally {
    // some com o .tmp se ele sobrou (rename falhou, ou a própria gravação dele falhou)
    await fs.unlink(tmp).catch(() => undefined)
  }
}

/** espera terminarem as gravações já pedidas para esse arquivo (dando certo ou não).
 *  Ler depois disso garante ver a versão mais nova (ex.: mover blocos entre páginas). */
export function aguardarFila(arq: string): Promise<void> {
  return (filas.get(chaveDaFila(arq)) ?? Promise.resolve()).catch(() => undefined)
}

/** grava o arquivo com segurança; chamadas para o mesmo arquivo entram numa fila */
export function gravarAtomico(arq: string, dados: string | Buffer): Promise<void> {
  const chave = chaveDaFila(arq)
  const versao = ++ultimaVersao
  naoGravados.set(chave, { arq, dados, versao })
  const aindaVale = (): boolean =>
    !bloqueados.has(chave) && (gravadoNaHora.get(chave) ?? 0) < versao
  const anterior = filas.get(chave) ?? Promise.resolve()
  // espera a anterior terminar (dando certo ou não) e só então grava
  const atual = anterior
    .catch(() => undefined)
    .then(async () => {
      if (bloqueados.has(chave)) {
        console.warn('Gravação ignorada: o arquivo foi excluído de vez', arq)
        return
      }
      if (aindaVale()) await gravarAgora(arq, dados, aindaVale)
    })
  filas.set(chave, atual)
  // fila vazia: tira dos mapas para não acumular caminhos
  const limpar = (): void => {
    if (filas.get(chave) === atual) filas.delete(chave)
    if (naoGravados.get(chave)?.versao === versao) naoGravados.delete(chave)
  }
  atual.then(limpar, limpar)
  return atual
}

/** copia um arquivo com segurança: copia para um .tmp ao lado, força para o disco e renomeia.
 *  Uma cópia interrompida nunca fica com o nome final. */
export async function copiarAtomico(origem: string, destino: string): Promise<void> {
  const tmp = nomeTemporario(destino)
  try {
    await fs.copyFile(origem, tmp)
    const h = await fs.open(tmp, 'r+')
    try {
      await h.sync()
    } finally {
      await h.close()
    }
    await renomearComTentativas(tmp, destino)
  } finally {
    await fs.unlink(tmp).catch(() => undefined)
  }
}

/** grava sem esperar nada (síncrono): temporário + fsync + renomear; se o renomear falhar,
 *  grava direto */
function gravarSincrono(arq: string, dados: string | Buffer): void {
  const escrever = (destino: string): void => {
    const fd = openSync(destino, 'w')
    try {
      const buf = typeof dados === 'string' ? Buffer.from(dados, 'utf8') : dados
      let feito = 0
      while (feito < buf.length) feito += writeSync(fd, buf, feito, buf.length - feito)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  }
  const tmp = nomeTemporario(arq)
  try {
    escrever(tmp)
    try {
      renameSync(tmp, arq)
    } catch {
      escrever(arq)
    }
  } finally {
    try {
      unlinkSync(tmp)
    } catch {
      /* já foi renomeado */
    }
  }
}

/** O Windows vai encerrar o app (session-end): grava agora, de forma síncrona, a versão mais
 *  nova de cada arquivo que ainda está na fila. As gravações da fila que vierem depois veem que
 *  já foram gravadas e não fazem nada. Devolve quantos arquivos gravou. */
export function gravarPendentesSincrono(): number {
  let n = 0
  for (const [chave, p] of [...naoGravados]) {
    if (bloqueados.has(chave)) continue
    try {
      gravarSincrono(p.arq, p.dados)
      gravadoNaHora.set(chave, p.versao)
      naoGravados.delete(chave)
      n++
    } catch (e) {
      console.error('Não consegui gravar na hora', p.arq, (e as Error)?.message ?? e)
    }
  }
  return n
}

/** página excluída de vez: nenhuma gravação desse arquivo (na fila ou futura) acontece mais */
export function bloquearArquivo(arq: string): void {
  bloqueados.add(chaveDaFila(arq))
}

/** Desfazer de uma página vazia apagada de vez: aquele arquivo volta a poder ser gravado */
export function liberarArquivo(arq: string): void {
  bloqueados.delete(chaveDaFila(arq))
}

/** restaurar um backup pode trazer de volta páginas excluídas: elas voltam a poder ser gravadas */
export function liberarArquivos(): void {
  bloqueados.clear()
}
