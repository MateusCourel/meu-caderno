import { contextBridge, ipcRenderer } from 'electron'

const api = {
  info: () => ipcRenderer.invoke('cofre:info'),
  // cofre inacessível / configuração ilegível (tela TelaCofre)
  estadoCofre: () => ipcRenderer.invoke('cofre:estado'),
  cofreTentarDeNovo: () => ipcRenderer.invoke('cofre:tentarDeNovo'),
  cofreUsarPadrao: () => ipcRenderer.invoke('cofre:usarPadrao'),
  cofreUsarRecuperado: () => ipcRenderer.invoke('cofre:usarRecuperado'),
  lerIndice: () => ipcRenderer.invoke('indice:ler'),
  salvarIndice: (indice: unknown) => ipcRenderer.invoke('indice:salvar', indice),
  reconstruirIndice: () => ipcRenderer.invoke('indice:reconstruir'),
  restaurarUltimoBackup: () => ipcRenderer.invoke('backup:restaurarUltimo'),
  lerPagina: (id: string) => ipcRenderer.invoke('pagina:ler', id),
  salvarPagina: (id: string, blocos: unknown) => ipcRenderer.invoke('pagina:salvar', id, blocos),
  apagarPagina: (id: string) => ipcRenderer.invoke('pagina:apagar', id),
  recriarPagina: (id: string, blocos: unknown) => ipcRenderer.invoke('pagina:recriar', id, blocos),
  salvarAnexo: (dados: Uint8Array, ext: string) => ipcRenderer.invoke('anexo:salvar', dados, ext),
  escolherCofre: () => ipcRenderer.invoke('cofre:escolher'),
  abrirCofre: () => ipcRenderer.invoke('cofre:abrir'),
  backupAgora: () => ipcRenderer.invoke('backup:agora'),
  definirBackupAtivo: (ativo: boolean) => ipcRenderer.invoke('backup:ativo', ativo),
  escolherPastaBackup: () => ipcRenderer.invoke('backup:escolherPasta'),
  abrirPastaBackup: () => ipcRenderer.invoke('backup:abrirPasta'),
  restaurarBackup: () => ipcRenderer.invoke('backup:restaurar'),
  // anexos sem uso (main/anexosSemUso.ts): `emUso` = anexos da tela ainda não gravados
  anexosSemUsoProcurar: (emUso: string[]) => ipcRenderer.invoke('anexosSemUso:procurar', emUso),
  anexosSemUsoMover: (nomes: string[], emUso: string[]) =>
    ipcRenderer.invoke('anexosSemUso:mover', nomes, emUso),
  anexosSemUsoQuarentena: () => ipcRenderer.invoke('anexosSemUso:quarentena'),
  anexosSemUsoDevolver: () => ipcRenderer.invoke('anexosSemUso:devolver'),
  anexosSemUsoEsvaziar: (emUso: string[]) => ipcRenderer.invoke('anexosSemUso:esvaziar', emUso),
  // restaurar UMA página de um backup: só o nome do backup e o id da página (nunca caminhos)
  backupsParaPagina: () => ipcRenderer.invoke('backupPagina:listar'),
  arvoreDoBackup: (backup: string) => ipcRenderer.invoke('backupPagina:arvore', backup),
  previaDoBackup: (backup: string, pagina: string) =>
    ipcRenderer.invoke('backupPagina:previa', backup, pagina),
  restaurarPaginaDoBackup: (backup: string, pagina: string, comSubpaginas: boolean) =>
    ipcRenderer.invoke('backupPagina:restaurar', backup, pagina, comSubpaginas),
  fecharBackupDaPagina: () => ipcRenderer.invoke('backupPagina:fechar'),
  definirTema: (tema: string) => ipcRenderer.invoke('tema:definir', tema),
  baixarImagem: (url: string) => ipcRenderer.invoke('web:baixarImagem', url),
  listarGaleria: (pagina: number) => ipcRenderer.invoke('galeria:listar', pagina),
  buscarImagens: (termo: string, pagina: number) =>
    ipcRenderer.invoke('imagens:buscar', termo, pagina),
  bancoConectado: () => ipcRenderer.invoke('banco:status'),
  salvarChaveBanco: (chave: string) => ipcRenderer.invoke('banco:salvarChave', chave),
  notionAbrir: () => ipcRenderer.invoke('notion:abrir'),
  notionImagem: (indice: number) => ipcRenderer.invoke('notion:imagem', indice),
  notionAnexo: (indice: number) => ipcRenderer.invoke('notion:anexo', indice),
  notionCancelar: () => ipcRenderer.invoke('notion:cancelar'),
  notionFechar: () => ipcRenderer.invoke('notion:fechar'),
  iaStatus: () => ipcRenderer.invoke('ia:status'),
  iaModelos: () => ipcRenderer.invoke('ia:modelos'),
  iaSalvar: (novo: unknown) => ipcRenderer.invoke('ia:salvar', novo),
  iaGerar: (sistema: string, pedido: string, json: boolean) =>
    ipcRenderer.invoke('ia:gerar', sistema, pedido, json),
  iaCancelar: () => ipcRenderer.invoke('ia:cancelar'),
  exportarSalvar: (nome: string, formato: string, conteudo: string | Uint8Array) =>
    ipcRenderer.invoke('exportar:salvar', nome, formato, conteudo),
  exportarAbrir: (caminho: string) => ipcRenderer.invoke('exportar:abrir', caminho),
  exportarMostrar: (caminho: string) => ipcRenderer.invoke('exportar:mostrar', caminho),
  anexoLer: (url: string) => ipcRenderer.invoke('anexo:ler', url),
  anexoAbrir: (url: string) => ipcRenderer.invoke('anexo:abrir', url),
  anexoMostrar: (url: string) => ipcRenderer.invoke('anexo:mostrar', url),
  anexoSalvarComo: (url: string, nome: string, formato?: 'png' | 'jpeg' | 'webp') =>
    ipcRenderer.invoke('anexo:salvarComo', url, nome, formato),
  anexoGravarConvertido: (pedido: string, dados: Uint8Array | null) =>
    ipcRenderer.invoke('anexo:gravarConvertido', pedido, dados),
  mostrarSalvo: (caminho: string) => ipcRenderer.invoke('anexo:mostrarSalvo', caminho),
  guardarImagemDaWeb: (url: string) => ipcRenderer.invoke('anexo:guardarDaWeb', url),
  buscaTextos: () => ipcRenderer.invoke('busca:textos'),
  atualizacaoEstado: () => ipcRenderer.invoke('atualizacao:estado'),
  atualizacaoVerificar: () => ipcRenderer.invoke('atualizacao:verificar'),
  atualizacaoAutomatica: (ligada: boolean) => ipcRenderer.invoke('atualizacao:automatica', ligada),
  atualizacaoInstalar: () => ipcRenderer.invoke('atualizacao:instalar'),
  atualizacaoAbrirPagina: () => ipcRenderer.invoke('atualizacao:abrirPagina'),
  atualizacaoDispensar: () => ipcRenderer.invoke('atualizacao:dispensar'),
  /** avisa a cada mudança da atualização; devolve a função que para de avisar */
  aoMudarAtualizacao: (fn: (info: unknown) => void) => {
    const ouvinte = (_e: unknown, info: unknown): void => fn(info)
    ipcRenderer.on('atualizacao:mudou', ouvinte)
    return () => {
      ipcRenderer.removeListener('atualizacao:mudou', ouvinte)
    }
  },
  /** menu do botão direito: responde ao processo principal o que há no lugar clicado */
  aoPerguntarMenu: (fn: () => unknown) => {
    ipcRenderer.removeAllListeners('menu:perguntar')
    ipcRenderer.on('menu:perguntar', (_e, n: number) => {
      let estado: unknown = null
      try {
        estado = fn()
      } catch {
        /* sem resposta: o menu usa o que o Chromium sabe */
      }
      ipcRenderer.send('menu:estado', n, estado)
    })
  },
  /** menu do botão direito: desfazer/refazer no editor e "Salvar imagem como…" */
  aoAcaoDoMenu: (fn: (acao: string, dado?: string, extra?: string) => void) => {
    const ouvinte = (_e: unknown, acao: string, dado?: string, extra?: string): void =>
      fn(acao, dado, extra)
    ipcRenderer.on('menu:acao', ouvinte)
    return () => {
      ipcRenderer.removeListener('menu:acao', ouvinte)
    }
  },
  /** erro da interface para o registro local (o processo principal limpa e grava) */
  registrarErroTela: (dados: unknown) => ipcRenderer.send('registro:erroTela', dados),
  suporteInfo: () => ipcRenderer.invoke('suporte:info'),
  suporteTexto: () => ipcRenderer.invoke('suporte:texto'),
  suporteCopiar: () => ipcRenderer.invoke('suporte:copiar'),
  abrirRegistros: () => ipcRenderer.invoke('suporte:abrirRegistros'),
  desempenhoComecar: () => ipcRenderer.invoke('desempenho:comecar'),
  desempenhoTexto: (numeros: unknown) => ipcRenderer.invoke('desempenho:texto', numeros),
  desempenhoCopiar: () => ipcRenderer.invoke('desempenho:copiar'),
  /** Ctrl + roda do mouse: 1 = aumentar, -1 = diminuir (o processo principal muda o zoom) */
  zoomRoda: (direcao: number) => ipcRenderer.send('zoom:roda', direcao),
  /** o zoom mudou (em %): para o aviso "110%" */
  aoMudarZoom: (fn: (porcento: number) => void) => {
    const ouvinte = (_e: unknown, p: unknown): void => {
      if (typeof p === 'number') fn(p)
    }
    ipcRenderer.on('zoom:mudou', ouvinte)
    return () => {
      ipcRenderer.removeListener('zoom:mudou', ouvinte)
    }
  },
  licencasTerceiros: () => ipcRenderer.invoke('sobre:licencas'),
  /** "Novidades da versão": a versão do app e desde qual mostrar ao abrir (null = não mostrar) */
  novidades: () => ipcRenderer.invoke('novidades:estado'),
  /** a janela das novidades apareceu: não mostra de novo nesta versão */
  novidadesVistas: () => ipcRenderer.invoke('novidades:vistas'),
  aoPedirSalvar: (salvar: () => Promise<void>) => {
    ipcRenderer.removeAllListeners('app:salvar-tudo')
    ipcRenderer.removeAllListeners('app:salvar-agora')
    // o Windows vai desligar (query-session-end): grava já o que estiver pendente, sem responder
    ipcRenderer.on('app:salvar-agora', () => {
      salvar().catch(() => undefined) // uma falha já aparece na faixa vermelha
    })
    // responde ao main se deu certo; se falhou, manda o motivo (o main pergunta ao usuário)
    ipcRenderer.on('app:salvar-tudo', async (_e, n: number) => {
      try {
        await salvar()
        ipcRenderer.send('app:resultado-salvar', n, true)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        ipcRenderer.send(
          'app:resultado-salvar',
          n,
          false,
          msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
        )
      }
    })
  }
}

contextBridge.exposeInMainWorld('api', api)
