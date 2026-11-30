import { useSyncExternalStore } from 'react'
import type { PartialBlock } from '@blocknote/core'

/* Estado das gravações que falharam (páginas e índice).
 * Cada falha fica guardada por uma chave ('indice', 'pagina:<id>') com o motivo e uma
 * função que tenta gravar de novo. Enquanto houver falha, o App mostra uma faixa vermelha;
 * quando a gravação seguinte dá certo, a falha some sozinha. */

const ESPERA_NOVA_TENTATIVA = 5000

interface Falha {
  motivo: string
  timer: number
}

const falhas = new Map<string, Falha>()
const ouvintes = new Set<() => void>()
let foto: string[] = [] // motivos atuais (referência estável para o useSyncExternalStore)

function avisar(): void {
  foto = [...falhas.values()].map((f) => f.motivo)
  for (const o of ouvintes) o()
}

/** Tira o prefixo que o Electron põe nas mensagens de erro vindas do processo principal. */
export function motivoDoErro(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') || 'erro desconhecido'
}

/** Registra que a gravação `chave` falhou e agenda nova tentativa automática. */
export function registrarFalha(
  chave: string,
  erro: unknown,
  tentarDeNovo: () => Promise<void>
): void {
  console.error(`Falha ao salvar (${chave})`, erro)
  window.clearTimeout(falhas.get(chave)?.timer)
  const timer = window.setTimeout(() => {
    tentarDeNovo().catch(() => {}) // se falhar de novo, a própria tentativa registra outra falha
  }, ESPERA_NOVA_TENTATIVA)
  falhas.set(chave, { motivo: motivoDoErro(erro), timer })
  avisar()
}

/** Registra que a gravação `chave` deu certo: cancela a nova tentativa e tira o aviso. */
export function registrarSucesso(chave: string): void {
  const f = falhas.get(chave)
  if (!f) return
  window.clearTimeout(f.timer)
  falhas.delete(chave)
  avisar()
}

/* ---------- páginas ---------- */

/** Páginas com alteração ainda não gravada (usado ao fechar o app / trocar de cofre). */
export const pendentes = new Map<string, () => Promise<void>>()
/** Conteúdo de páginas já fechadas cuja gravação ainda não deu certo — fica na memória
 *  até gravar, e é ele (não o arquivo antigo do disco) que aparece se a página for reaberta. */
export const rascunhos = new Map<string, PartialBlock[]>()

/** Grava a página; se falhar, mostra o aviso, agenda nova tentativa e repassa o erro. */
export async function gravarPagina(id: string, doc: PartialBlock[]): Promise<void> {
  try {
    await window.api.salvarPagina(id, doc)
    registrarSucesso('pagina:' + id)
  } catch (e) {
    // a nova tentativa usa o que estiver pendente na hora (o conteúdo mais recente)
    registrarFalha('pagina:' + id, e, () => pendentes.get(id)?.() ?? Promise.resolve())
    throw e
  }
}

/** Tenta gravar todas as páginas pendentes; lança erro se alguma falhar. */
export async function salvarPendentes(): Promise<void> {
  const r = await Promise.allSettled([...pendentes.values()].map((f) => f()))
  const falha = r.find((x): x is PromiseRejectedResult => x.status === 'rejected')
  if (falha) throw new Error('Não foi possível salvar a página: ' + motivoDoErro(falha.reason))
}

/** A página foi excluída de vez: não há mais o que gravar dela. */
export function esquecerPagina(id: string): void {
  pendentes.delete(id)
  rascunhos.delete(id)
  registrarSucesso('pagina:' + id) // tira o aviso e cancela a nova tentativa
}

/* ---------- aviso na tela ---------- */

/** Motivos das falhas atuais (vazio = está tudo gravado). */
export function useFalhasSalvar(): string[] {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o)
      return () => ouvintes.delete(o)
    },
    () => foto
  )
}
