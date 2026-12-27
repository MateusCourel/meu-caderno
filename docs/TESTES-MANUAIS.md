# Testes manuais — Meu Caderno instalado pela Microsoft Store

Lista para conferir o app **instalado pela Store** no seu PC antes de cada abertura de versão ao
público. Marque cada caixa quando o resultado for o esperado; se não for, anote o passo exato
e a versão.

Antes de começar:

- Versão testada: `______` (Configurações › Atualizações pela Microsoft Store) · Data: `__/__/____`
- Use um **cofre de teste** sempre que o teste puder apagar ou trocar páginas (restauração de
  backup, importação, trocar pasta do cofre). Em Configurações › Cofre, troque para uma pasta como
  `Documentos\Cofre de teste` e volte para o cofre normal no fim.
- Use **chaves falsas** onde o teste é de erro (ex.: `chave-falsa-123`).
- Plano e lista de bugs conhecidos: [PLANO-PROXIMAS-VERSOES.md](PLANO-PROXIMAS-VERSOES.md).

## 1. Abertura

- [ ] Abrir pelo menu Iniciar (procurar "Meu Caderno") → o app abre sem aviso do SmartScreen nem do
      Controle Inteligente de Aplicativos, já com a página desenhada (sem tela branca).
- [ ] O ícone "MC" aparece certo no menu Iniciar, na barra de tarefas e no título da janela (sem o
      logotipo do Electron), nos temas claro e escuro do Windows.
- [ ] Fixar na barra de tarefas, fechar e abrir pelo ícone fixado → abre o mesmo app (não cria um
      segundo ícone).
- [ ] Com o app aberto, abrir de novo pelo menu Iniciar → não abre uma segunda janela; a que já
      existe vem para a frente (e sai do minimizado).
- [ ] Primeira abertura num cofre vazio → aparece a página "Bem-vindo ao Meu Caderno".
- [ ] Abrir de novo → volta para a última página aberta, com as páginas expandidas como estavam.

## 2. Editor

- [ ] Digitar texto, `/` → menu de blocos; escolher Título 1, lista, tarefa, tabela, citação, código
      → cada bloco aparece certo.
- [ ] `/imag` + Esc + continuar digitando → o texto fica como "/imag…" sem o menu voltar.
- [ ] Bloco de código: escolher a linguagem, o destaque de cores aparece; botão Copiar copia.
- [ ] Selecionar texto → barra de formatação (negrito, itálico, código, cor) funciona.
- [ ] Ctrl+Z e Ctrl+Y (e os botões ↶ ↷) desfazem e refazem uma palavra por vez.
- [ ] Menu ⠿ do bloco: Transformar em, Duplicar, Mover para, Copiar, Recortar, Cores, Excluir.
- [ ] Ctrl+clique em vários ⠿ → barra de seleção com ações para todos; Esc limpa.
- [ ] Frase de destaque (callout) com ícone e cor; divisor `---`.
- [ ] Título comprido quebra em várias linhas; Enter no título vai para o texto.
- [ ] Colar texto com "- " e "# " → vira lista e título.
- [ ] Clique direito no texto → **anotar o que acontece** (hoje não há menu; ver plano, item
      "Menu do botão direito").
- [ ] Palavra escrita errada aparece sublinhada (corretor do Windows).

## 3. Páginas e árvore

- [ ] Ctrl+N cria página nova no nível principal, com o cursor no título.
- [ ] Botão ＋ de uma página cria subpágina; a árvore expande.
- [ ] `/página` dentro de uma página cria o bloco "Página" que abre a subpágina.
- [ ] Arrastar uma página na barra lateral para antes, depois e dentro de outra → a árvore muda e
      continua igual depois de fechar e abrir.
- [ ] Favoritar (☆) → a página aparece em Favoritos; tirar dos favoritos.
- [ ] Mandar para a Lixeira (🗑) → aviso com Desfazer; Desfazer volta ao mesmo lugar.
- [ ] Lixeira › Restaurar → a página volta; Lixeira › Excluir → pede confirmação e some de vez.
- [ ] Excluir um bloco "Página" no editor → a subpágina vai para a Lixeira com aviso e Desfazer.
- [ ] Mover blocos para outra página (⠿ › Mover para…) → aviso com Desfazer que volta tudo.
- [ ] Trilha no topo (Página › Subpágina) abre a página clicada.

## 4. Busca

- [ ] Ctrl+K → busca; digitar parte de uma palavra sem acento ("acao") acha "ação".
- [ ] Busca acha texto dentro de tabela, legenda de imagem e nome de anexo.
- [ ] Enter abre a página; Esc fecha a busca.
- [ ] Busca por um termo de uma página recém-editada (sem fechar o app) → já aparece.
- [ ] Ctrl+F dentro de uma página → **anotar o que acontece** (hoje não existe; ver plano).

## 5. Imagens

- [ ] Colar uma imagem (print com Win+Shift+S) → aparece e continua lá depois de reabrir.
- [ ] Arrastar uma imagem do Explorador para a página → aparece.
- [ ] Copiar imagem de um site e colar → a imagem é guardada no cofre (continua aparecendo sem
      internet).
- [ ] Sem internet, inserir imagem por link → cartão "Imagem indisponível" com o motivo e "Tentar de
      novo".
- [ ] Botão ⬇ da imagem → menu PNG/JPEG/WebP → salva no formato escolhido; GIF continua GIF.
- [ ] Adicionar capa → capa aleatória; Trocar capa → busca (Openverse sem chave) mostra resultados;
      reposicionar a capa e soltar → fica na posição.
- [ ] Configurações › Pixabay com chave falsa → mensagem clara de chave não aceita (sem mostrar a
      chave).

## 6. Importação do Notion (usar cofre de teste)

- [ ] Configurações › Importar do Notion › escolher um .zip "Markdown & CSV" → progresso
      "Importando N de M"; no fim, "✓ N página(s) importada(s)".
- [ ] Subpáginas do Notion ficam como subpáginas; imagens aparecem (inclusive sem internet depois).
- [ ] Banco de dados (.csv) vira página com tabela; anexos (pdf, xlsx) viram blocos de arquivo que
      abrem no programa padrão.
- [ ] Callouts do Notion viram Destaque com o emoji.
- [ ] Nomes com acento (páginas e imagens) chegam certos.
- [ ] Cancelar no meio → "Importação cancelada", as já importadas ficam.
- [ ] Escolher um .zip que não é do Notion → mensagem "Não achei páginas nesse .zip…".

## 7. Backup (usar cofre de teste para restaurar)

