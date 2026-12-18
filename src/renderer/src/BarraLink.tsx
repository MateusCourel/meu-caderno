import {
  DeleteLinkButton,
  EditLinkButton,
  LinkToolbar,
  LinkToolbarController,
  OpenLinkButton
} from '@blocknote/react'
import type { FloatingUIOptions, LinkToolbarProps } from '@blocknote/react'

/* =========================================================
   BARRINHA DO LINK (mouse em cima do link, ou cursor dentro dele)
   A do BlockNote (Editar, abrir, remover), com o endereço na frente. O endereço é só TEXTO: não é
   clicável, nada é buscado na internet. "Abrir" continua pelo processo principal, que só deixa
   sair http, https e mailto (main/seguranca.ts).
   ========================================================= */

/* os mesmos que o app abre (PROTOCOLOS_EXTERNOS em main/seguranca.ts) */
const PROTOCOLOS = new Set(['http:', 'https:', 'mailto:'])

/* caracteres invisíveis, de controle ou que invertem a ordem do texto: num endereço só serviriam
   para mostrar uma coisa e ser outra. Aparecem codificados (%E2%80%AE) */
const INVISIVEIS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

/** endereço para mostrar. http, https e mailto: como está. Qualquer outro tipo (javascript:,
 *  file:, sem protocolo...): com o aviso de que é outro tipo, cortado se for enorme (data:) */
function enderecoParaMostrar(url: string): string {
  const limpo = url.replace(INVISIVEIS, (c) => encodeURIComponent(c))
  try {
    if (PROTOCOLOS.has(new URL(url).protocol)) return limpo
  } catch {
    /* sem protocolo ou inválido */
  }
  return 'Outro tipo de link: ' + (limpo.length > 300 ? limpo.slice(0, 300) + '…' : limpo)
}

function Barra(props: LinkToolbarProps): React.JSX.Element {
  const endereco = enderecoParaMostrar(props.url)
  return (
    <LinkToolbar {...props}>
      {/* o corte com "…" é só no CSS: o leitor de tela lê o endereço inteiro */}
      <span className="barra-link-endereco" title={endereco}>
        <span className="so-leitor">Endereço do link: </span>
        {endereco}
      </span>
      <EditLinkButton
        url={props.url}
        text={props.text}
        range={props.range}
        setToolbarOpen={props.setToolbarOpen}
        setToolbarPositionFrozen={props.setToolbarPositionFrozen}
      />
      <OpenLinkButton url={props.url} />
      <DeleteLinkButton range={props.range} setToolbarOpen={props.setToolbarOpen} />
    </LinkToolbar>
  )
}

/* lugar da barrinha: acima do link, como no BlockNote (embaixo se não couber), mas sem sair da
   janela dos lados — com o endereço ela ficou mais larga, e um link perto da borda direita (ou um
   zoom alto) a cortaria */
const DISTANCIA = 10
const MARGEM = 8
const OPCOES: FloatingUIOptions = {
  useFloatingOptions: {
    middleware: [
      {
        name: 'dentroDaJanela',
        fn: ({ rects, elements }) => {
          const link = elements.reference.getBoundingClientRect()
          const { width, height } = rects.floating
          const acima = link.top - height - DISTANCIA
          const topo = acima >= 0 ? acima : link.bottom + DISTANCIA
          const esquerda = Math.max(
            MARGEM,
            Math.min(link.left, document.documentElement.clientWidth - MARGEM - width)
          )
          // da janela para as coordenadas do elemento flutuante
          return {
            x: rects.reference.x + esquerda - link.left,
            y: rects.reference.y + topo - link.top
          }
        }
      }
    ]
  }
}

export default function BarraLink(): React.JSX.Element {
  return <LinkToolbarController linkToolbar={Barra} floatingUIOptions={OPCOES} />
}
