import { app, ipcMain, shell } from 'electron'
import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'

/* =========================================================
   SEGURANÇA DA JANELA E DO IPC
   - A janela só pode mostrar a própria interface do app
   - Só a interface do app pode chamar a "ponte" (window.api)
   ========================================================= */

/* arquivo da interface empacotada (o mesmo que a janela abre com loadFile) */
export const caminhoIndexHtml = join(__dirname, '../renderer/index.html')

/* no modo dev (npm run dev) a interface vem do servidor do Vite */
export function urlDev(): string | null {
  const url = process.env['ELECTRON_RENDERER_URL']
  return !app.isPackaged && url ? url : null
}

/* a URL é da interface do app? (file:// do index.html ou, no dev, a origem do Vite) */
export function urlDoApp(url: string): boolean {
  try {
    const alvo = new URL(url)
    const dev = urlDev()
    if (dev) return alvo.origin === new URL(dev).origin
    if (alvo.protocol !== 'file:') return false
    const a = resolve(fileURLToPath(alvo)) // ignora ?busca e #âncora
    const b = resolve(caminhoIndexHtml)
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
  } catch {
    return false
  }
}

/* quem chamou o IPC é o quadro principal da interface do app? */
function remetenteOk(e: IpcMainInvokeEvent | IpcMainEvent): boolean {
  const quadro = e.senderFrame
  return !!quadro && !quadro.parent && urlDoApp(quadro.url)
}

type Tratador = (e: IpcMainInvokeEvent, ...args: any[]) => unknown // eslint-disable-line @typescript-eslint/no-explicit-any

/* igual a ipcMain.handle, mas recusa chamadas que não vêm da interface do app */
export function tratar(canal: string, fn: Tratador): void {
  ipcMain.handle(canal, (e, ...args) => {
    if (!remetenteOk(e)) {
      console.warn(`IPC recusado (${canal}) vindo de`, e.senderFrame?.url ?? 'quadro desconhecido')
      throw new Error('Remetente não autorizado')
    }
    return fn(e, ...args)
  })
}

/* igual a ipcMain.on, com a mesma verificação (mensagens sem resposta) */
export function ouvir(canal: string, fn: (e: IpcMainEvent, ...args: unknown[]) => void): void {
  ipcMain.on(canal, (e, ...args) => {
    if (!remetenteOk(e)) {
      console.warn(`IPC recusado (${canal}) vindo de`, e.senderFrame?.url ?? 'quadro desconhecido')
      return
    }
    fn(e, ...args)
  })
}

/* protocolos que podem sair do app (navegador ou programa de e-mail); o resto é ignorado */
const PROTOCOLOS_EXTERNOS = new Set(['https:', 'http:', 'mailto:'])

/* abre fora do app, mas só links https://, http:// e mailto: */
function abrirNoNavegador(url: string): void {
  try {
    if (PROTOCOLOS_EXTERNOS.has(new URL(url).protocol))
      shell.openExternal(url).catch(() => undefined)
  } catch {
    /* URL inválida: ignora */
  }
}

/* impede a janela de sair da interface do app e de abrir janelas novas.
   `abrirAnexo`: o que fazer com cofre://anexo/... (o botão "Baixar" do bloco de arquivo usa
   window.open): abre do jeito seguro (anexos.ts), nunca dentro do app */
export function protegerJanela(win: BrowserWindow, abrirAnexo?: (url: string) => void): void {
  // window.open / target="_blank": nunca abre dentro do app; http(s)/mailto vão para fora
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (abrirAnexo && url.startsWith('cofre://anexo/')) abrirAnexo(url)
    else abrirNoNavegador(url)
    return { action: 'deny' }
  })

  // clique em link, arrastar e soltar um arquivo ou link, location.href = ...
  win.webContents.on('will-navigate', (e) => {
    if (urlDoApp(e.url)) return // recarregar a própria interface continua permitido
    e.preventDefault()
    if (e.isMainFrame) abrirNoNavegador(e.url)
  })

  // redirecionamento no meio de uma navegação: só bloqueia
  win.webContents.on('will-redirect', (e) => {
    if (urlDoApp(e.url)) return
    e.preventDefault()
  })
}
