/* =========================================================
   MENU DE LINGUAGEM DO BLOCO DE CÓDIGO (estilo Notion)
   - Lista flutuante presa ao document.body (fora do ProseMirror, então
     ele não intercepta os cliques nem as teclas)
   - Campo de busca no topo; setas ↑/↓, Enter escolhe, Esc fecha
   - A linguagem atual aparece marcada com ✓
   - A roda do mouse rola a lista e, no fim dela, não passa para a página (rodaNoPainel.ts)
   ========================================================= */
import { segurarRoda } from './rodaNoPainel'

export interface OpcaoLinguagem {
  id: string
  nome: string
  apelidos: string[]
}

interface Opcoes {
  ancora: HTMLElement // botão que abriu o menu (o menu aparece embaixo dele)
  opcoes: OpcaoLinguagem[]
  atual: string
  escolher: (id: string) => void
  /** chamado ao fechar; `devolverFoco` = true quando fechou por Enter/Esc (volta o cursor ao editor) */
  aoFechar: (devolverFoco: boolean) => void
}

const semAcento = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** opções que combinam com a busca (pelo nome, id ou apelido: "py", "c#", "sh"...) */
export function filtrarLinguagens(opcoes: OpcaoLinguagem[], busca: string): OpcaoLinguagem[] {
  const b = semAcento(busca)
  if (!b) return opcoes
  return opcoes.filter(
    (o) =>
      semAcento(o.nome).includes(b) ||
      o.id.includes(b) ||
      o.apelidos.some((a) => semAcento(a).startsWith(b))
  )
}

let fecharAberto: ((devolverFoco: boolean) => void) | null = null

/** fecha o menu que estiver aberto (só existe um por vez) */
export function fecharMenuLinguagem(): void {
  fecharAberto?.(false)
}

export function abrirMenuLinguagem(o: Opcoes): void {
  fecharMenuLinguagem()

  const menu = document.createElement('div')
  menu.className = 'menu-linguagem'
  menu.setAttribute('role', 'dialog')
  menu.setAttribute('aria-label', 'Escolher linguagem')

  const busca = document.createElement('input')
  busca.className = 'menu-linguagem-busca'
  busca.type = 'text'
  busca.placeholder = 'Buscar linguagem…'
  busca.setAttribute('aria-label', 'Buscar linguagem')
  busca.spellcheck = false
  busca.autocomplete = 'off'

  const lista = document.createElement('ul')
  lista.className = 'menu-linguagem-lista'
  lista.setAttribute('role', 'listbox')

  const vazio = document.createElement('div')
  vazio.className = 'menu-linguagem-vazio'
  vazio.textContent = 'Nenhuma linguagem encontrada'

  menu.append(busca, lista, vazio)
  document.body.appendChild(menu)

  let visiveis: OpcaoLinguagem[] = []
  let marcado = 0

  const desenhar = (): void => {
    visiveis = filtrarLinguagens(o.opcoes, busca.value)
    lista.replaceChildren(
      ...visiveis.map((op, i) => {
        const li = document.createElement('li')
        li.className = 'menu-linguagem-item'
        li.setAttribute('role', 'option')
        li.dataset.id = op.id
        li.setAttribute('aria-selected', String(i === marcado))
        if (i === marcado) li.classList.add('marcado')
        const nome = document.createElement('span')
        nome.textContent = op.nome
        const check = document.createElement('span')
        check.className = 'menu-linguagem-check'
        check.textContent = op.id === o.atual ? '✓' : ''
        li.append(nome, check)
        return li
      })
    )
    vazio.style.display = visiveis.length ? 'none' : 'block'
    lista.querySelector<HTMLElement>('.marcado')?.scrollIntoView({ block: 'nearest' })
  }

  const posicionar = (): void => {
    const a = o.ancora.getBoundingClientRect()
    const largura = menu.offsetWidth
    const altura = menu.offsetHeight
    let left = a.right - largura // alinhado pela direita do botão
    left = Math.max(8, Math.min(left, window.innerWidth - largura - 8))
    let top = a.bottom + 4
    if (top + altura > window.innerHeight - 8 && a.top - altura - 4 > 8) top = a.top - altura - 4 // sem espaço embaixo: abre para cima
    menu.style.left = `${Math.round(left)}px`
    menu.style.top = `${Math.round(top)}px`
  }

  const marcar = (i: number): void => {
    if (!visiveis.length) return
    marcado = (i + visiveis.length) % visiveis.length
    desenhar()
  }

  const escolher = (id: string): void => {
    fechar(true)
    if (id !== o.atual) o.escolher(id)
  }

  /* ---- eventos ---- */
  const aoDigitar = (): void => {
    marcado = 0
    desenhar()
  }
  const aoTeclar = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      marcar(marcado + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      marcar(marcado - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      marcar(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      marcar(visiveis.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const op = visiveis[marcado]
      if (op) escolher(op.id)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation() // não fecha outras coisas (ex.: modal) junto
      fechar(true)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      marcar(marcado + (e.shiftKey ? -1 : 1))
    }
  }
  // clique na lista: não tira o foco do campo de busca
  const aoPressionarMenu = (e: MouseEvent): void => {
    if (e.target !== busca) e.preventDefault()
  }
  const aoClicarMenu = (e: MouseEvent): void => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.menu-linguagem-item')
    if (li?.dataset.id) escolher(li.dataset.id)
  }
  const aoPassarMouse = (e: MouseEvent): void => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.menu-linguagem-item')
    const i = li ? visiveis.findIndex((v) => v.id === li.dataset.id) : -1
    if (i >= 0 && i !== marcado) marcar(i)
  }
  // clique fora fecha (sem devolver o foco: o clique decide onde fica o cursor)
  const aoPressionarFora = (e: MouseEvent): void => {
    const alvo = e.target as Node
    if (!menu.contains(alvo) && !o.ancora.contains(alvo)) fechar(false)
  }
  const aoRolarOuRedimensionar = (e: Event): void => {
    if (e.target instanceof Node && menu.contains(e.target)) return // rolar a própria lista
    posicionar()
  }

  busca.addEventListener('input', aoDigitar)
  busca.addEventListener('keydown', aoTeclar)
  menu.addEventListener('mousedown', aoPressionarMenu)
  menu.addEventListener('click', aoClicarMenu)
  menu.addEventListener('mousemove', aoPassarMouse)
  document.addEventListener('mousedown', aoPressionarFora, true)
  window.addEventListener('scroll', aoRolarOuRedimensionar, true)
  window.addEventListener('resize', aoRolarOuRedimensionar)
  const soltarRoda = segurarRoda(menu)

  let fechado = false
  const fechar = (devolverFoco: boolean): void => {
    if (fechado) return
    fechado = true
    fecharAberto = null
    document.removeEventListener('mousedown', aoPressionarFora, true)
    window.removeEventListener('scroll', aoRolarOuRedimensionar, true)
    window.removeEventListener('resize', aoRolarOuRedimensionar)
    soltarRoda()
    menu.remove()
    o.ancora.setAttribute('aria-expanded', 'false')
    o.aoFechar(devolverFoco)
  }
  fecharAberto = fechar

  // começa marcando a linguagem atual
  marcado = Math.max(
    0,
    o.opcoes.findIndex((op) => op.id === o.atual)
  )
  desenhar()
  posicionar()
  o.ancora.setAttribute('aria-expanded', 'true')
  busca.focus({ preventScroll: true })
}
