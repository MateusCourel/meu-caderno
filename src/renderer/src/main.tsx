import { createRoot } from 'react-dom/client'
import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import './estilo.css'
import App from './App'
import AvisoZoom from './AvisoZoom'
import { instalarMenuContexto } from './menuContexto'
import { instalarFocoPeloMouse } from './prenderFoco'

/* Soltar um arquivo ou link fora do editor/barra lateral faria o Chromium abrir esse
   item no lugar do app. Quem aceita o arraste (editor, barra lateral) já cancela o
   evento antes; aqui só cancelamos o que sobrou, sem atrapalhar esses componentes. */
window.addEventListener('dragover', (e) => {
  if (e.defaultPrevented) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'none' // cursor de "não pode soltar aqui"
})
window.addEventListener('drop', (e) => {
  if (!e.defaultPrevented) e.preventDefault()
})

// menu do botão direito: o processo principal monta, a interface diz o que há no lugar clicado
instalarMenuContexto()

// título da página: contorno de foco só quando o foco vem pelo teclado (estilo.css)
instalarFocoPeloMouse()

// erros não tratados da interface vão para o registro local (o processo principal tira o que
// pode ser texto de página, chaves e a pasta do usuário: main/registro.ts). Nada vai à internet.
const enviarErro = (
  tipo: 'erro' | 'promessa',
  erro: unknown,
  mensagem: string,
  onde = ''
): void => {
  try {
    const e = erro instanceof Error ? erro : null
    window.api.registrarErroTela({
      tipo,
      mensagem: (e ? `${e.name}: ${e.message}` : mensagem).slice(0, 600),
      pilha: e?.stack?.slice(0, 3000),
      onde: onde.slice(0, 300)
    })
  } catch {
    /* sem registro: segue */
  }
}
window.addEventListener('error', (e) => {
  // erro de carregar imagem/arquivo (sem "error") não é erro do app
  if (!e.error && !e.message) return
  const onde = e.filename ? `${e.filename.split('/').pop()}:${e.lineno}:${e.colno}` : ''
  // throw de algo que não é Error (ex.: um texto): só o tipo, nunca o conteúdo
  const mensagem =
    e.error == null || e.error instanceof Error
      ? String(e.message ?? '')
      : `(erro do tipo ${typeof e.error}, sem o conteúdo)`
  enviarErro('erro', e.error, mensagem, onde)
})
window.addEventListener('unhandledrejection', (e) => {
  const r: unknown = e.reason
  // motivo que não é Error (um texto qualquer): só o tipo, nunca o conteúdo
  enviarErro('promessa', r, `(motivo do tipo ${r === null ? 'null' : typeof r}, sem o conteúdo)`)
})

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    {/* zoom da janela: Ctrl + roda do mouse e o aviso "110%" (as teclas: main/zoom.ts) */}
    <AvisoZoom />
  </>
)
