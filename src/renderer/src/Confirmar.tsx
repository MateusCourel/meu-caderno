import { createRoot } from 'react-dom/client'
import CaixaConfirmar from './CaixaConfirmar'
import type { OpcoesConfirmar } from './CaixaConfirmar'

/* funções para abrir a caixa de confirmação do app (o componente fica em CaixaConfirmar.tsx):
     const ok = await confirmar({ titulo, texto, confirmar: 'Escolher pasta', perigo: true })
     await avisar({ titulo, texto }) */
export type { OpcoesConfirmar }

/* o foco volta para onde estava. Quem abriu a caixa pode estar desativado enquanto ela está aberta
   (as Configurações desativam os botões durante a tarefa): espera ele voltar, por até ~0,5 s.
   Se nesse meio-tempo o foco foi para outro lugar (outra caixa, um campo), não mexe. */
function devolverFoco(el: HTMLElement, tentativas = 30): void {
  if (!el.isConnected) return
  const ativo = document.activeElement
  if (ativo && ativo !== document.body && ativo !== el) return
  if ((el as HTMLButtonElement).disabled) {
    if (tentativas > 0) setTimeout(() => devolverFoco(el, tentativas - 1), 16)
    return
  }
  el.focus({ preventScroll: true })
}

/* uma caixa por vez: um pedido novo enquanto outra está aberta espera a anterior fechar */
let fila: Promise<unknown> = Promise.resolve()

/** abre a caixa de confirmação do app; resolve true (botão principal) ou false (cancelar, Esc,
 *  clique fora) */
export function confirmar(opcoes: OpcoesConfirmar): Promise<boolean> {
  const vez = fila.then(
    () =>
      new Promise<boolean>((resolver) => {
        const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const host = document.createElement('div')
        host.className = 'host-confirmar'
        document.body.appendChild(host)
        const raiz = createRoot(host)
        let respondido = false
        const responder = (ok: boolean): void => {
          if (respondido) return
          respondido = true
          // desmonta fora do clique que está sendo tratado pelo próprio React desta caixa
          queueMicrotask(() => {
            raiz.unmount()
            host.remove()
            if (antes) devolverFoco(antes)
          })
          resolver(ok)
        }
        raiz.render(<CaixaConfirmar opcoes={opcoes} responder={responder} />)
      })
  )
  fila = vez.catch(() => undefined)
  return vez
}

/** aviso com um botão só (no lugar do alert) */
export async function avisar(opcoes: Omit<OpcoesConfirmar, 'cancelar' | 'perigo'>): Promise<void> {
  await confirmar({ confirmar: 'OK', ...opcoes, cancelar: null })
}
