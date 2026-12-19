import { app } from 'electron'
import { versaoOu } from './versoes'

/* =========================================================
   "NOVIDADES DA VERSÃO" (1.2, rodada 1b): o processo principal só diz a versão do app e qual foi a
   última vista (guardada na configuração do app, nunca no cofre; regras em versoes.ts). O texto
   das novidades fica na interface (renderer/src/novidades.ts).
   ========================================================= */

/** SÓ PARA OS TESTES (fora do app empacotado): MEU_CADERNO_TESTE_VERSAO=1.2.0 faz o app se
 *  apresentar com essa versão nas novidades */
const VERSAO_TESTE = app.isPackaged ? '' : process.env.MEU_CADERNO_TESTE_VERSAO || ''

/** a versão do app (a de teste, se houver e for válida) */
export const versaoDoApp = (): string => versaoOu(VERSAO_TESTE, app.getVersion())

export { compararVersoes, decidirNovidades } from './versoes'
