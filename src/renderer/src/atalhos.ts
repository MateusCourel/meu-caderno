/* =========================================================
   LISTA DOS ATALHOS DO TECLADO (painel "Atalhos do teclado": F1, Ctrl+/, Ctrl+K e Configurações)
   É o ÚNICO lugar com a lista: mudou um atalho no código, mude aqui também.
   Cada um foi conferido no código (onde está, entre parênteses):
   - Geral: App.tsx (Ctrl+N, Ctrl+K/Ctrl+P, Ctrl+,, F1, Ctrl+/, Ctrl+Shift+E), Editor.tsx (Ctrl+F, Ctrl+J),
     BarraProcurar.tsx (F3/Shift+F3), main/zoom.ts e AvisoZoom.tsx (zoom: Ctrl+roda, Ctrl+=/+/-/0)
   - Editor: BlockNote/Tiptap (negrito Mod-b, itálico Mod-i, sublinhado Mod-u, código Mod-e,
     tachado Mod-Shift-s, listas Mod-Shift-6/7/8/9, Tab/Shift-Tab, Shift-Mod-ArrowUp/Down,
     Mod-z, Mod-y e Shift-Mod-z), Editor.tsx (Ctrl+D), selecaoBlocos.ts (Ctrl+Shift+P),
     codigo.ts e divisor.ts (Markdown no começo da linha). Os Ctrl+Alt do BlockNote foram
     tirados (AltGr no teclado ABNT2, codigo.ts) e por isso não aparecem
   - Blocos: selecaoBlocos.ts (clique, Ctrl+clique e Shift+clique no ⠿, Del, Ctrl+C/X/D,
     Enter, Esc)
   - Botão direito: main/menuContexto.ts
   ========================================================= */

/** painéis e caixas que ficam por cima do caderno: com um deles aberto, os atalhos globais
 *  (F1, Ctrl+/, F3) não agem (Configurações e Assistente = .fundo-modal; Ctrl+K e "Mover
 *  para…" = .fundo-paleta; caixa de confirmação; painéis como o de atalhos = .fundo-painel) */
export const PAINEIS_POR_CIMA = '.fundo-modal, .fundo-paleta, .fundo-confirmar, .fundo-painel'

export type GrupoAtalho = 'Geral' | 'Editor' | 'Blocos (⠿)' | 'Botão direito'

export interface Atalho {
  /** teclas, cada uma num <kbd> ("Ctrl+K" vira Ctrl + K); várias opções separadas por " ou " */
  teclas: string
  descricao: string
  grupo: GrupoAtalho
}

export const GRUPOS_ATALHOS: GrupoAtalho[] = ['Geral', 'Editor', 'Blocos (⠿)', 'Botão direito']