- [ ] Configurações › Backup mostra a pasta (OneDrive ou Documentos) e a data do último backup.
- [ ] "Fazer backup agora" → mensagem de sucesso; aparece `caderno-AAAA-MM-DD_hh-mm-ss.json.gz` em
      `versoes\` da pasta de backup.
- [ ] Editar algo, fechar o app → um backup novo aparece na pasta (backup de saída).
- [ ] Restaurar um backup → confirmação; depois de restaurar, as páginas voltam ao estado do backup e
      existe um backup novo de segurança feito logo antes.
- [ ] Escolher como backup um arquivo qualquer renomeado para .gz → "Esse arquivo não é um backup do
      Meu Caderno. Nada foi alterado".
- [ ] Desligar o backup automático e ligar de novo → a opção fica gravada depois de reabrir.

### 7.1 Restaurar uma página de um backup (desde a 1.1)

Antes: ter uma página com uma imagem e um arquivo anexado e uma subpágina, fazer "Fazer backup
agora", depois mudar o texto dela (ou mandá-la para a Lixeira e esvaziar).

- [ ] Abrir de três jeitos: Configurações › Backup › "Restaurar uma página…"; Ctrl+K › "Restaurar
      página de um backup"; na Lixeira, o link "Procurar num backup".
- [ ] **Passo 1:** os backups aparecem do mais novo para o mais antigo, com data e hora legíveis e
      o número de páginas. Um backup que não dá para ler aparece desativado com "Não foi possível
      ler este backup".
- [ ] **Passo 2:** escolher um backup → aparece a árvore dele (as páginas que estavam na Lixeira
      vêm marcadas). Digitar parte de um título no campo de busca filtra a lista.
- [ ] Escolher a página → a prévia mostra o conteúdo (só leitura: não dá para editar) e diz se ela
      está "Igual à atual", "Diferente da atual" ou "Não existe mais no caderno".
- [ ] "Restaurar cópia" **sem** marcar "Junto com as subpáginas" → abre uma página nova no fim da
      lista de páginas da barra lateral, "<título> (restaurada de DD/MM/AAAA)", sem as subpáginas (no lugar delas, uma
      linha "(subpágina não restaurada junto)"). A página atual com o mesmo nome continua igual.
- [ ] De novo, **marcando** "Junto com as subpáginas" → a cópia vem com as subpáginas dentro dela.
- [ ] A imagem e o arquivo anexado aparecem na cópia e abrem.
- [ ] Aviso "Página restaurada — Desfazer": clicar em Desfazer → a cópia vai para a Lixeira; a
      página atual continua lá, sem mudança.
- [ ] Na pasta de backup, nada mudou (os arquivos do backup continuam com a mesma data de
      modificação).
- [ ] Teclado: Tab e Shift+Tab não saem do painel, ↑ ↓ andam na lista de páginas, Esc fecha e o foco
      volta para o botão que abriu.

## 8. Temas

- [ ] Configurações › Tema: Claro, Escuro e Sistema; trocar o tema do Windows com "Sistema" → o app
      acompanha na hora.
- [ ] Barra de título da janela acompanha o tema.
- [ ] Ctrl+K › alternar tema funciona.
- [ ] No tema claro, textos secundários (datas, dicas) dão para ler com conforto (anotar se não).

## 9. Configurações

- [ ] Ctrl+, abre as Configurações; Esc ou ✕ fecham.
- [ ] Seção Cofre mostra `Documentos\Meu Caderno`; "Abrir pasta" abre no Explorador.
- [ ] Trocar a pasta do cofre (para a de teste) → o app recarrega mostrando o outro cofre; voltar
      para a pasta normal → as páginas de antes estão todas lá.
- [ ] Ao abrir as Configurações, nada "pula" de lugar (as seções aparecem já na posição final).
- [ ] Mensagens das Configurações ficam visíveis no topo mesmo com o painel rolado.

## 10. Atualizações da Store

- [ ] Configurações mostra **"Atualizações pela Microsoft Store"** com a versão atual e a explicação
      (Biblioteca › Obter atualizações); **não** aparece "Verificar agora" do GitHub.
- [ ] Nenhum aviso "Versão X.Y.Z pronta para instalar" aparece (o atualizador do GitHub fica
      desligado na Store).
- [ ] Depois de publicar uma versão nova: Microsoft Store › Biblioteca › Obter atualizações → o app
      atualiza; ao abrir, mostra a versão nova e todas as páginas continuam lá.
- [ ] Atualizar com o app aberto → a Store pede para fechar ou atualiza ao fechar; nada digitado
      antes de fechar se perde.

## 11. Privacidade e dados da Store

- [ ] Configurações › Privacidade → o link abre a política no navegador.
- [ ] O cofre está em `Documentos\Meu Caderno` (pasta real, a mesma da versão do GitHub).
- [ ] Sem chave de IA e sem buscar capas, usar o app por alguns minutos: nenhum pedido de permissão
      (câmera, microfone, localização, notificações) aparece.
- [ ] Colar uma chave falsa do Gemini e conferir em
      `%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_*\LocalCache\Roaming\meu-caderno` se o
      arquivo `meu-caderno-ia.json` foi parar ali (anotar o caminho exato no LOJA.md). O arquivo tem
      `chaveCifrada`, nunca a chave em texto.
- [ ] Se a versão do GitHub já foi usada neste PC: a Store mostra o mesmo cofre e as mesmas
      configurações.
- [ ] Com a versão da Store aberta, abrir a versão do GitHub (instalador/portátil) → **anotar** se
      ela só traz a janela da Store para a frente ou se abre uma segunda janela (não editar nas
      duas ao mesmo tempo).
- [ ] Desinstalar e reinstalar pela Store (com cofre normal) → as páginas continuam lá; anotar se a
      pasta do cofre e as chaves foram mantidas.

## 12. Assistente de IA (chave falsa e modo manual)

- [ ] Ctrl+J ou ✨ Assistente abre o painel; Esc fecha.
- [ ] Modo manual: Resumir → "Copiar pedido" copia; colar uma resposta qualquer em Markdown →
      prévia → Aplicar → o resumo entra no topo; Ctrl+Z desfaz.
- [ ] Organizar no modo manual com uma resposta que não é JSON → mensagem "A resposta não veio no
      formato esperado".
- [ ] Configurações › Assistente de IA › Gemini com chave falsa → "A chave do Gemini não foi aceita"
      (sem mostrar a chave).
- [ ] Sem internet (Wi-Fi desligado), salvar a chave ou pedir ao Gemini → **anotar a mensagem** (hoje
      pode aparecer um texto técnico como `net::ERR_INTERNET_DISCONNECTED`).
- [ ] Com uma chave real (se tiver): Resumir → "Pensando… N s" → prévia; Cancelar no meio volta à
      escolha e nada muda na página.
- [ ] Melhorar numa página com Destaque, anexo e subpágina → **anotar** o que some na prévia/ao
      aplicar (ver plano, bug 20); Ctrl+Z desfaz tudo.

## 13. Exportação

- [ ] Exportar a página para PDF, Word, Markdown, HTML e TXT → aviso "Exportado" com Abrir e
      Mostrar na pasta; cada arquivo abre certo, com as imagens.
- [ ] Markdown → a pasta `nome-imagens` aparece ao lado com as imagens.
- [ ] Exportar com o arquivo de destino aberto no Word → mensagem de erro clara (sem travar).

## 14. Teclado e acessibilidade

Desde a 1.1 (rodada 3), a barra lateral e os painéis funcionam só pelo teclado. Usar o tema
claro e o escuro.

- [ ] **Foco visível:** Tab percorre Buscar, Nova página, a árvore de páginas, Lixeira e
      Configurações, sempre com um contorno azul no que está com o foco (anotar onde ele some).
      Clicar com o mouse não mostra o contorno.
- [ ] **Entrar e sair da árvore:** com o cursor no editor, Ctrl+Shift+E leva o foco para a página
      aberta na barra lateral; Esc volta para o editor, com o cursor onde estava. Vindo de "Nova
      página", um Tab também entra na árvore pela página aberta (ou pela primeira, se a aberta
      estiver dentro de uma página recolhida).
- [ ] **Andar na árvore:** ↑ ↓ (passa de Favoritos para Páginas), Home e End; → expande e, se já
      estiver expandida, vai para a primeira subpágina; ← recolhe e, se já estiver recolhida (ou
      não tiver subpáginas), vai para a página de cima. Digitar uma letra pula para a próxima
      página que começa com ela (a mesma letra de novo vai para a seguinte).
- [ ] **Agir na árvore:** Enter ou Espaço abrem a página (o foco continua na árvore). Del manda
      para a Lixeira com o aviso "… movida para a Lixeira — Desfazer" e o foco vai para a página
      de baixo; Desfazer (ou Ctrl+Z com o foco na árvore) devolve a página ao mesmo lugar.
- [ ] **Desfazer a criação de uma página (desde a 1.1, rodada 4; só com a página vazia desde a
      rodada 4d):** "＋ Nova página", o ＋ de uma página (com o mouse e pelo Tab) e Ctrl+N mostram
      o aviso "Página criada — Desfazer". Desfazer logo em seguida (pelo aviso ou com Ctrl+Z com o
      foco na árvore) → a página vazia some de vez (não vai para a Lixeira), a página que estava
      aberta volta e o foco volta para onde estava. Escrever um título ou texto, trocar o ícone,
      pôr capa ou criar uma subpágina dentro → o botão Desfazer some do aviso (ele continua como
      "Página criada" até o tempo acabar) e o Ctrl+Z com o foco na árvore não faz nada: a página
      continua lá, fora da Lixeira, com o título inteiro (o Ctrl+Z fora de campos de texto não
      tira letras do último campo editado). No editor, o Ctrl+Z continua desfazendo só o texto.
- [ ] **Ctrl+Z na própria página recém-criada (desde a 1.1, rodada 4b; aviso e refazer desde a
      rodada 4c):** criar uma página e, com o cursor no título ou no editor dela, apertar Ctrl+Z →
      a página vazia some de vez (não vai para a Lixeira), a página que estava aberta volta e o foco
      volta para onde estava, com o aviso "📄 Página vazia apagada — Desfazer" (o mesmo do 🗑).
      Escrever "abc" no editor (ou no título), apertar Ctrl+Z até o texto sumir e mais um Ctrl+Z →
      desfaz a criação. Com título, texto, capa, ícone trocado ou subpágina, o Ctrl+Z não apaga
      nada (nem manda para a Lixeira). Trocar de página e voltar (ou criar outra página) → o Ctrl+Z nela não apaga mais.
- [ ] **Trazer de volta a página cuja criação foi desfeita (desde a 1.1, rodada 4c):** com o aviso
      "📄 Página vazia apagada — Desfazer" na tela (desfeita pelo aviso "Página criada", pelo Ctrl+Z
      na árvore ou na página), Desfazer → ela volta no mesmo lugar (mesmo pai e posição), aberta e
      com o cursor no título; um novo Ctrl+Z nela, ainda vazia, a apaga de novo. Ctrl+Shift+Z ou
      Ctrl+Y fazem o mesmo que o Desfazer com o foco no editor da página que voltou a ficar aberta
      (sem nada para refazer nele), na árvore ou fora de campos de texto; o Ctrl+Z com o foco na
      árvore também. Se no editor houver texto para refazer (o ↷ ativo), o atalho refaz o texto e a
      página não volta; no título, na busca (Ctrl+K) e no Ctrl+F o atalho fica com o campo. Volta
      uma vez só (Desfazer e atalho juntos não a duplicam). Depois que o aviso some, o
      Ctrl+Shift+Z/Ctrl+Y não traz mais nada. Desde a rodada 4d, uma página com conteúdo não tem a
      criação desfeita por nenhum caminho (a mensagem "…já tinha conteúdo e foi para a Lixeira"
      não existe mais).
- [ ] **Página vazia pelo 🗑 ou Del (desde a 1.1, rodada 4b):** numa página sem título, sem texto,
      sem capa, com o ícone padrão e sem subpáginas, o 🗑 (mouse ou Tab+Enter) ou o Del na árvore
      a apagam de vez (não aparece na Lixeira e o contador não muda), com o aviso "📄 Página vazia
      apagada — Desfazer". Desfazer (pelo aviso ou Ctrl+Z com o foco na árvore) → ela volta no
      mesmo lugar (mesmo pai e mesma posição, favorita se era). Se o pai foi para a Lixeira antes,
      ela volta no nível principal. Uma página com qualquer coisa (uma letra, título, capa, ícone
      trocado ou subpágina) vai para a Lixeira como antes.
- [ ] **Ações do item:** com o foco numa página, ☆ ＋ 🗑 aparecem (sem o mouse por cima); Tab passa
      por elas (Favoritar, Nova subpágina, Lixeira) e Enter aciona; o Tab seguinte sai para a
      Lixeira do rodapé. Shift+Tab volta.
- [ ] **Painéis:** Configurações (Ctrl+,), Assistente (Ctrl+J), busca (Ctrl+K), "Mover para…"
      (Ctrl+Shift+P) e Atalhos (F1): Tab e Shift+Tab várias vezes nunca saem do painel; Esc fecha
      e o foco volta para onde estava (editor ou o botão que abriu). Atalhos aberto pelas
      Configurações: o Esc fecha só os Atalhos.
- [ ] **Campos:** o título da página mostra o contorno quando o foco chega pelo teclado (Tab a
      partir do ícone, Ctrl+N), mas não quando é clicado; os campos da busca e das Configurações
      ficam com a borda (ou a linha) azul.
- [ ] Nos avisos, Tab chega ao × e Esc fecha só o aviso.
- [ ] **Leitura:** textos cinza (datas da Lixeira, "Favoritos"/"Páginas", contador do Ctrl+F,
      dicas, placeholders) estão fáceis de ler nos dois temas, inclusive com o brilho da tela baixo.
- [ ] **Narrador do Windows (teste curto):** Ctrl+Win+Enter liga (e desliga no fim). Na barra
      lateral (Ctrl+Shift+E): ao andar com ↑ ↓, ele lê o nome da página, "item de árvore", se está
      expandido ou recolhido, o nível e se é a página aberta (selecionado); "Favoritos" e "Páginas"
      aparecem como o nome das duas árvores. Tab nas ações: lê "Favoritar: <página>", "Nova
      subpágina em <página>", "Mover para a lixeira: <página>" (não "estrela branca"). Nas
      Configurações (Ctrl+,): lê "Configurações, caixa de diálogo"; os botões só com símbolo
      (✕) são lidos como "Fechar". Anotar o que ele lê errado ou não lê.
- [ ] Zoom: ver a seção 16 (desde a 1.1.1).

## 15. Fechar e reabrir

- [ ] Digitar e fechar pelo X logo em seguida → ao reabrir, o último texto está lá.
- [ ] Trocar de página logo depois de digitar e fechar → as duas páginas têm o texto.
- [ ] Renomear uma página e fechar logo depois → o título novo aparece na barra lateral ao reabrir.
- [ ] Fechar pelo ícone da barra de tarefas (botão direito › Fechar janela) → mesmo comportamento
      do X.
- [ ] Com o app aberto e uma edição recente, reiniciar o Windows → ao voltar, anotar se o último
      texto ficou (risco conhecido, plano bug 3).
- [ ] Gerenciador de Tarefas: depois de fechar, não sobra processo "Meu Caderno".

## 16. Novidades da 1.1.1

### 16.1 Zoom com Ctrl

- [ ] Ctrl + roda do mouse para cima / para baixo → a janela inteira aumenta / diminui e aparece
      um aviso pequeno embaixo, no meio da página ("110%", "125%"…), que some em ~1,5 s. Nos dois
      temas.
- [ ] Ctrl e a tecla **+/=** ao lado do Backspace (com e sem Shift), Ctrl e o **+** do teclado
      numérico → aumenta. Ctrl e **−** (normal e do numérico) → diminui. **Ctrl+0** (e o 0 do
      numérico) → volta a 100%.
- [ ] Em 50%, 100%, 175% e 200%, o aviso **não** cobre o nome da página, o ↶ ↷, a barra do Ctrl+F
      nem a barra de rolagem.
- [ ] Mandar uma página para a Lixeira e mudar o zoom com o aviso "… — Desfazer" na tela → o aviso do
      zoom aparece acima dele, sem cobrir. O mesmo com 2 blocos selecionados (Ctrl+clique nos ⠿) e a
      barra "2 blocos selecionados".
- [ ] Passos: 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200%. Não passa de 50% nem de 200% (o
      aviso mostra "50%" / "200%").
- [ ] Com o cursor no meio de um texto: o zoom muda e o cursor continua no mesmo lugar (nada é
      digitado). Também com o foco no título, na barra lateral, no Ctrl+K, no F1, nas Configurações e
      no Ctrl+F.
- [ ] Ctrl + roda em cima da barra lateral (com muitas páginas) ou do F1: muda o zoom e a lista
      **não** rola junto. Sem Ctrl, a roda rola normalmente.
- [ ] Em 150% e em 67%: menu "/", barra de formatação (selecionar texto), ⠿, Ctrl+F, Ctrl+K,
      capas e o Assistente ficam no lugar certo e dá para clicar em tudo.
- [ ] Fechar e abrir de novo → o app volta com o mesmo zoom.
- [ ] Touchpad (se tiver): o gesto de pinça ou dois dedos com Ctrl muda o zoom em passos, sem pular
      vários de uma vez.
- [ ] AltGr (ex.: AltGr+= para digitar um símbolo) no editor **não** muda o zoom.

### 16.2 Ctrl+Z / Ctrl+Y com o foco fora de qualquer campo

- [ ] Digitar algo no texto de uma página, clicar numa área vazia (barra do topo, ao lado do nome
      da página) e apertar **Ctrl+Z** → desfaz a digitação da página, como o botão ↶. **Ctrl+Y** (ou
      Ctrl+Shift+Z) → refaz, como o ↷.
- [ ] Digitar no **título**, clicar numa área vazia e apertar Ctrl+Z → o título **não** perde
      letras (antes perdia). Dentro do título, o Ctrl+Z continua desfazendo o título.
- [ ] Com o foco num campo do Ctrl+K, do Ctrl+F ou das Configurações, o Ctrl+Z desfaz só o campo.
- [ ] Mandar uma página para a Lixeira pelo 🗑 da barra lateral, clicar numa área vazia e apertar
      Ctrl+Z → a página volta (e o texto da página aberta não muda junto).
- [ ] Ctrl+N (página nova, vazia), clicar numa área vazia e apertar Ctrl+Z → a página nova some
      (como o ↶); Ctrl+Y → ela volta. Com título ou texto, nada acontece.
- [ ] Com a **Lixeira** aberta (sem página), clicar numa área vazia e apertar Ctrl+Z / Ctrl+Y → nada
      acontece.
- [ ] **Abrir o app e, sem digitar nada**, selecionar um texto, trocar o tipo do bloco pela barra de
      formatação (Texto → Título 1) e apertar Ctrl+Z logo depois, com a barra ainda na tela → volta a
      Texto na hora (antes não acontecia nada). **Ctrl+Y** (ou Ctrl+Shift+Z) → Título 1 de novo.
- [ ] O mesmo com Título 1 → Lista, com o negrito (botão B) e com uma cor do seletor de cor.
- [ ] Digitar letras no título, depois trocar o tipo de um bloco pela barra e apertar Ctrl+Z → o bloco
      volta e o título **não** perde letras.
- [ ] Selecionar um texto, botão de link, digitar um endereço e apertar Ctrl+Z várias vezes dentro do
      campo → só o campo muda, a página não. Digitar de novo, Enter e Ctrl+Z → o link sai do texto.
- [ ] Menu do ⠿ › Duplicar e depois Ctrl+Z → a cópia some; ⠿ › Excluir e Ctrl+Z → o bloco volta.
- [ ] Bloco de código: trocar a linguagem e apertar Ctrl+Z → volta à linguagem anterior.

### 16.3 Pasta dos registros (só na versão da Store)

- [ ] Configurações › Sobre e suporte › **Abrir a pasta dos registros** → o Explorador abre uma
      pasta **com** o arquivo `meu-caderno.log`. Anotar o caminho:
      `%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_…\LocalCache\Roaming\meu-caderno\registros`
      (PC que nunca teve a versão do GitHub) ou `%APPDATA%\meu-caderno\registros` (PC que já tinha).
- [ ] O `meu-caderno.log` aberto tem as linhas de hoje (início da versão 1.1.1 · Microsoft Store).
- [ ] **Copiar informações para suporte** continua sem o nome do seu usuário (aparece
      `%USERPROFILE%`) e sem caminhos de pastas.
- [ ] Na versão do GitHub (instalador ou portátil), o mesmo botão abre a pasta de sempre.

### 16.4 Barras de rolagem no tema escuro

- [ ] Tema **Escuro**: as barras de rolagem da barra lateral (com muitas páginas), da página, das
      Configurações, do Ctrl+K, do F1 e do menu "/" ficam escuras. Tema **Claro**: claras, como antes.
- [ ] Tema **Sistema**: trocar o modo claro/escuro do Windows → as barras trocam junto com o app.
- [ ] No tema escuro, conferir que nada ficou difícil de ler: campos das Configurações (texto e texto
      de exemplo), caixas de marcar, lista de modelos da IA e lista de tarefas na página.

## 17. Novidades da 1.2

### 17.1 Fundo forte

- [ ] Selecionar um texto → botão de cor da barra → três colunas: Texto, Fundo e **Fundo forte**,
      esta com 9 cores. Cabe na tela sem rolar.
- [ ] Escolher "Vermelho" em Fundo forte → fundo vermelho vivo com letra branca. Amarelo e laranja
      fortes ficam com letra escura.
- [ ] No mesmo texto, trocar para o vermelho da coluna Fundo → volta o tom claro de sempre.
      "Automático" tira o fundo.
- [ ] Ctrl+Z e Ctrl+Y desfazem e refazem a cor.
- [ ] Menu ⠿ › Cores → o bloco inteiro com fundo forte. Testar também numa frase de destaque e, com
      Ctrl+clique em vários ⠿, pela barra de seleção.
- [ ] Texto com cor escolhida (ex.: vermelho) + fundo azul forte → a letra fica branca. Tirar o
      fundo → o vermelho volta.
- [ ] Trocar o tema (claro e escuro) → as 9 cores continuam fáceis de ler nos dois.
- [ ] Abrir páginas antigas com fundos coloridos → iguais a antes.
- [ ] Copiar um trecho com fundo forte e colar em outra página → a cor vai junto.
- [ ] Copiar e colar no Word ou num e-mail → o texto chega legível. (Num bloco pintado inteiro, a
      cor da letra pode não ir junto: anotar se ficar ruim de ler.)
- [ ] Fechar e abrir o app → as cores continuam.
- [ ] Exportar a página: PDF, HTML e Word com os fundos fortes e o texto legível; Markdown e texto
      só com o texto, sem faltar nada. Abrir o .docx no Word de verdade.

### 17.2 Endereço do link

- [ ] Passar o mouse num link → a barrinha mostra o endereço antes de "Editar link".
- [ ] Link comprido → cortado com "…"; parar o mouse em cima do endereço mostra ele inteiro.
- [ ] Pôr o cursor dentro do link com as setas → a mesma barrinha aparece.
- [ ] Clicar no endereço → não acontece nada. O botão de abrir continua abrindo no navegador (e, num
      link `mailto:`, no programa de e-mail).
- [ ] Editar e remover o link continuam funcionando.
- [ ] Link perto da borda direita, em 50%, 100% e 200% de zoom → a barrinha aparece inteira e não
      cobre o próprio link.

### 17.3 Barra do Ctrl+F em zoom alto

- [ ] Zoom em 200% (Ctrl +) e Ctrl+F → a barra aparece inteira: campo, contador, ↑, ↓ e ✕.
- [ ] Digitar uma palavra que existe e uma que não existe ("Nenhum resultado") → dá para ver o que
      foi digitado nos dois casos.
- [ ] Encolher a janela ao mínimo em 100%, 150% e 200% → a barra continua inteira. Na mais estreita
      ela passa por cima da barra lateral; ✕ ou Esc devolve tudo.
- [ ] Enter, Shift+Enter, F3, Shift+F3, ↑ e ↓ andam pelos resultados; Esc fecha.

### 17.4 Fundo do texto num retângulo só (rodada 1b)

- [ ] Item de lista "3FN: sem dependência transitiva", com "3FN:" em negrito → selecionar a linha
      toda → Fundo forte › Vermelho → um retângulo só, sem degrau nem recorte entre "3FN:" e o resto.
- [ ] O mesmo com itálico, link, sublinhado, cor de texto e dois espaços seguidos no meio do trecho,
      nos fundos claros e fortes, nos dois temas → sempre contínuo; cantos arredondados só no começo
      e no fim do trecho.
- [ ] Trecho pintado comprido que quebra de linha → a faixa é cortada reta na beirada e continua na
      linha de baixo (como um marca-texto), sem cantos no meio.
- [ ] Digitar dentro do trecho, pôr negrito no meio (Ctrl+B) e desfazer (Ctrl+Z) → continua um
      retângulo só.
- [ ] Exportar HTML e PDF → os trechos também saem contínuos.

### 17.5 Word: blocos pintados seguidos separados (rodada 1b)

- [ ] Página com vários parágrafos seguidos de fundo forte (cinza, verde, azul, roxo) → exportar
      para Word e abrir no Word de verdade → uma faixa branca fina entre um bloco e outro, como no
      app.
- [ ] Um bloco pintado com filhos (parágrafo e item de lista dentro) → os filhos continuam na
      faixa do pai, sem branco entre o pai e eles.
- [ ] Listas pintadas (marcadores e números), destaques e tabelas → continuam certos (numeração
      seguida, destaque inteiro, tabela sem faixa estranha).
- [ ] O mesmo no HTML e no PDF.

### 17.6 Fundo do texto por cima do fundo do bloco (rodada 1b)

- [ ] Tema escuro: bloco com Fundo forte › Rosa e, dentro dele, um trecho com Fundo › Laranja
      (claro) → o trecho aparece num laranja claro de verdade, com letra escura, sem parecer
      transparente.
- [ ] Testar as quatro combinações (claro em forte, forte em claro, claro em claro, forte em forte),
      nos dois temas, também num destaque e numa célula de tabela → o fundo do texto sempre por
      cima, com a cor dele, e a letra fácil de ler.
- [ ] Exportar HTML, PDF e Word → o fundo do texto também aparece por cima do fundo do bloco.

### 17.7 Prévia da cor ao passar o mouse (rodada 1b)

- [ ] Selecionar um texto → botão de cor → passar o mouse pelas cores das três colunas → o texto
      mostra cada cor na hora (no Fundo forte, com a letra branca ou escura), sem piscar.
- [ ] Tirar o mouse da lista → o texto volta como estava. Esc ou clicar fora → volta e o menu fecha.
- [ ] Clicar numa cor → aplica. Um Ctrl+Z desfaz só o clique (as cores só olhadas não entram).
- [ ] Teclado: abrir o menu de cor e andar com as setas → a cor com foco aparece como prévia.
- [ ] Menu ⠿ › Cores (num parágrafo, num destaque) → o bloco mostra a cor ao passar o mouse; pelo
      teclado: setas até "Cores", Enter, e setas pelas cores.
- [ ] Ctrl+clique em vários ⠿ → Cor → todos os blocos mostram a prévia juntos.
- [ ] Passar o mouse por várias cores e fechar sem clicar → as setas de desfazer (↶ ↷) não mudam
      e nada é gravado.
- [ ] Com a prévia na tela, trocar de página (Ctrl+K) e voltar → a página está como antes.

### 17.8 Capas: a Galeria lembra a última busca (rodada 1b)

- [ ] Página que nunca teve busca → Trocar capa › Galeria → o campo vem com o título e mostra as
      fotos dele.
- [ ] Buscar "brasil" → fechar → abrir a Galeria de novo na mesma página → vem "brasil" com as
      mesmas fotos, na hora, sem "Buscando…".
- [ ] Outra página → a Galeria sugere o título dela.
- [ ] Na página do "brasil", clicar em "Buscar pelo título" → busca pelo título e, nas próximas
      vezes, volta a sugerir o título.
- [ ] Fechar o app e abrir de novo → a Galeria da página do "brasil" vem com "brasil" e busca uma
      vez.

### 17.9 Novidades da versão (rodada 1b)

- [ ] Instalar a 1.2 por cima da 1.1.1 → ao abrir, aparece uma vez a janela "Novidades da versão
      1.2.0" com a lista; "Entendi" ou Esc fecham.
- [ ] Fechar e abrir de novo → não aparece mais.
- [ ] "Ver todas as versões" → abre as versões no GitHub, no navegador.
- [ ] Ctrl+K › "Novidades da versão" e Configurações › Sobre e suporte › "Novidades da versão" →
      abrem a janela a qualquer hora.
- [ ] Tab e Shift+Tab ficam dentro da janela; leitor de tela anuncia o título. Tema escuro e zoom
      alto (Ctrl +) → a janela cabe e o "Entendi" continua visível.
- [ ] Instalação nova (sem a 1.1.1 antes) → a janela não aparece na primeira abertura.

### 17.10 Mais rápido (rodada 2)

- [ ] Página grande (umas 2000 linhas, de preferência com fundos fortes) → rolar com a roda do mouse
      e com o touchpad: sem engasgos. Comparar com a 1.1.1 no mesmo computador, se possível.
- [ ] Na mesma página, digitar e andar com as setas (no meio de trechos pintados): o cursor
      acompanha sem atraso.
- [ ] Trocar de página pela barra lateral e pelo Ctrl+K entre páginas grandes: abre rápido.
- [ ] Ctrl + roda do mouse (sem apertar outra coisa antes) → dá zoom na primeira volta e a página
      não rola; soltar o Ctrl e rolar → rola normal.
- [ ] Trechos pintados depois de digitar, Enter, Backspace e Ctrl+Z: as pontas arredondadas
      continuam certas.

### 17.11 Medir desempenho (rodada 2)

- [ ] Ctrl+K › "Medir desempenho" → explicação com "Começar" e "Cancelar". Cancelar e Esc fecham
      sem medir.
- [ ] Começar → fica só um aviso pequeno em cima com os segundos que faltam e "Parar agora".
      Usar o app por 20 s (digitar, setas, trocar de página, rolar) → aparece o resultado.
- [ ] O resultado tem versão, origem, Windows, zoom, blocos da página, tecla → tela, seta → cursor,
      troca de página, rolagem, CPU e memória. **Não** tem título nem texto de página, pasta nem o
      nome de usuário.
- [ ] Copiar → "✓ Copiado"; colar num bloco de notas → é o mesmo texto mostrado. Fechar → nada
      mais acontece.
- [ ] Configurações › Sobre e suporte › "Medir desempenho" → ao começar, as Configurações fecham;
      "Parar agora" mostra o resultado na hora.
- [ ] Com zoom 125% → o resultado diz "Zoom: 125%".
- [ ] **Na versão da Microsoft Store** (é aqui que se viu a lentidão): instalar a 1.2 pela Store →
      abrir a página que estava lenta → Ctrl+K › "Medir desempenho" › Começar → usar a página como
      de costume (digitar, setas, trocar de página e rolar) durante os 20 s → Copiar e guardar o
      texto. Conferir que diz "Origem: Microsoft Store". Fazer o mesmo na versão portátil do
      GitHub no mesmo computador, com a mesma página, e comparar os dois textos (tecla → tela, seta
      → cursor, troca de página, rolagem, CPU e "Aceleração de GPU").
- [ ] Nada gravado: o cofre e o backup não ganham arquivo novo por causa da medição.

### 17.12 Blocos pintados de uma linha (rodada 2)

- [ ] Uma página com texto, lista com marcador, lista numerada, tarefa, alternável e citação, cada
      um com fundo claro e com fundo forte, um embaixo do outro → todos com a mesma altura e o mesmo
      espaço entre eles, nos dois temas e com zoom 125% e 150%.
- [ ] O alternável com fundo forte aparece pintado (antes não aparecia).
- [ ] Blocos sem fundo continuam com o mesmo espaço da 1.1.1.
- [ ] Com zoom 125% pode haver 1 pixel de diferença entre blocos iguais, conforme a posição na
      tela (arredondamento do Windows; acontece também sem fundo e na 1.1.1).

### 17.13 Capas: arrastar e soltar (rodada 2)

- [ ] Trocar capa → as abas são "Galeria", "Do computador" e "Web".
- [ ] "Do computador": arrastar um PNG/JPEG do Explorer para a área tracejada → a área se destaca
      ao passar por cima; ao soltar, vira a capa.
- [ ] Arrastar um .txt ou um PDF → mensagem "Isso não é uma imagem…"; a capa não muda.
- [ ] "Web": arrastar uma imagem de uma página aberta no navegador → baixa e vira a capa (e
      continua aparecendo sem internet). Arrastar um link de página (não imagem) → mensagem clara.
- [ ] "Web": arrastar um arquivo de imagem do Explorer → funciona como no "Do computador".
- [ ] Soltar uma imagem fora da área tracejada (no texto, embaixo da janela da capa) → nada
      acontece (não insere a imagem na página).
- [ ] Teclado: Tab chega ao "Escolher imagem…" (Enter abre a escolha de arquivo) e, na aba Web, ao
      campo do link (colar + Enter funciona).
- [ ] Tema escuro: a área tracejada aparece e o destaque também.

### 17.14 Versão portátil: "Depois" lembrado (rodada 2)

- [ ] Versão portátil com uma versão nova publicada → aviso com "Abrir página de download" e
      "Depois". Clicar em "Depois" (ou no ×) → fechar e abrir o app → o aviso não volta para a
      mesma versão; Configurações › Atualizações continua mostrando "Versão X disponível.".
- [ ] Quando sair uma versão ainda mais nova → o aviso volta.
- [ ] Instalador e Store: nada mudou (o "Depois" do instalador continua igual).


## 18. Novidades da 1.3

### 18.1 Marca-texto com folga nas pontas (rodada 1)

- [ ] Pintar com fundo (claro e forte) um trecho no meio de uma frase → uma pequena folga (2–3 px)
      antes da primeira e depois da última letra. As letras **não saem do lugar**: comparar com a
      mesma frase sem fundo logo abaixo, ou desfazer com Ctrl+Z e olhar se nada pula.
- [ ] Trecho com g, j, p, q, y, ç e acentos (Á, Ê, Ü) → o fundo cobre as pernas e os acentos sem
      encostar no texto das linhas de cima e de baixo; a altura da linha não muda.
- [ ] Trecho pintado com negrito, itálico ou link no meio → continua um retângulo só, com folga só
      nas duas pontas.
- [ ] Trecho longo que quebra de linha → a faixa é cortada reta na beirada e continua na linha de
      baixo. (Desde a rodada 2, com a folga também na quebra: ver FS7.)
- [ ] Pintar só um pedaço de uma palavra (ex.: "pala" de "palavra") → sem folga do lado em que a
      palavra continua.
- [ ] Prévia da cor (passar o mouse pelas cores) → a folga aparece também na prévia e some ao tirar
      o mouse.
- [ ] Tema claro e escuro; zoom 100%, 150% e 200%.
- [ ] Exportar HTML e PDF → o marca-texto sai com a mesma folga e os cantos arredondados. (O Word
      não tem folga: o sombreamento dele não tem espaço interno.)

### 18.2 Página com conteúdo que o editor não aceita (rodada 1)

Só com uma **cópia** do cofre (ou um cofre de teste), nunca com o cofre de verdade.

- [ ] Numa página de teste, editar o arquivo `paginas/<id>.json` com o app fechado e trocar o
      `"type"` de um bloco por um nome inventado (ex.: `"tipoQueNaoExiste"`). Abrir a página → o
      resto aparece normalmente e, em cima, o aviso "⚠ Parte desta página não pôde ser mostrada
      (1 bloco)…".
- [ ] Editar o resto da página, trocar de página, fechar e abrir o app → o bloco estranho continua
      no arquivo, no mesmo lugar (conferir no `.json`), e o aviso volta.
- [ ] Só abrir e fechar a página, sem editar → o arquivo continua igual, byte a byte.
- [ ] Configurações › Sobre e suporte › registro de erros → uma linha "página com conteúdo que o
      editor não aceita… (tipo: tipo de bloco desconhecido)", sem o texto da página.
- [ ] Arquivo com JSON quebrado → continua a mensagem de antes ("⚠ Não consegui abrir esta
      página…"), sem apagar nada.
- [ ] Página vazia (`"blocos": []`) → abre com uma linha vazia, sem aviso.

### 18.3 App menor (rodada 1)

- [ ] Tamanho: o `Meu-Caderno-1.3.0-Portatil.exe` e o instalador ficam bem menores que os da 1.2
      (o `app.asar` estimado passa de ~66 MB para ~11 MB).
- [ ] Na versão empacotada de verdade (portátil e instalador): abrir, editar, imagens, exportar
      PDF/Word/HTML/Markdown, importar do Notion, backup e restaurar página, Assistente (com e sem
      chave), capas, "Medir desempenho".
- [ ] Atualização pelo GitHub (instalador e portátil): Configurações › Atualizações › "Verificar
      agora" responde sem erro (o electron-updater é o único pacote que ficou no `node_modules`
      do pacote).
- [ ] Store: o .appx abre e funciona igual (o electron-updater não é carregado na Store).

### 18.4 Rodada 2: roda do mouse, quebra do marca-texto, licenças e anexos sem uso

Para os testes de anexos, use uma **cópia** do cofre (ou um cofre de teste), nunca o de verdade.

**Roda do mouse nas janelas**

- [ ] **FS1 — Novidades, janela pequena.** Deixar a janela do app em ~800×600 e o zoom em 150%
      (Ctrl+= três vezes). Abrir uma página comprida e rolar até o meio dela. Abrir Configurações ›
      Sobre e suporte › "Novidades da versão" › "Ver todas as versões". Com o mouse em cima da
      lista, girar a roda até o fim → a lista rola até a última versão; o rodapé ("Entendi")
      continua visível o tempo todo. Continuar girando no fim e depois voltar ao começo e continuar
      girando para cima → **a página de trás não se mexe** (conferir fechando o painel: ela está no
      mesmo lugar).
- [ ] **FS2 — Fundo escurecido e cabeçalho.** Com as Novidades abertas, girar a roda em cima do
      fundo escurecido (fora do painel) e em cima do título do painel → nada rola.
- [ ] **FS3 — Teclado.** Nas Novidades, Tab até a lista (aparece um contorno) e usar Page Down,
      Page Up, setas, Home e End → a lista rola; a página de trás não.
- [ ] **FS4 — Tema escuro.** Tema escuro, Novidades abertas → a barra de rolagem da lista é escura.
- [ ] **FS5 — Zoom com a janela aberta.** Com as Novidades abertas, Ctrl+roda → o zoom muda (o
      aviso de zoom aparece), como antes.
- [ ] **FS6 — Todas as outras.** Repetir FS1 e FS2 (roda no meio, no fim e no começo) em: Atalhos
      (F1), Configurações (cada seção, até Atualizações), Licenças de terceiros, Medir desempenho
      (antes e depois de medir), Capa (Galeria, Web, Do computador), Ctrl+K, Assistente, Restaurar
      uma página…, "Mover para…" de um bloco, menu de linguagem de um bloco de código e a caixa
      "Esvaziar a Lixeira?" → em todas a roda rola só a janela (quando ela é maior que a tela) e
      nunca a página.

**Marca-texto onde a linha quebra**

- [ ] **FS7 — Quebra com corte reto.** Pintar (fundo claro amarelo e depois fundo forte vermelho)
      um trecho comprido que quebre em 3 linhas → no fim de cada linha a faixa passa um pouquinho
      (2–3 px) da última letra, e no começo da linha de baixo começa um pouquinho antes da primeira
      letra; os cantos nesses lados são **retos**; só a primeira e a última ponta do trecho são
      arredondadas.
- [ ] **FS8 — Letras no lugar.** Na mesma frase, comparar com uma cópia sem fundo logo abaixo (ou
      Ctrl+Z / Ctrl+Y) → nenhuma letra anda, a quebra de linha é a mesma e a altura da linha também.
      Conferir de perto a primeira letra do trecho e a letra antes de um negrito: nenhuma fica
      cortada (um "O" não vira "C").
- [ ] **FS9 — Negrito, itálico e link.** Trecho pintado com negrito, itálico e link no meio,
      quebrando de linha → um retângulo contínuo por linha, sem degraus; a folga da quebra aparece
      também quando a linha termina num negrito ou link.
- [ ] **FS10 — Título e lista.** Um título (H2) e um item de lista pintados que quebrem de linha →
      igual; no título a folga também não cobre a letra de antes.
- [ ] **FS11 — Vizinhos e fundo do bloco.** Dois trechos de cores diferentes colados e um trecho
      pintado num bloco com fundo verde → nenhum cobre letra do outro; o fundo do texto fica por
      cima do fundo do bloco.
- [ ] **FS12 — Prévia e Ctrl+F.** Passar o mouse pelas cores num trecho que quebra de linha → a
      prévia é igual à de antes (sem a folga da quebra); Ctrl+F achando uma palavra dentro do trecho
      → o destaque da busca aparece normal.
- [ ] **FS13 — Zoom e temas.** Repetir FS7 em 100%, 150% e 200%, claro e escuro → sem linha de
      pixels a mais embaixo da faixa.
- [ ] **FS14 — Exportar.** Exportar a página em HTML e PDF → as quebras com a mesma folga e corte
      reto; Word → igual ao de antes (sem folga).

**Licenças de terceiros**

- [ ] **FS15 — Lista completa.** Configurações › Sobre e suporte › Licenças de terceiros → aparecem
      BlockNote (com o aviso da MPL-2.0), React, Mantine, ProseMirror, Tiptap, docx, Shiki e o
      electron-updater; não aparecem TypeScript, ESLint, Vite, electron-builder nem pacotes
      `@types/...`. A lista vai até o fim com a roda do mouse.

**Anexos sem uso** (Configurações › Cofre)

- [ ] **FS16 — Procurar.** Numa página de teste, colar 3 imagens e anexar um PDF; esperar 1 hora (ou
      usar um cofre de teste com anexos antigos); apagar 2 imagens e o PDF da página. Clicar em
      "Procurar anexos sem uso" → aparecem só esses 3, com miniatura das imagens, tamanho, data e o
      total em KB/MB. A imagem que ficou na página **não** aparece.
- [ ] **FS17 — Lixeira, capa e página aberta.** Mandar para a Lixeira uma página com imagem, pôr
      uma capa de imagem em outra e colar uma imagem nova numa página aberta e já procurar → nenhuma
      delas aparece (a da Lixeira continua em uso; a colada agora tem menos de 1 hora e foi gravada).
- [ ] **FS18 — Quarentena.** "Mover 3 anexos para a quarentena…" → a caixa explica que nada é
      apagado; confirmar → mensagem com quantos foram; "Na quarentena: 3 arquivos". Em Abrir pasta,
      conferir a pasta `anexos-sem-uso\<data>` com os 3 arquivos, e que eles saíram de `anexos`.
- [ ] **FS19 — Desfazer traz de volta.** Logo depois de FS18, voltar à página e usar Ctrl+Z até a
      imagem apagada voltar → ela aparece normalmente (voltou sozinha da quarentena para `anexos`).
- [ ] **FS20 — Devolver todos.** "Devolver todos" → os arquivos voltam para `anexos` e a pasta
      `anexos-sem-uso` some.
- [ ] **FS21 — Página que não abre.** Com o app fechado, estragar uma página de teste (apagar o fim
      do `paginas/<id>.json` dela). Abrir e procurar → mensagem dizendo qual página não pôde ser lida
      e que a procura foi cancelada; nada muda. Consertar ou apagar o arquivo depois.
- [ ] **FS22 — Restaurar backup com anexo na quarentena.** Ligar o backup, fazer um backup, apagar a
      imagem de uma página e mandá-la para a quarentena; apagar a cópia dela na pasta `anexos` do
      backup; "Restaurar backup…" e escolher o backup feito → a imagem volta e aparece. Repetir com
      "Restaurar uma página…".
- [ ] **FS23 — Esvaziar.** Mandar algo para a quarentena e "Esvaziar a quarentena…" → caixa de
      perigo (foco em Cancelar), "não pode ser desfeito"; confirmar → mensagem com quantos foram
      apagados e a pasta some. Se antes uma página voltou a usar um deles (FS22), ele volta para
      `anexos` em vez de ser apagado.
- [ ] **FS24 — Anexo apagado de vez.** Depois de FS23, restaurar um backup que use um anexo apagado
      (e sem cópia na pasta `anexos` do backup) → a restauração acontece e um aviso diz quantas
      imagens/arquivos faltam e como recuperar; a imagem aparece como "Imagem indisponível".
- [ ] **FS25 — Registro.** Configurações › Sobre e suporte › registro de erros (ou o
      `meu-caderno.log`) → linhas "Anexos sem uso: movidos para a quarentena / devolvidos / apagados
      de vez" com o nome técnico (hash) e o tamanho de cada arquivo, sem texto das páginas nem nome
      original de arquivo.
- [ ] **FS26 — Portátil, instalado e Store.** FS16, FS18 e FS20 na versão portátil, na instalada e
      na da Microsoft Store (cada uma com o seu cofre de teste) → igual nas três.
