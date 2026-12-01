import { createElement } from 'react'
import { defaultProps } from '@blocknote/core'
import { createReactBlockSpec } from '@blocknote/react'
import { Destaque, DestaqueExterno } from './BlocoDestaque'
import type { PropsDestaque } from './BlocoDestaque'
import { EMOJI_PADRAO } from './destaqueBase'

/* =========================================================
   BLOCO "DESTAQUE" (callout do Notion) — tipo "callout"
   - emoji à esquerda (padrão 💡) + texto com formatação à direita; aceita filhos (Tab)
   - fundo cinza claro por padrão; "Cores" (⠿ e barra) troca o fundo e o texto
   - clicar no emoji abre a grade de emojis (a mesma do ícone da página); a troca é
     um passo no Ctrl+Z (BlocoDestaque.tsx)
   - Enter no fim cria um parágrafo normal e Backspace no começo vira parágrafo: é o
     comportamento padrão do BlockNote para blocos novos (splitKeepsType: false,
     resetsTo: paragraph), por isso não há atalhos próprios aqui
   - fora do editor (HTML/PDF, colar em outro programa, Markdown) vira uma citação com o
     emoji no começo: "> 💡 texto"
   ========================================================= */

export const criarBlocoDestaque = createReactBlockSpec(
  {
    type: 'callout',
    propSchema: {
      textColor: defaultProps.textColor,
      backgroundColor: defaultProps.backgroundColor,
      emoji: { default: EMOJI_PADRAO }
    },
    content: 'inline'
  },
  {
    meta: { isolating: false },
    render: (p) => createElement(Destaque, p as unknown as PropsDestaque),
    toExternalHTML: (p) => createElement(DestaqueExterno, p as unknown as PropsDestaque)
  }
)
