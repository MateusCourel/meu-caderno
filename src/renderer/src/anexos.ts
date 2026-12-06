/* Comprime imagens antes de guardar: redimensiona para no máximo 1920px e converte para WebP.
   Um print de tela de ~2 MB costuma virar ~150 KB, sem perda visível. */
const LADO_MAXIMO = 1920
const QUALIDADE = 0.82

function extensao(file: File): string {
  const m = /\.([a-z0-9]+)$/i.exec(file.name)
  return m ? m[1].toLowerCase() : file.type.split('/')[1] || 'bin'
}

async function comprimir(file: File): Promise<{ dados: Uint8Array; ext: string }> {
  const original = async (): Promise<{ dados: Uint8Array; ext: string }> => ({
    dados: new Uint8Array(await file.arrayBuffer()),
    ext: extensao(file)
  })
  if (!/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) return original() // gif, svg, pdf etc. ficam como estão

  try {
    const bmp = await createImageBitmap(file)
    const escala = Math.min(1, LADO_MAXIMO / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * escala))
    const h = Math.max(1, Math.round(bmp.height * escala))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return original()
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', QUALIDADE))
    if (!blob || blob.size >= file.size) return original()
    return { dados: new Uint8Array(await blob.arrayBuffer()), ext: 'webp' }
  } catch {
    return original()
  }
}

/** usado pelo BlockNote quando você cola/arrasta uma imagem ou arquivo */
export async function enviarArquivo(file: File): Promise<string> {
  const { dados, ext } = await comprimir(file)
  return window.api.salvarAnexo(dados, ext)
}
