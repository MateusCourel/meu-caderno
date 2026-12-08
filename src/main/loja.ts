import { app } from 'electron'

/* =========================================================
   VERSÃO DA MICROSOFT STORE (pacote MSIX/AppX)
   - process.windowsStore é true quando o app roda pelo pacote da Store
   - Na Store: a própria Store atualiza o app (o electron-updater fica totalmente desligado:
     nem é carregado), não existe versão portátil e o ID do app (AUMID) vem do pacote
   - Pastas: o cofre (Documentos) e o backup (OneDrive/Documentos) são pastas reais, iguais às
     da versão do GitHub. A pasta de configurações (%APPDATA%\meu-caderno) é virtualizada pelo
     Windows: ver docs/loja/LOJA.md, seção "Onde ficam os dados na versão da Store"
   ========================================================= */

/** SÓ PARA OS TESTES: fora do app empacotado e com MEU_CADERNO_TESTE_LOJA=1, a interface e o
 *  atualizador se comportam como na Store. As PASTAS não mudam (o teste continua portátil, com o
 *  cofre no scratchpad). No app empacotado isso nunca vale, nem com a variável. */
const SIMULADA = !app.isPackaged && process.env.MEU_CADERNO_TESTE_LOJA === '1'

/** roda pelo pacote da Microsoft Store de verdade */
export const NA_LOJA_REAL = process.windowsStore === true

/** comportamento da Store (atualizações e textos): real ou simulado no teste */
export const DA_LOJA = NA_LOJA_REAL || SIMULADA

if (SIMULADA) console.log('[loja] modo de teste: simulando a versão da Microsoft Store')

/** pasta da versão portátil (ao lado do .exe) ou null. Na Store não existe versão portátil. */
export function pastaPortatil(): string | null {
  if (NA_LOJA_REAL) return null
  return process.env.PORTABLE_EXECUTABLE_DIR || null
}
