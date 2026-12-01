import { createElement } from 'react'
import { createReactBlockSpec } from '@blocknote/react'
import { BlocoPagina, PaginaExterna } from './blocoPagina'
import type { PropsPagina } from './blocoPagina'

/* =========================================================
   BLOCO "PÁGINA" (subpágina) — tipo "pagina", sem texto, guarda só o id da página na prop
   "pagina". Peças visuais em blocoPagina.tsx; ações (menu "/", Transformar em, Excluir) em
   acoesPagina.ts; o lado do índice em subpaginas.ts.
   ========================================================= */

export const criarBlocoPagina = createReactBlockSpec(
  {
    type: 'pagina',
    propSchema: { pagina: { default: '' } },
    content: 'none'
  },
  {
    render: (p) => createElement(BlocoPagina, p as unknown as PropsPagina),
    toExternalHTML: (p) => createElement(PaginaExterna, p as unknown as PropsPagina)
  }
)
