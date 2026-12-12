import { createRoot } from 'react-dom/client'
import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import './estilo.css'
import App from './App'
import { instalarMenuContexto } from './menuContexto'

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

createRoot(document.getElementById('root')!).render(<App />)
