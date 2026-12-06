import { app, safeStorage } from 'electron'
import { readFileSync } from 'fs'
import { join } from 'path'

/* =========================================================
   CHAVES DE API (Gemini, Pixabay) PROTEGIDAS PELO WINDOWS
   - No arquivo de configuração a chave fica criptografada pelo safeStorage do Electron
     (no Windows, a proteção é ligada ao usuário do Windows e aos dados do app nesse PC)
   - A chave em si só existe na memória do processo principal: nunca vai para a página,
     para o backup, para os logs nem para mensagens de erro
   - Chave antiga em texto puro: continua valendo e é migrada (cifrada) na abertura
   - Não deu para decifrar (outro PC, outro usuário, proteção indisponível): fica
     "sem chave" e a interface pede para colar de novo
   Como funciona no Windows: o Electron cifra com uma chave do Chromium guardada (protegida pelo
   DPAPI do usuário do Windows) no arquivo "Local State" da pasta de dados do app
   (%APPDATA%\meu-caderno, também na versão portátil). Esse arquivo é gravado alguns segundos
   depois da abertura: a migração só apaga o texto puro depois que ele já está no disco.
   ========================================================= */

export interface Chave {
  /** a chave em si (só na memória do processo principal); '' = sem chave utilizável */
  valor: string
  /** como a chave vai para o arquivo: criptografada, em base64 ('' = nenhuma) */
  cifrada: string
  /** chave antiga em texto puro que ainda não deu para migrar (fica no arquivo como estava) */
  textoPuro: string
  /** mensagem para a interface ('' quando está tudo certo) */
  aviso: string
}

export const SEM_CHAVE: Chave = { valor: '', cifrada: '', textoPuro: '', aviso: '' }

const avisoIlegivel = (nome: string): string =>
  `A chave do ${nome} que estava salva não pôde ser lida neste computador. Ela fica protegida ` +
  `pelo usuário do Windows em que foi salva (por exemplo, a versão portátil veio de outro PC ` +
  `ou de outro usuário). Cole a chave de novo.`

const avisoSoNestaSessao = (nome: string): string =>
  `A proteção de chaves do Windows não está disponível agora: a chave do ${nome} vai valer ` +
  `só até fechar o app (ela não foi gravada no disco).`

function protecaoDisponivel(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

/** criptografa e confere decifrando de volta; null se a proteção não estiver disponível ou falhar */
function cifrar(valor: string): string | null {
  if (!protecaoDisponivel()) return null
  try {
    const cifrada = safeStorage.encryptString(valor).toString('base64')
    return decifrar(cifrada) === valor ? cifrada : null
  } catch {
    return null
  }
}

/** decifra; null se não der (sem proteção, outro PC/usuário, arquivo mexido) */
function decifrar(cifrada: string): string | null {
  if (!protecaoDisponivel()) return null
  try {
    const valor = safeStorage.decryptString(Buffer.from(cifrada, 'base64'))
    return valor ? valor : null
  } catch {
    return null
  }
}

/** lê a chave dos campos do arquivo de configuração (o cifrado e o antigo, em texto puro) */
export function lerChave(cifrada: unknown, textoPuro: unknown, nome: string): Chave {
  const c = typeof cifrada === 'string' ? cifrada.trim() : ''
  const t = typeof textoPuro === 'string' ? textoPuro.trim() : ''
  if (c) {
    const valor = decifrar(c)
    if (valor) return { valor, cifrada: c, textoPuro: '', aviso: '' }
  }
  if (t) return { valor: t, cifrada: '', textoPuro: t, aviso: '' }
  // guarda o cifrado ilegível como estava: se o arquivo voltar para o PC certo, ele ainda serve
  if (c) return { valor: '', cifrada: c, textoPuro: '', aviso: avisoIlegivel(nome) }
  return SEM_CHAVE
}

/** chave nova colada pela pessoa ('' = remover). Sem proteção: vale só na memória */
export function novaChave(valor: string, nome: string): Chave {
  if (!valor) return SEM_CHAVE
  const cifrada = cifrar(valor)
  if (cifrada) return { valor, cifrada, textoPuro: '', aviso: '' }
  return { valor, cifrada: '', textoPuro: '', aviso: avisoSoNestaSessao(nome) }
}

/** a chave de proteção do Chromium já está gravada no disco ("Local State" com os_crypt)?
 *  Antes disso, um fechamento brusco perderia o que foi cifrado nesta abertura. */
function protecaoGravada(): boolean {
  if (process.platform !== 'win32') return true // macOS/Linux: a chave fica no chaveiro do sistema
  try {
    const t = readFileSync(join(app.getPath('userData'), 'Local State'), 'utf8')
    return !!JSON.parse(t)?.os_crypt?.encrypted_key
  } catch {
    return false
  }
}

/** roda `fazer` quando a proteção já estiver gravada no disco (confere a cada 5 s, por até
 *  2 min; se não der, a migração fica para a próxima abertura e a chave antiga continua valendo) */
export function quandoProtecaoGravada(fazer: () => void): void {
  if (protecaoGravada()) return fazer()
  let tentativas = 0
  const timer = setInterval(() => {
    if (protecaoGravada()) {
      clearInterval(timer)
      fazer()
    } else if (++tentativas >= 24) clearInterval(timer)
  }, 5000)
  timer.unref?.()
}

/** chave antiga em texto puro: devolve a versão criptografada, ou null se não houver
 *  o que migrar ou se a proteção falhar (aí a chave antiga continua como está) */
export function migrarChave(chave: Chave): Chave | null {
  if (!chave.textoPuro) return null
  const cifrada = cifrar(chave.textoPuro)
  if (!cifrada) return null
  return { valor: chave.textoPuro, cifrada, textoPuro: '', aviso: '' }
}

/** os campos que vão para o arquivo: o cifrado e, só se ainda não migrou, o texto puro antigo */
export function camposDaChave(
  chave: Chave,
  campoCifrado: string,
  campoTextoPuro: string
): Record<string, string> {
  const campos: Record<string, string> = {}
  if (chave.cifrada) campos[campoCifrado] = chave.cifrada
  else if (chave.textoPuro) campos[campoTextoPuro] = chave.textoPuro
  return campos
}

/** tira a chave de um texto que pode virar mensagem de erro ou log */
export function semChave(texto: string, ...chaves: string[]): string {
  let t = texto
  for (const c of chaves) if (c && c.length >= 4) t = t.split(c).join('•••')
  return t
}
