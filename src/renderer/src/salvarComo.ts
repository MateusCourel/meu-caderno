import { avisar, TEMPO_ERRO, TEMPO_MOVIDO } from './moverBlocos'

/* =========================================================
   "SALVAR COMO…" DE UM ANEXO DO COFRE
   Usado pelo botão ⬇ da barra da imagem/arquivo (BotaoSalvarComo.tsx) e pelo "Salvar imagem
   como…" do menu do botão direito (menuContexto.ts). Abre a janela "Salvar como" do Windows
   (processo principal) e copia o anexo; imagem em outro formato é convertida aqui. O arquivo
   salvo nunca é aberto: no máximo, o aviso "Salvo em …" tem "Mostrar na pasta".
   ========================================================= */

export type Formato = 'png' | 'jpeg' | 'webp'

/** nome sugerido: o do bloco; sem nome = "imagem" ou "arquivo" (o processo principal põe a extensão) */
export function nomeDoBloco(tipo: string, nome: unknown): string {
  const n = typeof nome === 'string' ? nome.trim() : ''
  return n || (tipo === 'image' ? 'imagem' : 'arquivo')
}

const QUALIDADE_JPEG = 0.92

/** converte a imagem do cofre para PNG (sem perda), JPEG (fundo branco onde era transparente)
 *  ou WebP, no mesmo tamanho em pixels. Só a cópia salva muda; o arquivo do cofre fica igual. */
async function converterImagem(url: string, formato: Formato): Promise<Uint8Array | null> {
  try {
    const lido = await window.api.anexoLer(url)
    if (!lido) return null
    const bmp = await createImageBitmap(new Blob([lido.dados as BlobPart], { type: lido.tipo }))
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    if (formato === 'jpeg') {
      ctx.fillStyle = '#ffffff' // JPEG não tem transparência
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(bmp, 0, 0)
    bmp.close()
    const qualidade = formato === 'jpeg' ? QUALIDADE_JPEG : formato === 'webp' ? 1 : undefined
    const blob = await new Promise<Blob | null>((ok) =>
      canvas.toBlob(ok, 'image/' + formato, qualidade)
    )
    return blob && blob.type === 'image/' + formato
      ? new Uint8Array(await blob.arrayBuffer())
      : null
  } catch {
    return null
  }
}

/** abre a janela "Salvar como" para o anexo cofre://anexo/... e mostra o aviso do resultado.
 *  Sem `formato`, imagem convertível mostra os filtros PNG/JPEG/WebP (PNG primeiro). */
export async function salvarAnexoDoCofre(
  url: string,
  nome: string,
  formato?: Formato
): Promise<void> {
  let r = await window.api.anexoSalvarComo(url, nome, formato)
  if (r.resultado === 'converter') {
    // imagem em outro formato: converte aqui e o processo principal grava (no caminho escolhido)
    r = await window.api.anexoGravarConvertido(r.pedido, await converterImagem(url, r.formato))
  }
  if (r.resultado === 'salvo') {
    avisar(
      { tipo: 'ok', texto: 'Salvo em', depois: r.caminho, mostrarSalvo: r.caminho },
      TEMPO_MOVIDO
    )
  } else if (r.resultado === 'naoEncontrado') {
    avisar({ tipo: 'erro', texto: 'O arquivo deste bloco não está mais no cofre.' }, TEMPO_ERRO)
  } else if (r.resultado === 'erro') {
    avisar({ tipo: 'erro', texto: 'Não deu para salvar o arquivo nesse lugar.' }, TEMPO_ERRO)
  }
}
