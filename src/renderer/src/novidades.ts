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
    versao: '1.3.0',
    itens: [
      'Marca-texto mais bonito: o fundo do texto ganhou uma pequena folga antes da primeira e depois da última letra, e cobre as letras inteiras (as pernas do g, j, p, q, y e os acentos) sem encostar nas linhas de cima e de baixo. O texto não sai do lugar. Vale também para o HTML e o PDF exportados.',
      'Página com algum conteúdo estranho (vindo de outro app, de uma versão diferente ou de um arquivo mexido à mão) não deixa mais o editor em branco: o app mostra tudo o que consegue e avisa o que ficou de fora. Nada é apagado, nem quando você edita o resto da página.',
      'App menor: o instalador e a versão portátil ficaram bem mais leves, sem mudar nada no uso.',
      'A roda do mouse em cima de uma janela (Novidades, Atalhos, Configurações, Licenças…) rola só a janela, nunca a página de trás. A lista comprida das Novidades agora rola até o fim.',
      'Marca-texto: onde a linha quebra, o fundo passa um pouquinho da última letra e começa um pouquinho antes da primeira letra da linha de baixo, com o corte reto.',
      'Configurações › Cofre › “Procurar anexos sem uso”: acha imagens e arquivos que nenhuma página usa mais e os guarda numa quarentena dentro do cofre. Nada é apagado sem você pedir, e dá para devolver tudo.'
    ]
  },
  {
    versao: '1.2.0',
    itens: [
      'Fundo forte: além dos fundos claros, o seletor de cor tem 9 cores de fundo mais vivas, para o texto, os blocos e os destaques. A letra muda sozinha para continuar fácil de ler.',
      'Prévia da cor: passe o mouse (ou as setas do teclado) pelas cores e veja na hora como fica. Só o clique aplica.',
      'Um trecho pintado agora é um retângulo só, mesmo com negrito, itálico ou link no meio, e o fundo do texto aparece sempre por cima do fundo do bloco.',
      'No Word, blocos pintados seguidos ficam separados, como no app.',
      'Links: passe o mouse num link e veja o endereço antes de abrir.',
      'Capas: a Galeria lembra a última busca de cada página.',
      'Capas: arraste uma imagem do computador ou do navegador direto para a janela da capa. A aba "Link" agora se chama "Web".',
      'Mais rápido: rolar com a roda do mouse, digitar e trocar de página ficaram mais leves, principalmente em páginas grandes e com fundos fortes.',
      'Blocos pintados de uma linha (texto, listas, tarefas, alternáveis e citações) têm a mesma altura e o mesmo espaço. O bloco alternável com fundo forte agora é pintado.',
      'Medir desempenho (Ctrl+K ou Configurações › Sobre e suporte): mede uns 20 segundos de uso e mostra um resumo só com números para copiar e mandar ao suporte. Nada é enviado sozinho.',
      'Versão portátil: depois de "Depois", o aviso só volta quando sair uma versão mais nova.',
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
