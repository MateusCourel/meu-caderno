import { useSyncExternalStore } from 'react'

/* estado da atualização automática (main/atualizacao.ts), guardado aqui para a tela toda:
   lido uma vez (o aviso o pede logo na abertura do app) e atualizado a cada mudança que o main
   avisa. Assim as Configurações já abrem com a seção Atualizações pronta (sem a seção aparecer
   um instante depois e empurrar o painel). */
let atual: InfoAtualizacao | null = null
let iniciado = false
const ouvintes = new Set<() => void>()

function mudar(info: InfoAtualizacao): void {
  atual = info
  for (const o of ouvintes) o()
}

function iniciar(): void {
  if (iniciado) return
  iniciado = true
  window.api.aoMudarAtualizacao(mudar)
  // um aviso do main que chegue antes desta leitura vale mais (é mais novo)
  void window.api.atualizacaoEstado().then((i) => {
    if (!atual) mudar(i)
  })
}

export function useAtualizacao(): InfoAtualizacao | null {
  return useSyncExternalStore(
    (o) => {
      iniciar()
      ouvintes.add(o)
      return () => ouvintes.delete(o)
    },
    () => atual
  )
}

/** "Reiniciar e atualizar": o main salva tudo (como ao fechar) antes de instalar.
 *  Devolve true se o app vai fechar para instalar. */
export async function instalarAtualizacao(): Promise<boolean> {
  try {
    return (await window.api.atualizacaoInstalar()) === 'instalando'
  } catch {
    return false
  }
}
