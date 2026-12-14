import { app } from 'electron'
import { readdirSync } from 'fs'
import { join } from 'path'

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

/* ---------- pasta privada do pacote (virtualização do AppData) ---------- */

/** nome do pacote (identityName do electron-builder.yml) */
const NOME_PACOTE = 'MateusCourel.MeuCaderno'

/** SÓ PARA OS TESTES (fora do app empacotado): MEU_CADERNO_TESTE_LOCALAPPDATA troca o
 *  %LOCALAPPDATA% usado para achar a pasta privada do pacote por uma pasta falsa. Na Store
 *  simulada SEM essa variável, a pasta privada nunca é procurada (o teste não lê as pastas da
 *  Store de verdade). No app empacotado nunca vale. */
const LOCALAPPDATA_TESTE = app.isPackaged ? '' : process.env.MEU_CADERNO_TESTE_LOCALAPPDATA || ''

/** %LOCALAPPDATA% onde procurar a pasta privada do pacote, ou null (fora da Store) */
function localAppData(): string | null {
  if (NA_LOJA_REAL) return process.env.LOCALAPPDATA || null
  if (SIMULADA) return LOCALAPPDATA_TESTE || null
  return null
}

/** "família" do pacote (Nome_IdDoEditor) tirada da pasta do .exe:
 *  ...\WindowsApps\MateusCourel.MeuCaderno_1.1.1.0_x64__<id>\app\Meu Caderno.exe. O nome
 *  completo do pacote é Nome_Versão_Arquitetura_IdDeRecurso_IdDoEditor, e a família (a pasta em
 *  %LOCALAPPDATA%\Packages) é Nome_IdDoEditor */
function familiaPeloExe(): string | null {
  if (!NA_LOJA_REAL) return null
  for (const parte of process.execPath.split(/[\\/]+/)) {
    const p = parte.split('_')
    if (p.length === 5 && p[0].toLowerCase() === NOME_PACOTE.toLowerCase() && p[4])
      return `${p[0]}_${p[4]}`
  }
  return null
}

/** pastas privadas do pacote que podem ter a cópia virtualizada de `relativo` (caminho dentro de
 *  %APPDATA%, ex. meu-caderno\registros): primeiro a da família tirada do .exe; depois qualquer
 *  %LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_*. Só na Store (real ou simulada no teste);
 *  fora dela, lista vazia. Nunca lança erro. */
export function pastasPrivadasDoPacote(relativo: string): string[] {
  const base = localAppData()
  if (!base) return []
  const pacotes = join(base, 'Packages')
  const familias: string[] = []
  const peloExe = familiaPeloExe()
  if (peloExe) familias.push(peloExe)
  try {
    for (const nome of readdirSync(pacotes)) {
      if (
        nome.toLowerCase().startsWith(NOME_PACOTE.toLowerCase() + '_') &&
        !familias.includes(nome)
      )
        familias.push(nome)
    }
  } catch {
    /* sem a pasta Packages: só a família do .exe (se houver) */
  }
  return familias.map((f) => join(pacotes, f, 'LocalCache', 'Roaming', relativo))
}