export const ATALHOS: Atalho[] = [
  { grupo: 'Geral', teclas: 'Ctrl+N', descricao: 'Nova página' },
  {
    grupo: 'Geral',
    teclas: 'Ctrl+K ou Ctrl+P',
    descricao: 'Buscar em todas as páginas e comandos'
  },
  { grupo: 'Geral', teclas: 'Ctrl+F', descricao: 'Procurar na página aberta' },
  {
    grupo: 'Geral',
    teclas: 'F3 ou Shift+F3',
    descricao: 'Próximo / anterior resultado do Procurar na página'
  },
  { grupo: 'Geral', teclas: 'Ctrl+,', descricao: 'Configurações' },
  { grupo: 'Geral', teclas: 'Ctrl+J', descricao: 'Assistente de IA (com uma página aberta)' },
  { grupo: 'Geral', teclas: 'F1 ou Ctrl+/', descricao: 'Esta lista de atalhos' },
  { grupo: 'Geral', teclas: 'Esc', descricao: 'Fechar o painel, a busca ou o menu aberto' },
  {
    grupo: 'Geral',
    teclas: 'Ctrl+Shift+E',
    descricao: 'Ir para a barra lateral (lá, Esc volta para a página)'
  },
  {
    grupo: 'Geral',
    teclas: 'Ctrl++ ou Ctrl+roda do mouse para cima',
    descricao: 'Aumentar o zoom (a tecla +/= ao lado do Backspace ou o + do teclado numérico)'
  },
  {
    grupo: 'Geral',
    teclas: 'Ctrl+- ou Ctrl+roda do mouse para baixo',
    descricao: 'Diminuir o zoom (de 50% a 200%)'
  },
  { grupo: 'Geral', teclas: 'Ctrl+0', descricao: 'Voltar o zoom para 100%' },

  {
    grupo: 'Editor',
    teclas: 'Ctrl+Z',
    descricao: 'Desfazer (logo depois de criar uma página, com ela ainda vazia: desfaz a criação)'
  },
  {
    grupo: 'Editor',
    teclas: 'Ctrl+Y ou Ctrl+Shift+Z',
    descricao: 'Refazer (logo depois de desfazer a criação de uma página: traz a página de volta)'
  },
  { grupo: 'Editor', teclas: 'Ctrl+B', descricao: 'Negrito' },
  { grupo: 'Editor', teclas: 'Ctrl+I', descricao: 'Itálico' },
  { grupo: 'Editor', teclas: 'Ctrl+U', descricao: 'Sublinhado' },
  { grupo: 'Editor', teclas: 'Ctrl+Shift+S', descricao: 'Tachado' },
  { grupo: 'Editor', teclas: 'Ctrl+E', descricao: 'Código (no meio do texto)' },
  { grupo: 'Editor', teclas: '/', descricao: 'Menu de blocos (título, lista, imagem, tabela…)' },
  {
    grupo: 'Editor',
    teclas: '# ou ## ou ###',
    descricao: 'No começo da linha, seguido de espaço: título 1, 2 ou 3'
  },
  { grupo: 'Editor', teclas: 'Ctrl+Shift+8', descricao: 'Lista com marcadores' },
  { grupo: 'Editor', teclas: 'Ctrl+Shift+7', descricao: 'Lista numerada' },
  { grupo: 'Editor', teclas: 'Ctrl+Shift+9', descricao: 'Lista de tarefas' },
  { grupo: 'Editor', teclas: 'Ctrl+Shift+6', descricao: 'Lista expansível' },
  {
    grupo: 'Editor',
    teclas: 'Tab ou Shift+Tab',
    descricao: 'Aumentar / diminuir o recuo do bloco'
  },
  {
    grupo: 'Editor',
    teclas: 'Ctrl+Shift+↑ ou Ctrl+Shift+↓',
    descricao: 'Mover o bloco para cima / para baixo'
  },
  { grupo: 'Editor', teclas: 'Ctrl+D', descricao: 'Duplicar o bloco' },
  { grupo: 'Editor', teclas: 'Ctrl+Shift+P', descricao: 'Mover o bloco para outra página' },

  {
    grupo: 'Blocos (⠿)',
    teclas: 'Clique no ⠿',
    descricao: 'Selecionar o bloco e abrir o menu dele'
  },
  {
    grupo: 'Blocos (⠿)',
    teclas: 'Ctrl+clique no ⠿',
    descricao: 'Somar (ou tirar) um bloco da seleção'
  },
  { grupo: 'Blocos (⠿)', teclas: 'Shift+clique no ⠿', descricao: 'Selecionar uma faixa de blocos' },
  { grupo: 'Blocos (⠿)', teclas: 'Arrastar o ⠿', descricao: 'Mudar o bloco de lugar' },
  {
    grupo: 'Blocos (⠿)',
    teclas: 'Ctrl+C ou Ctrl+X',
    descricao: 'Copiar / recortar os blocos selecionados'
  },
  { grupo: 'Blocos (⠿)', teclas: 'Del', descricao: 'Excluir os blocos selecionados' },
  { grupo: 'Blocos (⠿)', teclas: 'Enter', descricao: 'Voltar a editar o texto do bloco' },
  { grupo: 'Blocos (⠿)', teclas: 'Esc', descricao: 'Tirar a seleção de blocos' },

  {
    grupo: 'Botão direito',
    teclas: 'Numa palavra sublinhada',
    descricao: 'Sugestões do corretor e "Adicionar ao dicionário"'
  },
  {
    grupo: 'Botão direito',
    teclas: 'No texto',
    descricao: 'Desfazer, refazer, recortar, copiar, colar e colar sem formatação'
  },
  {
    grupo: 'Botão direito',
    teclas: 'Numa imagem',
    descricao: 'Salvar imagem como (PNG, JPEG ou WebP) e copiar imagem'
  },
  { grupo: 'Botão direito', teclas: 'Num link', descricao: 'Abrir o link e copiar o endereço' }
]

/** "Ctrl+Shift+P" -> ["Ctrl", "Shift", "P"]; "Ctrl+," -> ["Ctrl", ","]; descrições de mouse
 *  ("Clique no ⠿", "Numa imagem") ficam inteiras */
export function partesDaTecla(tecla: string): string[] {
  if (/\s/.test(tecla) && !/^Ctrl\+|^Shift\+/.test(tecla)) return [tecla]
  const m = /^(.*?)\+(clique no ⠿)$/.exec(tecla)
  if (m) return [...partesDaTecla(m[1]), m[2]]
  return tecla.split(/\+(?=.)/)
}
