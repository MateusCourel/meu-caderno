export {}

declare global {
  type Tema = 'sistema' | 'claro' | 'escuro'

  interface PaginaMeta {
    id: string
    titulo: string
    icone: string
    pai: string | null
    filhos: string[]
    favorito: boolean
    criado: number
    atualizado: number
    lixeira?: number
    capa?: Capa
  }

  interface Capa {
    tipo: 'imagem' | 'gradiente'
    valor: string
    posY?: number
  }

  interface FotoBusca {
    id: string
    miniatura: string
    grande: string
    autor: string
    link: string
  }

  interface ResultadoBusca {
    fotos: FotoBusca[]
    temMais: boolean
    fonte: 'pixabay' | 'openverse' | 'picsum'
  }

  interface FotoGaleria {
    id: string
    autor: string
  }

  interface PaginaNotion {
    chave: string
    titulo: string
    pai: string | null
    md: string
  }

  interface StatusIA {
    provedor: 'manual' | 'gemini'
    modelo: string
    temChave: boolean
    /** chave salva que não pôde ser lida (outro PC/usuário do Windows); '' se tudo certo */
    aviso: string
  }

  /** menu do botão direito: o clique foi no editor de blocos? (Desfazer/Refazer usam o histórico dele) */
  interface EstadoMenuContexto {
    noEditor: boolean
    podeDesfazer: boolean
    podeRefazer: boolean
  }

  /** Pixabay: só SE há chave (a chave nunca vem para a página) */
  interface StatusBanco {
    conectado: boolean
    aviso: string
  }

  interface Indice {
    versao: number
    raiz: string[]
    paginas: Record<string, PaginaMeta>
    tema: Tema
  }

  /** resultado de ler o indice.json */
  type EstadoIndice =
    | { estado: 'ok'; indice: Indice }
    | { estado: 'novo' } // cofre vazio: a interface cria a página de boas-vindas
    | {
        estado: 'problema' // índice inválido (já renomeado para `copia`) ou ausente com páginas na pasta
        motivo: string
        copia?: string // nome do arquivo indice.corrompido-<data>.json
        paginas: number // quantos paginas/*.json existem
        ultimoBackup?: number // data do backup mais recente
      }

  interface InfoCofre {
    cofre: string
    portatil: boolean
    /** versão da Microsoft Store (main/loja.ts) */
    loja: boolean
    backup: { pasta: string; ativo: boolean; ultimo?: number; erro?: string }
  }

  /** problema que impede abrir o caderno (main/index.ts): a interface mostra a TelaCofre */
  type ProblemaCofre =
    | { tipo: 'inacessivel'; cofre: string; motivo: string }
    | { tipo: 'config'; arquivo: string; copia: string | null; cofreRecuperado: string | null }

  interface EstadoCofre {
    problema: ProblemaCofre | null
    /** pasta padrão do cofre (Documentos\Meu Caderno; no portátil, a pasta Cofre ao lado do .exe) */
    padrao: string
  }

  /** restaurar uma página de um backup (main/restaurarPagina.ts): um backup da lista */
  interface ItemBackupPagina {
    /** nome do arquivo do backup: o identificador que a tela manda de volta */
    id: string
    data: number | null
    paginas: number | null
    naLixeira: number | null
    /** backup que não dá para usar (ilegível, vazio): aparece desabilitado com o motivo */
    motivo: string | null
  }

  interface NoBackupPagina {
    id: string
    titulo: string
    icone: string
    filhos: string[]
    /** a própria página estava na Lixeira do backup */
    lixeira: boolean
    /** ela ou uma página acima dela estava na Lixeira do backup */
    naLixeira: boolean
    temConteudo: boolean
  }

  interface ArvoreBackupPagina {
    id: string
    data: number | null
    raiz: string[]
    paginas: Record<string, NoBackupPagina>
  }

  interface PreviaBackupPagina {
    titulo: string
    icone: string
    lixeira: boolean
    blocos: unknown[]
    /** a prévia mostra só o começo de uma página muito grande */
    cortada: boolean
    situacao: 'igual' | 'diferente' | 'naoExiste'
    naLixeiraAtual: boolean
    subpaginas: number
    anexos: number
  }

  /** Configurações › Cofre › "Procurar anexos sem uso" (main/anexosSemUso.ts) */
  interface ResultadoAnexosSemUso {
    /** do maior para o menor; nome = o do arquivo na pasta "anexos" (hash do conteúdo) */
    anexos: { nome: string; tamanho: number; data: number; imagem: boolean }[]
    /** soma dos tamanhos (bytes) */
    tamanho: number
    emUso: number
    /** sem uso, mas de menos de 1 hora: ficam de fora */
    recentes: number
    paginas: number
  }

  interface ResultadoRestaurarPagina {
    /** id novo da página restaurada (as subpáginas vêm dentro dela) */
    raiz: string
    paginas: PaginaMeta[]
    anexosFaltando: number
    anexosCopiados: number
    semConteudo: number
  }

  interface ResultadoBackup {
    arquivo: string
    tamanho: number
    novosAnexos: number
  }

  /** atualização automática (main/atualizacao.ts) */
  type EstadoAtualizacao =
    | { fase: 'ocioso' }
    | { fase: 'verificando' }
    | { fase: 'atualizado' } // está na versão mais recente
    | { fase: 'baixando'; versao: string; porcentagem: number } // instalador
    | { fase: 'pronta'; versao: string } // instalador: baixada e conferida
    | { fase: 'disponivel'; versao: string; dispensada?: boolean } // portátil: só a página de download (dispensada: a pessoa já disse "Depois" a esta versão)
    | { fase: 'erro'; motivo: string } // só de uma verificação pedida pelo botão

  interface InfoAtualizacao {
    versaoAtual: string
    /** null = fora do app empacotado: o atualizador não faz nada */
    modo: 'instalador' | 'portatil' | null
    /** versão da Microsoft Store: a Store atualiza o app (modo é sempre null) */
    loja: boolean
    automatica: boolean
    estado: EstadoAtualizacao
  }

  type ResultadoInstalar = 'instalando' | 'cancelado' | 'indisponivel' | 'falhou' | 'teste'

  interface Window {
    api: {
      info: () => Promise<InfoCofre>
      estadoCofre: () => Promise<EstadoCofre>
      cofreTentarDeNovo: () => Promise<EstadoCofre>
      cofreUsarPadrao: () => Promise<EstadoCofre>
      cofreUsarRecuperado: () => Promise<EstadoCofre>
      lerIndice: () => Promise<EstadoIndice>
      salvarIndice: (indice: Indice) => Promise<void>
      reconstruirIndice: () => Promise<void>
      restaurarUltimoBackup: () => Promise<{
        arquivo: string
        data?: number
        anexosFaltando: number
      }>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      lerPagina: (id: string) => Promise<any[] | null>
      salvarPagina: (id: string, blocos: unknown) => Promise<void>
      apagarPagina: (id: string) => Promise<void>
      /** Desfazer de uma página vazia apagada de vez: grava o arquivo de novo */
      recriarPagina: (id: string, blocos: unknown) => Promise<void>
      salvarAnexo: (dados: Uint8Array, ext: string) => Promise<string>
      escolherCofre: () => Promise<boolean>
      abrirCofre: () => Promise<string>
      backupAgora: () => Promise<ResultadoBackup>
      definirBackupAtivo: (ativo: boolean) => Promise<void>
      escolherPastaBackup: () => Promise<boolean>
      abrirPastaBackup: () => Promise<string>
      /** false = cancelou; senão quantos anexos citados pelas páginas restauradas não
       *  foram achados (nem no backup nem na quarentena de anexos sem uso) */
      restaurarBackup: () => Promise<false | { anexosFaltando: number }>
      /** anexos que nenhuma página, capa ou ícone usa (não muda nada). Lança erro (com a
       *  mensagem) se alguma página não puder ser lida */
      anexosSemUsoProcurar: (emUso: string[]) => Promise<ResultadoAnexosSemUso>
      /** move os escolhidos (que continuarem sem uso) para a quarentena, dentro do cofre */
      anexosSemUsoMover: (
        nomes: string[],
        emUso: string[]
      ) => Promise<{
        movidos: number
        tamanho: number
        ficaram: number
        falhas: number
        pasta: string
      }>
      anexosSemUsoQuarentena: () => Promise<{ arquivos: number; tamanho: number; lotes: number }>
      /** devolve tudo o que está na quarentena para a pasta de anexos */
      anexosSemUsoDevolver: () => Promise<{ devolvidos: number; tamanho: number; falhas: number }>
      /** apaga de vez a quarentena (o que voltou a ser usado volta para os anexos) */
      anexosSemUsoEsvaziar: (
        emUso: string[]
      ) => Promise<{ apagados: number; tamanho: number; devolvidos: number; falhas: number }>
      backupsParaPagina: () => Promise<ItemBackupPagina[]>
      arvoreDoBackup: (backup: string) => Promise<ArvoreBackupPagina>
      previaDoBackup: (backup: string, pagina: string) => Promise<PreviaBackupPagina>
      restaurarPaginaDoBackup: (
        backup: string,
        pagina: string,
        comSubpaginas: boolean
      ) => Promise<ResultadoRestaurarPagina>
      fecharBackupDaPagina: () => Promise<void>
      definirTema: (tema: Tema) => Promise<void>
      aoPedirSalvar: (salvar: () => Promise<void>) => void
      baixarImagem: (url: string) => Promise<{ dados: Uint8Array; tipo: string }>
      listarGaleria: (pagina: number) => Promise<FotoGaleria[]>
      buscarImagens: (termo: string, pagina: number) => Promise<ResultadoBusca>
      bancoConectado: () => Promise<StatusBanco>
      salvarChaveBanco: (chave: string) => Promise<StatusBanco>
      notionAbrir: () => Promise<{
        paginas: PaginaNotion[]
        totalImagens: number
        /** nome visível de cada arquivo anexado (na ordem das marcas ⟦arquivo:n⟧) */
        anexos: string[]
        /** itens do zip ignorados por segurança (nome perigoso, link simbólico...) */
        recusadas: number
        exemplosRecusadas: { nome: string; motivo: string }[]
      } | null>
      /** imagem do zip ou baixada da internet; `falhou` = download não deu certo (fica o link original) */
      notionImagem: (
        indice: number
      ) => Promise<
        | { dados: Uint8Array; tipo: string; nome: string }
        | { falhou: true; url: string; motivo: string }
        | null
      >
      /** arquivo anexado (bloco de arquivo): gravado no cofre; null se não deu */
      notionAnexo: (indice: number) => Promise<{ url: string; nome: string } | null>
      notionCancelar: () => Promise<void>
      notionFechar: () => Promise<void>
      iaStatus: () => Promise<StatusIA>
      iaModelos: () => Promise<string[]>
      iaSalvar: (novo: {
        provedor?: 'manual' | 'gemini'
        chave?: string
        modelo?: string
      }) => Promise<StatusIA>
      iaGerar: (sistema: string, pedido: string, json: boolean) => Promise<string>
      /** aborta a chamada ao Gemini em andamento (true se havia uma) */
      iaCancelar: () => Promise<boolean>
      exportarSalvar: (
        nome: string,
        formato: string,
        conteudo: string | Uint8Array
      ) => Promise<string | null>
      exportarAbrir: (caminho: string) => Promise<string>
      exportarMostrar: (caminho: string) => Promise<void>
      anexoLer: (url: string) => Promise<{ dados: Uint8Array; tipo: string } | null>
      /** abre no programa padrão só tipos seguros (pdf, txt, xlsx...); o resto só aparece na pasta */
      anexoAbrir: (url: string) => Promise<'aberto' | 'pasta' | 'naoEncontrado'>
      anexoMostrar: (url: string) => Promise<'pasta' | 'naoEncontrado'>
      /** botão ⬇: janela "Salvar como…" e cópia do anexo (nunca abre o arquivo) */
      anexoSalvarComo: (
        url: string,
        nome: string,
        /** imagem: formato escolhido no menu do ⬇ (só esse filtro na janela) */
        formato?: 'png' | 'jpeg' | 'webp'
      ) => Promise<
        | { resultado: 'salvo'; caminho: string }
        /** imagem em outro formato: converter e mandar os bytes com anexoGravarConvertido */
        | { resultado: 'converter'; pedido: string; formato: 'png' | 'jpeg' | 'webp' }
        | { resultado: 'cancelado' | 'naoEncontrado' | 'erro' }
      >
      /** grava a imagem convertida no caminho escolhido (null = a conversão falhou) */
      anexoGravarConvertido: (
        pedido: string,
        dados: Uint8Array | null
      ) => Promise<{ resultado: 'salvo'; caminho: string } | { resultado: 'erro' }>
      /** "Mostrar na pasta" de um arquivo que o "Salvar como…" acabou de gravar */
      mostrarSalvo: (caminho: string) => Promise<boolean>
      /** imagem da internet (http/https): baixa com o download seguro e grava no cofre.
       *  Devolve o endereço cofre://anexo/... ou o motivo curto da falha (nunca rejeita) */
      guardarImagemDaWeb: (
        url: string
      ) => Promise<{ ok: true; url: string } | { ok: false; motivo: string }>
      buscaTextos: () => Promise<Record<string, string>>
      atualizacaoEstado: () => Promise<InfoAtualizacao>
      /** "Verificar agora": termina quando a verificação (e o download, no instalador) acaba */
      atualizacaoVerificar: () => Promise<InfoAtualizacao>
      atualizacaoAutomatica: (ligada: boolean) => Promise<InfoAtualizacao>
      /** "Reiniciar e atualizar": salva tudo (como ao fechar) e só então instala */
      atualizacaoInstalar: () => Promise<ResultadoInstalar>
      /** portátil: abre a página das versões no navegador (endereço fixo no main) */
      atualizacaoAbrirPagina: () => Promise<boolean>
      /** portátil: "Depois"/× no aviso; a versão fica guardada e só uma maior avisa de novo */
      atualizacaoDispensar: () => Promise<boolean>
      aoMudarAtualizacao: (fn: (info: InfoAtualizacao) => void) => () => void
      /** menu do botão direito: o processo principal pergunta o que há no lugar clicado */
      aoPerguntarMenu: (fn: () => EstadoMenuContexto) => void
      /** menu do botão direito: ações que a interface faz (desfazer/refazer no editor, salvar imagem) */
      aoAcaoDoMenu: (fn: (acao: string, dado?: string, extra?: string) => void) => () => void
      /** erro da interface (window error / unhandledrejection) para o registro local (registro.ts) */
      registrarErroTela: (dados: {
        tipo: 'erro' | 'promessa'
        mensagem: string
        pilha?: string
        onde?: string
      }) => void
      /** Configurações › Sobre e suporte: versão e de onde veio o app */
      suporteInfo: () => Promise<{ versao: string; origem: string }>
      /** monta o texto de "Copiar informações para suporte" (para mostrar antes de copiar) */
      suporteTexto: () => Promise<string>
      /** copia o último texto montado por suporteTexto (o que a pessoa viu) */
      suporteCopiar: () => Promise<boolean>
      /** abre a pasta "registros" no Explorador (devolve '' ou a mensagem de erro do Windows) */
      abrirRegistros: () => Promise<string>
      /** "Medir desempenho" (main/desempenho.ts): zera a contagem de CPU */
      desempenhoComecar: () => Promise<boolean>
      /** manda SÓ os números da medição; devolve o resumo exato que pode ser copiado */
      desempenhoTexto: (numeros: unknown) => Promise<string>
      /** copia o último resumo montado (só quando a pessoa clica em Copiar) */
      desempenhoCopiar: () => Promise<boolean>
      /** "Novidades da versão" (main/novidades.ts): versão do app e desde qual versão mostrar as
       *  novidades ao abrir (null = não mostrar) */
      novidades: () => Promise<{ versao: string; desde: string | null }>
      /** a janela das novidades apareceu: grava a versão como vista */
      novidadesVistas: () => Promise<void>
      /** Ctrl + roda do mouse: 1 = aumentar, -1 = diminuir o zoom (main/zoom.ts) */
      zoomRoda: (direcao: number) => void
      /** o zoom da janela mudou (em %, ex. 110): para o aviso; devolve a função que para de ouvir */
      aoMudarZoom: (fn: (porcento: number) => void) => () => void
      /** texto do AVISOS-DE-TERCEIROS.md que vai junto com o app */
      licencasTerceiros: () => Promise<string>
    }
  }
}
