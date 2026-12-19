/* =========================================================
   NOVIDADES DE CADA VERSÃO (janela "Novidades da versão", PainelNovidades.tsx)
   Em português simples, para quem usa o app. A versão mais nova primeiro. Ao subir a versão no
   package.json, acrescente aqui a lista dela: a janela aparece uma vez para quem atualizar.
   ========================================================= */

export interface Novidade {
  versao: string
  itens: string[]
}

export const NOVIDADES: Novidade[] = [
  {
    versao: '1.2.0',
    itens: [
      'Fundo forte: além dos fundos claros, o seletor de cor tem 9 cores de fundo mais vivas, para o texto, os blocos e os destaques. A letra muda sozinha para continuar fácil de ler.',
      'Prévia da cor: passe o mouse (ou as setas do teclado) pelas cores e veja na hora como fica. Só o clique aplica.',
      'Um trecho pintado agora é um retângulo só, mesmo com negrito, itálico ou link no meio, e o fundo do texto aparece sempre por cima do fundo do bloco.',
      'No Word, blocos pintados seguidos ficam separados, como no app.',
      'Links: passe o mouse num link e veja o endereço antes de abrir.',
      'Capas: a Galeria lembra a última busca de cada página.',
      'Procurar na página (Ctrl+F): a barra cabe na janela também com o zoom alto ou a janela estreita.',
      'Esta janela de novidades, que aparece uma vez a cada versão nova (e fica no Ctrl+K e nas Configurações).'
    ]
  },
  {
    versao: '1.1.1',
    itens: [
      'Zoom: Ctrl + roda do mouse, Ctrl + e Ctrl − aumentam ou diminuem (de 50% a 200%) e Ctrl 0 volta a 100%. O zoom escolhido fica guardado.',
      'Ctrl+Z e Ctrl+Y funcionam também na barra de formatação e depois de clicar numa área vazia.',
      'Tema escuro: barras de rolagem escuras.',
      'Correção: "Abrir a pasta dos registros" abre a pasta certa na versão da Microsoft Store.'
    ]
  }
]

/** compara "1.2.0" com "1.1.1": > 0 se a é mais nova */
export function compararVersoes(a: string, b: string): number {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}

/** as listas a mostrar: depois de `desde` até a versão do app (null = todas até a do app) */
export const novidadesEntre = (desde: string | null, versao: string): Novidade[] =>
  NOVIDADES.filter(
    (n) =>
      compararVersoes(n.versao, versao) <= 0 && (!desde || compararVersoes(n.versao, desde) > 0)
  )

export const LINK_VERSOES = 'https://github.com/MateusCourel/meu-caderno/releases'
