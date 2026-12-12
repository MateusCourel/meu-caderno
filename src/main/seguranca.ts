import { app, ipcMain, shell } from 'electron'
import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent, Session } from 'electron'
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

/* o link pode sair do app? (só https://, http:// e mailto:) */
export function linkExterno(url: string): boolean {
  try {
    return PROTOCOLOS_EXTERNOS.has(new URL(url).protocol)
  } catch {
    return false // URL inválida
  }
}

/* abre fora do app, mas só links https://, http:// e mailto: (também usado pelo "Abrir link"
   do menu do botão direito, menuContexto.ts) */
export function abrirNoNavegador(url: string): void {
  if (linkExterno(url)) shell.openExternal(url).catch(() => undefined)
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

/* =========================================================
   PERMISSÕES DO NAVEGADOR (câmera, microfone, notificações...)
   O Electron libera quase tudo por padrão. Aqui é o contrário: tudo negado, menos o que o app
   usa de verdade, e só para a própria interface do app:
   - clipboard-sanitized-write: copiar (botão "Copiar" do código, "Copiar texto" do menu ⠿,
     Assistente). Colar não precisa de permissão (é o Ctrl+V normal, evento "paste");
     LER a área de transferência por código (clipboard-read) continua negado
   - fullscreen: tela cheia do player de vídeo
   Vale para a sessão inteira: a janela principal e a janela invisível do PDF.
   ========================================================= */
const PERMISSOES_LIBERADAS = new Set(['clipboard-sanitized-write', 'fullscreen'])

const liberada = (permissao: string, url: string | undefined): boolean =>
  PERMISSOES_LIBERADAS.has(permissao) && !!url && urlDoApp(url)

export function protegerPermissoes(sessao: Session): void {
  // pedidos (getUserMedia, Notification.requestPermission, geolocalização, MIDI, tela cheia...)
  sessao.setPermissionRequestHandler((wc, permissao, responder, detalhes) => {
    responder(liberada(permissao, detalhes.requestingUrl || wc?.getURL()))
  })
  // consultas (navigator.permissions.query e as checagens internas do Chromium)
  sessao.setPermissionCheckHandler((wc, permissao, _origem, detalhes) =>
    liberada(permissao, detalhes.requestingUrl || wc?.getURL())
  )
  // USB, serial e HID: nenhum aparelho
  sessao.setDevicePermissionHandler(() => false)
  sessao.on('select-usb-device', (e, _d, responder) => {
    e.preventDefault()
    responder()
  })
  sessao.on('select-serial-port', (e, _portas, _wc, responder) => {
    e.preventDefault()
    responder('')
  })
  sessao.on('select-hid-device', (e, _d, responder) => {
    e.preventDefault()
    responder()
  })
  // captura de tela (getDisplayMedia): sempre recusada
  sessao.setDisplayMediaRequestHandler((_pedido, responder) => responder({}))
}
