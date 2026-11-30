import { promises as fs } from 'fs'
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
   ========================================================= */

/** esperas (ms) entre as tentativas de renomear: ~1,5 s no total */
const ESPERAS_RENOMEAR = [50, 100, 200, 400, 800]

/** erros de "arquivo ocupado/bloqueado" no Windows, que costumam passar sozinhos */
const ERROS_TEMPORARIOS = new Set(['EPERM', 'EACCES', 'EBUSY'])

const filas = new Map<string, Promise<void>>()

const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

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

async function gravarAgora(arq: string, dados: string | Buffer): Promise<void> {
  const tmp = arq + '.' + randomBytes(4).toString('hex') + '.tmp'
  try {
    await gravarComSync(tmp, dados)
    try {
      await renomearComTentativas(tmp, arq)
    } catch (e) {
      // último recurso: grava direto no arquivo (não é atômico, mas não perde a alteração)
      console.warn('Não consegui renomear', tmp, '->', arq, '; gravando direto.', e)
      await gravarComSync(arq, dados)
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
  const anterior = filas.get(chave) ?? Promise.resolve()
  // espera a anterior terminar (dando certo ou não) e só então grava
  const atual = anterior.catch(() => undefined).then(() => gravarAgora(arq, dados))
  filas.set(chave, atual)
  // fila vazia: tira do mapa para não acumular caminhos
  const limpar = (): void => {
    if (filas.get(chave) === atual) filas.delete(chave)
  }
  atual.then(limpar, limpar)
  return atual
}
