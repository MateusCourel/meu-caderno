# 🗺️ Roadmap — Meu Caderno

Documentos de planejamento:

- [Plano das próximas versões](docs/PLANO-PROXIMAS-VERSOES.md): estado da 1.0.2, bugs e riscos, funcionalidades sugeridas, versões 1.0.3/1.1 e o passo a passo de atualização na Store
- [Testes manuais](docs/TESTES-MANUAIS.md): lista de verificação do app instalado pela Store

## ✅ Feito

- Editor de blocos (BlockNote) com temas claro/escuro
- Cofre local, gravação atômica e backup automático com rotação
- Capas (Pixabay), ícones, busca Ctrl+K, arrastar páginas
- Importação do Notion (Markdown & CSV)
- Assistente de IA (Gemini): organizar, melhorar, resumir
- Exportação: DOCX, PDF, MD, HTML, TXT
- Blocos de código com destaque de sintaxe, menu de linguagem e botão copiar
- Auditoria de segurança (itens 1–4)

## 🔒 Auditoria (em andamento)

- [x] 5. Aviso visível quando o salvamento falha
- [x] 6. indice.json corrompido não trava o app
- [x] 7. Fila de gravação + fsync
- [x] 8. Limites no zip do Notion
- [x] 9. Download de imagem: timeout e limites
- [x] 10. Sandbox na janela principal (sandbox, contextIsolation e sem Node; a janela do PDF também, e sem JavaScript)
- [x] 11. CSP e bugs pequenos: política restrita na janela (só scripts do app, sem eval, sem quadros/objetos/formulários; imagens do cofre, data: e links http/https) e no HTML/PDF exportado (sem script nenhum); imagem por link http:// volta a aparecer (a política antiga bloqueava e mostrava "Imagem indisponível"); soltar arquivo com bloco selecionado não gera mais os avisos do ProseMirror no Console
- [ ] Vídeo e áudio por link http/https não tocam no app (a política só deixa tocar do cofre, como já era); avaliar guardar no cofre ou liberar
- [ ] Avisos do ProseMirror "TextSelection endpoint…" / "Position N is not within a blockContainer": a causa achada foi o soltar (arrastar) com bloco selecionado; pelo colar não se reproduziram nos testes. Se voltarem a aparecer, anotar o passo exato
- [x] Permissões do navegador negadas por padrão (sessão inteira: janela principal e janela do PDF): câmera, microfone, captura de tela, notificações, localização, MIDI, USB, serial, HID, ler a área de transferência por código e o resto. Liberadas só para a interface do app: escrever na área de transferência (botões Copiar) e tela cheia (player de vídeo). Colar (Ctrl+V) não depende de permissão
- [ ] Tela cheia do player de vídeo: liberada, mas não testada pela bateria (abriria na tela); conferir à mão
- [x] 12. Lint e fim de linha: .gitattributes com LF em todo texto (binários marcados), .editorconfig e Prettier (endOfLine: lf) concordando; projeto inteiro formatado pelo Prettier e `npm run lint` com 0 problemas (tipos de retorno nos componentes, `cause` nos erros relançados de ia.ts/imagens.ts, constantes das capas em capas.ts)
- [ ] Regras novas do React (eslint-plugin-react-hooks 7) silenciadas linha a linha com comentário, porque corrigir muda a lógica: `set-state-in-effect` em Capa.tsx (posY da capa e busca inicial), Configuracoes.tsx (leitura do cofre ao abrir) e Paleta.tsx (seleção volta ao topo); `refs` em Editor.tsx (acoesRef.current = acoes durante a renderização). Reescrever com calma (estado derivado, key, useEffectEvent) e testar
- [x] 13. Chaves de API (Gemini e Pixabay) criptografadas com o safeStorage do Electron (no Windows, ligado ao usuário do Windows): migração automática da chave antiga em texto puro (só apaga o texto puro depois que a proteção já está gravada no disco; se falhar, a chave antiga continua valendo); chave ilegível (outro PC/usuário) vira "sem chave" com aviso claro no Assistente, nas Configurações e na Capa; a chave nunca vai para a página, para o backup, para os logs nem para mensagens de erro
- [ ] Chaves: a proteção depende do arquivo "Local State" em %APPDATA%\meu-caderno (também na versão portátil). Apagar essa pasta, trocar de PC ou de usuário do Windows pede a chave de novo
- [ ] Chaves: se a proteção do Windows estiver indisponível na hora de salvar, a chave vale só até fechar o app (não é gravada em texto puro); avaliar se precisa de outra saída
- [ ] Chaves: a versão antiga do arquivo (com a chave em texto puro) pode continuar em versões anteriores do OneDrive/lixeira, se a pasta portátil estiver sincronizada; trocar a chave no site (Google AI Studio / Pixabay) resolve
- [x] 14. Abertura mais rápida: medido antes (mediana de 7 aberturas, do processo criado até dar para digitar) e depois. Cofre pequeno 439 → 396 ms; cofre de 200 páginas abrindo uma de 600 blocos com imagens e código: editor na tela 553 → 512 ms, digitar 870 → 835 ms. A tela agora é minificada (JS inicial 3,9 MB → 1,5 MB; CSS 351 → 290 KB) e Assistente, Configurações (com a importação do Notion), exportar (com o gerador de Word, ~250 KB) e o seletor de capa só são carregados na primeira vez que são abertos. Linguagens do destaque e dados de emoji já eram sob demanda (só ao aparecer um bloco daquela linguagem / ao abrir o ":"). Processo principal: ~2 ms de trabalho antes da janela (chaves decifradas em < 0,1 ms; backup só a cada 30 min e ao sair), nada para adiar; a janela já só aparecia com a página desenhada (sem tela branca)
- [ ] Abertura: o destaque de código trava a tela ~250–300 ms na primeira vez que aparece C++ (e um pouco menos com outras linguagens), porque o motor do Shiki compila a gramática. Só resolveria destacando num Worker (mudança na biblioteca e na CSP)
- [ ] Abertura: o motor do Shiki (~130 KB) ainda vai no JS inicial; tirar exige usar os pacotes @shikijs/* direto (são internos do @blocknote/code-block). Ganho estimado ~10 ms
- [ ] Abertura: o cache de código do V8 não vale para file://; servir a tela por um protocolo próprio com codeCache pouparia a compilação do JS a cada abertura (mexe na CSP, no remetente do IPC e na proteção da janela). Ganho estimado de dezenas de ms; avaliar
- [ ] Abertura: com a tela minificada, erros no Console mostram nomes curtos (sem mapa de fontes no app)

## 🛠️ Versão 1.0.3 — correções (ver [plano](docs/PLANO-PROXIMAS-VERSOES.md), seção 2)

Parte A — segurança dos dados (bugs 1, 2, 3, 4, 5 e 8 do plano), cada um com a sua bateria nova no ambiente isolado (r22 a r27, incluídas no todas.sh):

- [x] Bug 1 — cofre inacessível (pen drive removido, unidade de rede, letra que não existe, pasta apagada): a janela abre com a tela "A pasta do seu caderno não está acessível" (caminho, motivo, "Tentar de novo", "Escolher outra pasta" e "Usar a pasta padrão (…)"). A pasta padrão só é criada na primeira abertura (sem config) ou quando a pessoa escolhe; a config nunca é trocada sozinha. Erro inesperado na abertura mostra uma mensagem e encerra o processo (nunca fica vivo sem janela, segurando a instância única). Escolher a pasta nas Configurações também confere a pasta antes de trocar. Variável só de teste `MEU_CADERNO_TESTE_PASTA_COFRE` (só sem empacotar). Baterias r22 (pasta padrão + segunda abertura) e r22b (escolher outra pasta)
- [x] Bug 2 — configuração ilegível: a config do cofre é gravada com o gravarAtomico (temporário + fsync + renomear). Ilegível na abertura: cópia `meu-caderno-config.corrompido-AAAA-MM-DD_hh-mm-ss.json` (no instalado, `config.corrompido-…`), nada é regravado (nem o backup roda) até a pessoa escolher, e a tela "As configurações não puderam ser lidas" mostra a cópia e a pasta do cofre recuperada do texto ("Usar a pasta que estava nas configurações"), além de escolher outra ou a padrão. Pasta e estado do backup e a atualização automática também são recuperados do texto quando dá. IA e imagens: config ilegível vira cópia `…corrompido-…json`, aviso claro nas Configurações (seção do Assistente de IA, nos dois modos) e no seletor de capa, sem usar a chave e sem nada do conteúdo no log; só é regravada quando a pessoa salva de novo. Baterias r23 (config cortada no meio + IA e imagens) e r23b (config só "{")
- [x] Bug 3 — desligar/reiniciar/sair do Windows: `query-session-end` nunca cancela nem pergunta, só pede para a tela gravar na hora o que estiver pendente (páginas e índice, sem esperar os 0,6 s / 0,4 s); `session-end` grava de forma síncrona (temporário + fsync + renomear) a versão mais nova de tudo o que ainda estiver na fila e libera a janela para fechar. **Decisão:** o backup completo NÃO roda no desligamento (pode levar segundos com muitos anexos e o Windows encerra o processo); na próxima abertura o app compara a data do indice.json com a do último backup e, se houve mudança, o backup sai no intervalo de 30 min ou ao fechar (vale também depois de um travamento). Variável só de teste `MEU_CADERNO_TESTE_GRAVACAO_LENTA` (só sem empacotar). Bateria r24
- [x] Bug 4 — tela travada ou morta: `render-process-gone` mostra o diálogo nativo "A tela do Meu Caderno parou de funcionar" (motivo, Recarregar / Fechar); `unresponsive` mostra "não está respondendo" (Esperar / Recarregar / Fechar); X com a tela travada ou morta pergunta na hora (não espera os 10 s); o motivo (reason e código) vai para o console. Variável só de teste `MEU_CADERNO_TESTE_RESPOSTAS_TELA` (só sem empacotar). Bateria r25
- [x] Bug 5 — anexos: gravados no cofre com temporário + fsync + renomear; um arquivo com o nome (hash) certo mas tamanho ou hash diferentes é refeito com o conteúdo novo. Backup: cópia de anexo atômica, recopiada se o tamanho for diferente do original; sobras `.tmp` não vão para o backup; a restauração também copia os anexos de forma atômica. Bateria r26
- [x] Bug 8 — excluir de vez: o arquivo da página é bloqueado, a fila de gravação dele termina e só então ele é apagado; gravação na fila ou que chegue depois não o recria. Restaurar um backup libera as páginas que voltaram. Bateria r27
- [ ] Gravação síncrona do desligamento: uma gravação assíncrona que já estava renomeando no exato instante do session-end ainda pode terminar depois (janela de milissegundos); avaliar se vale tratar

Parte B — correções pequenas (bugs 14, 15, 16, 21 e 22 do plano) e a caixa de confirmação do app, com as baterias r28 a r31 (incluídas no todas.sh):

- [x] Bug 14 — `cofre://` com `%` mal formado (ex.: `cofre://anexo/%E0`): o `decodeURIComponent` não lança mais erro; endereço inválido devolve 404 e a imagem mostra o cartão "Imagem indisponível", sem erro no processo principal. Bateria r28
- [x] Bug 15 — nomes no exportar: regra única em `src/main/nomeArquivo.ts`, usada pelo exportar e pelo "Salvar como…" dos anexos (`CON`, `NUL`, `COM1`, `LPT1`… com ou sem extensão ganham `_` na frente; ponto e espaço do fim saem; título vazio vira "Sem título"). Bateria r28 (janela de salvar falsa, nada gravado)
- [x] Bug 16 — README (app certificado pela Microsoft Store, em teste com um grupo fechado) e LOJA.md (ícone "MC ligado" feito, cor `#202020`, registro do 1º envio de 11/12/2026)
- [x] Bugs 21 e 22 — Assistente de IA com mensagens em português claro: sem internet, chave recusada (401/403/400), limite grátis (429), Gemini com problemas (5xx) e resposta inesperada (HTML, texto, JSON cortado), sem códigos técnicos e sem a chave. Sem internet, as Configurações trocam para o modo manual mantendo a chave. Variável só de teste `MEU_CADERNO_TESTE_GEMINI` (só sem empacotar, só 127.0.0.1/localhost). Bateria r29 (servidor falso local)
- [x] Caixa de confirmação do próprio app no lugar do `confirm()`/`alert()` do navegador (trocar cofre, restaurar backup, esvaziar a Lixeira, excluir de vez, tela de recuperação): visual do app nos temas claro e escuro, botão vermelho e foco no Cancelar nas ações perigosas, Tab preso, Esc/clique fora cancelam, Enter aciona o botão em foco, foco devolvido ao fechar, sem animação com prefers-reduced-motion. Baterias r30 e r31
- [x] **1.0.3 gerada, certificada pela Microsoft Store e publicada para o grupo privado de teste**

## 🧭 Versão 1.1 — antes de abrir ao público (ver [plano](docs/PLANO-PROXIMAS-VERSOES.md), seções 3 e 4)

Quatro rodadas, cada uma com as suas baterias no ambiente isolado (incluídas no todas.sh):

- [x] **Rodada 1 — menu do botão direito e Procurar na página (Ctrl+F)** (baterias r32 e r33)
  - [x] Menu do botão direito (`src/main/menuContexto.ts`): palavra sublinhada pelo corretor com até 5 sugestões (trocam a palavra e a página é gravada), "Nenhuma sugestão" desativado e "Adicionar ao dicionário"; texto editável com Desfazer, Refazer | Recortar, Copiar, Colar, Colar sem formatação | Selecionar tudo, ativos conforme a seleção (no editor, Desfazer/Refazer usam o mesmo histórico dos botões ↶ ↷ e do Ctrl+Z; no título e nos campos, o do próprio campo); texto não editável selecionado (ex.: tela de recuperação): Copiar e Selecionar tudo; link: "Abrir link" (só http, https e mailto, no navegador, pelo caminho seguro) e "Copiar endereço do link" (ou "de e-mail"); imagem do cofre: "Salvar imagem como…" (mesmo fluxo do botão ⬇) e "Copiar imagem". Sem "Inspecionar elemento". Bateria r32
  - [x] Corretor do Windows em português do Brasil (pt-BR); o endereço de download de dicionários aponta para um lugar que não existe (o app nunca baixa dicionários). Bateria r32
  - [x] Procurar na página (Ctrl+F): barra no topo da área do editor (campo, contador "3 de 12", ↑ ↓ e ✕) nos temas claro e escuro; procura no título e no conteúdo da página aberta, sem ligar para maiúsculas e acentos ("acao" acha "ação"); Enter/F3 = próximo, Shift+Enter/Shift+F3 = anterior; o atual tem destaque mais forte e a página rola até ele; Esc fecha e devolve o foco ao editor com o cursor no fim do resultado atual; texto selecionado já vai para o campo; editar com a barra aberta atualiza os resultados; trocar de página fecha a barra. Os destaques são decorações do ProseMirror: não vão para o arquivo, não entram no Ctrl+Z e não marcam a página como alterada. Bateria r33, capturas nos dois temas
  - [x] Ajuda: a página de boas-vindas dos cofres novos cita o Ctrl+K, o Ctrl+F e o botão direito (páginas já existentes não mudam)
  - [ ] Corretor: nos testes (janela fora da tela) só as palavras digitadas foram sublinhadas; o texto que já estava na página não foi conferido sozinho. Conferir à mão no app instalado
  - [ ] Menu do botão direito: Recortar, Copiar, Colar, Colar sem formatação, Copiar imagem e Copiar endereço do link são conferidos só pelo modelo do menu (a bateria não usa a área de transferência); conferir à mão
  - [ ] Ctrl+F: legendas de imagem e nomes de anexos não entram na busca (só o texto dos blocos e o título)
- [ ] **Rodada 2** — registro de erros local + "Copiar informações para suporte", ajuda com a lista de atalhos (F1) e a seção "Sobre"
- [ ] **Rodada 3** — teclado na barra lateral, contraste do tema claro (`--sutil`) e acessibilidade dos painéis
- [ ] **Rodada 4** — restaurar uma página de um backup

## ✨ Assistente de IA

- [x] Tempo de cada parte medido: na tela (Console: preparar, Gemini ida e volta, processar, aplicar) e no processo principal (terminal: preparar, chamada, processar a resposta, total; sem texto da página nem chave)
- [x] "Pensando… N s" enquanto espera e botão Cancelar que aborta a chamada de verdade (fechar o Assistente com ✕/Esc no meio também aborta); resposta que chegue depois do Cancelar é jogada fora
- [x] Pensamento reduzido nos pedidos do Assistente: Gemini 3 em diante (3.5 Flash, 3 Pro…) thinkingLevel "low"; Gemini 2.5 thinkingBudget 512; modelos mais antigos nada. Se o modelo recusar (400 falando de "thinking"), tenta de novo sem e lembra até fechar o app. Textos dos pedidos e formato das respostas iguais
- [ ] Pensamento reduzido: conferir com a chave real se o tempo caiu e se a qualidade do Organizar/Melhorar/Resumir continua boa (os testes usam respostas falsas); se piorar, subir para "medium" (o padrão do 3.5 Flash)
- [ ] Resposta em partes (streaming), para o texto ir aparecendo enquanto o Gemini escreve

## 📦 Distribuição

- [x] Gerar instalador e portátil pelo GitHub Actions (`.github/workflows/gerar-versao.yml`, passo a passo no README): tag `vX.Y.Z` enviada → runner Windows faz npm ci (com cache), typecheck, lint, confere se a tag bate com a versão do package.json (senão para com a mensagem do porquê), gera NSIS + portátil e cria a Release em RASCUNHO com instalador, portátil, `latest.yml` e `.blockmap` (rodar de novo só troca os arquivos, e só se ainda for rascunho; tag com "-", ex. v1.1.0-beta.1, vira pré-lançamento). Disparo à mão (Run workflow) só guarda os arquivos como artefatos por 30 dias. Só o GITHUB_TOKEN (leitura no job que gera; escrita só no job da Release), actions fixadas por SHA, sem gatilho de pull request e só no repositório original. No CI o Electron e as ferramentas do electron-builder vêm das fontes oficiais no GitHub (o espelho do .npmrc vale só no PC)
- [x] electron-builder.yml revisado: appId com.mateus.meucaderno (igual ao setAppUserModelId), ícone build/icon.ico, pacote só com out/, resources/ e package.json (src, .claude, .github, ROADMAP, README, configurações do projeto ficam de fora; conferido com `--dir`), seção publish para o GitHub (MateusCourel/meu-caderno) e assinatura desligada só por falta de certificado (o build avisa "no code signing certificate configured" e segue). Arquivos renomeados para `Meu-Caderno-X-Instalador.exe` / `Meu-Caderno-X-Portatil.exe`: com espaço, o GitHub troca por "." no nome do arquivo da Release e o latest.yml deixaria de achar o instalador. package.json com descrição, autor e homepage do projeto; dev-app-update.yml apontando para o GitHub
- [x] Microsoft Store (MSIX), parte 1 — código e configuração: alvo `appx` x64 no electron-builder.yml com a identidade reservada (MateusCourel.MeuCaderno / CN=22A17B94-393B-4E0F-9696-5603D9832072 / Mateus Courel), pt-BR, só `runFullTrust` + `internetClient`, sem assinatura (a Store assina), versão de 4 partes terminando em .0 (1.0.2 → 1.0.2.0; setBuildNumber desligado), Windows 10 1809+, arquivo `Meu-Caderno-X.Y.Z-Store.appx`. Imagens em build/appx (StoreLogo, Square44x44 com targetsize, Square150x150, Wide310x150; escalas 100–400) geradas por `scripts/gerar-imagens-store.ps1`. `src/main/loja.ts` (process.windowsStore): electron-updater totalmente desligado (nem carregado), Configurações com "Atualizações pela Microsoft Store", portátil ignorado, AUMID do pacote (sem setAppUserModelId). Variável de teste `MEU_CADERNO_TESTE_LOJA=1` (só sem empacotar). Workflow gera o .appx, confere identidade/versão/capacidades/imagens e guarda só como artefato `meu-caderno-store` (nunca na Release). Licenças levantadas (144 pacotes de produção: MIT/ISC/BSD/Apache/0BSD/BlueOak/Python-2.0/CC0 e BlockNote MPL-2.0 sem modificações; nenhum @blocknote/xl-*, GPL, AGPL ou comercial): LICENSE (MIT) e AVISOS-DE-TERCEIROS.md (vão no pacote, em resources). PRIVACIDADE.md com link nas Configurações (seção Privacidade). docs/loja/LOJA.md: textos da Store, questionários, dados no MSIX e passo a passo do Partner Center. 8 capturas 1920×1080 (claro/escuro) de um cofre de demonstração. Bateria nova da Store (2 cenários, 28 verificações) + 9 cenários da atualização + 21 baterias antigas sem falhas
- [x] Store, parte 4 — ícone (opções), descrição e r14: 3 conceitos ORIGINAIS de ícone em SVG em docs/icone/opcoes/ (1 "Blocos": azul #2383e2 com 3 blocos brancos; 2 "Caderno com fita": capa clara, lombada grafite #37352f e fita azul; 3 "C de blocos": a letra C com 7 blocos numa grade 3x3, o último azul, em fundo escuro #202020), prévias em 256/48/32/16 px e a folha docs/icone/comparar.png (temas claro e escuro, com o 16 px ampliado), todas desenhadas pelo Edge headless sem rede. `scripts/aplicar-icone.ps1 -Opcao N` (pronto, ainda não rodado): desenha o SVG em cada tamanho exato com o Edge headless (perfil temporário, rede bloqueada) e gera build/icon.png (1024), build/icon.ico (16/24/32/48/64/128/256; o 256 em PNG), build/icon.icns (ic07–ic10 com PNG dentro, sem baixar nada), resources/icon.png (512) e refaz build/appx (apaga as antigas e roda gerar-imagens-store.ps1); testado numa cópia do projeto (o .ico abre no Windows em todos os tamanhos e o .icns tem os 4 blocos). Descrição do package.json: "Caderno de anotações em blocos, 100% local" (conferida no manifesto). Configurações: o painel só aparece com o estado do assistente de IA já lido (antes a seção de IA surgia ~15 ms depois na 1ª abertura e empurrava "Importar do Notion" 153 px para baixo — um clique nesse instante caía na seção de IA; era a causa das falhas do r14) e a linha "Modelo:" mostra o modelo atual enquanto a lista do Gemini não chega (não pula). r14 com clique que espera a posição ficar igual em 2 leituras e confere o elemento sob o mouse (elementFromPoint) antes de apertar; r14 5× seguidas + 21 baterias + Store + 9 cenários da atualização sem falhas
- [x] Ícone, parte 2 — opção 4 "MC ligado": as iniciais M e C em blocos no estilo da opção 3 (blocos #f7f7f5 em fundo #202020, borda clara sutil, último bloco azul #529cca), numa grade 7x4 em que a perna direita do M é também a haste do C (docs/icone/opcoes/opcao-4.svg: blocos de 26 com espaço de 3, grade 200x113 centralizada, margem interna de 20). Prévias em 256/48/32/16 px e docs/icone/comparar.png refeita com as opções 3 e 4 lado a lado (temas claro e escuro, 16 px ampliado). `aplicar-icone.ps1` aceita -Opcao 4 (fundo da Store #202020); testado numa cópia no scratchpad (.ico com 7 tamanhos, .icns com 4 blocos, 30 imagens da Store), sem aplicar no projeto. Corrigido um caractere de controle no ROADMAP (a barra invertida + a do caminho do script virou o caractere BEL)
- [x] Store: ícone próprio aplicado (opção 4 "MC ligado", com scripts/aplicar-icone.ps1): build/icon.png, build/icon.ico, build/icon.icns, resources/icon.png, build/appx e appx.backgroundColor #202020
- [x] Store: versão 1.0.2 certificada no primeiro envio e publicada para o grupo privado de teste (Store ID 9P8KDDMJTQTD); instalada pela Store e testada com o Controle Inteligente de Aplicativos (Smart App Control) ligado
- [x] Store: versão 1.0.3 gerada, certificada e publicada para o grupo privado de teste
- [ ] Store: abrir ao público (visibilidade "Público em geral" em Preços e disponibilidade, num novo envio). Antes: correções da 1.0.3 e o essencial da 1.1 do [plano](docs/PLANO-PROXIMAS-VERSOES.md), e a lista de [testes manuais](docs/TESTES-MANUAIS.md) passada no app da Store
- [ ] scripts/aplicar-icone.ps1: no PowerShell 5.1 o padrão de -Projeto ($PSScriptRoot no param) fica vazio; hoje é preciso passar -Projeto . (corrigir)
- [ ] Store: primeiro envio no Partner Center com público privado; conferir numa instalação real o que a documentação não garante (caminho da pasta privada em %LOCALAPPDATA%\Packages, se o arquivo gravado com temporário + renomear vai para a pasta privada, se as chaves do GitHub abrem na Store, se o bloqueio de instância única vale entre as duas versões) e atualizar docs/loja/LOJA.md
- [ ] Store: conferir o AppxManifest.xml do primeiro .appx gerado pelo Actions (o PC não tem o Windows SDK nem as ferramentas de appx do electron-builder; localmente só foi validado o schema e o manifesto montado pelo próprio electron-builder)
- [ ] Aviso para quem instalar (enquanto não houver assinatura): o SmartScreen mostra "O Windows protegeu o computador" (Mais informações › Executar assim mesmo) e, com o Controle Inteligente de Aplicativos (Smart App Control) ligado, o instalador e o portátil são bloqueados sem opção de abrir (não recomendar desligar o Smart App Control; a saída é a assinatura). Colocar esse aviso nas notas de cada Release
- [ ] Pacote: ~60 dos 69 MB do app.asar são node_modules que o app não usa (o processo principal e a tela já saem com tudo embutido pelo electron-vite; out/main/index.js só pede módulos do Node e o electron). Avaliar excluir node_modules do pacote (ou passar as dependências da tela para devDependencies) e testar o app empacotado, principalmente a atualização automática (o electron-updater é carregado do node_modules do pacote, sob demanda)
- [ ] Testar a primeira execução real do workflow no GitHub (tag de teste) e baixar/instalar o rascunho
- [ ] Avaliar assinatura digital do .exe (passa a ser importante se o app for distribuído para outras pessoas: sem ela, o Windows SmartScreen e o Smart App Control avisam ou bloqueiam)
- [x] Atualização automática (electron-updater 6.8, `src/main/atualizacao.ts`) pelas Releases PUBLICADAS do GitHub (rascunhos e pré-lançamentos não contam). Instalador: verifica ~10 s depois de abrir e a cada ~4 h, baixa em segundo plano e mostra o aviso "Versão X.Y.Z pronta para instalar" (Reiniciar e atualizar | Depois); "Depois" instala sozinho quando o app fecha. "Reiniciar e atualizar" usa o mesmo caminho do X: salva tudo (se falhar, pergunta "Tentar de novo / Cancelar" e não instala), fecha a janela e só então faz o backup de saída e roda o instalador (silencioso, reabre o app). Portátil: só verifica e mostra "Versão X.Y.Z disponível" com "Abrir página de download" (URL fixa no main). Configurações › Atualizações: versão atual, "Verificar atualizações automaticamente" (ligada por padrão, gravada como `atualizacaoAutomatica` na configuração), "Verificar agora" com o resultado e a frase de que só consulta o GitHub do projeto. Segurança: allowPrerelease e allowDowngrade desligados, sha512 do latest.yml conferido (padrão), sem instalador web, 5 canais de IPC novos (estado, verificar, automática com valor validado, instalar, abrir página) e o evento de mudança; a tela não escolhe URL nem caminho; log discreto de uma linha, sem conteúdo de nota; CSP sem mudança (tudo roda no main). Erro em verificação automática: só log; pedida pelo botão: mensagem amigável. Fora do app empacotado não faz nada (nem carrega o electron-updater), exceto com a variável de teste MEU_CADERNO_TESTE_ATUALIZACAO (só sem empacotar): provedor "generic" em 127.0.0.1, modo instalador/portátil forçado, cache do download dentro do --user-data-dir, nada instalado ao sair e o "Reiniciar e atualizar" para antes do instalador. Bateria nova (9 cenários) + as 21 antigas sem falhas
- [ ] Atualização: testar de verdade pelo GitHub (publicar uma versão, instalar, publicar outra e ver o app se atualizar; conferir também o portátil e o download por partes com o .blockmap)
- [ ] Atualização + assinatura: quando houver certificado, o electron-builder põe o publisherName no app-update.yml e o electron-updater passa a recusar instalador de outro publicador (TODO em atualizacao.ts). Testar a recusa e conferir o aviso amigável
- [ ] Atualização: o instalador é assistido (oneClick: false) e a atualização roda em modo silencioso na mesma pasta; se o app estiver instalado "para todos os usuários", o Windows pede permissão de administrador (UAC) na hora de atualizar

## 📥 Importação e anexos

- [x] Importação do Notion com segurança: limites do zip, botão Cancelar e resumo do que falhou ou foi ignorado
- [x] Imagens da internet do Notion baixadas para o cofre (funcionam sem internet)
- [x] Anexos do Notion (xlsx, txt, csv, pdf…) viram blocos de arquivo no cofre; .csv sem id não vira página; programas e scripts são ignorados
- [x] Clicar num anexo abre só tipos seguros (os outros só aparecem na pasta)
- [x] Botão ⬇ da imagem e do anexo: "Salvar como…"
- [x] Exportar HTML/PDF: um anexo por linha
- [x] Busca: o trecho mostra o termo inteiro (ex.: base_vendas)
- [x] Bloco de arquivo: só o ícone e o nome abrem o arquivo; clicar ao lado só seleciona o bloco (para usar a barra)
- [x] Salvar imagem escolhendo o formato: PNG (padrão), JPEG (fundo branco onde era transparente) ou WebP; GIF e SVG só no formato original; o arquivo do cofre não muda
- [x] Menu de formato no botão ⬇ da imagem (PNG em destaque, JPEG, WebP): a janela do Windows abre já com o nome na extensão escolhida e só o filtro dela; Esc, clicar fora ou trocar de bloco fecham; funciona com setas + Enter
- [x] Salvar GIF/SVG: outra extensão digitada no nome é trocada pela do formato original (o arquivo nunca sai com extensão errada)
- [ ] Imagem BMP/AVIF no cofre: o menu do ⬇ só oferece PNG, JPEG e WebP (falta a opção "formato original")
- [ ] Botão "Importar" na página: trazer imagens, arquivos e textos (.txt, .md, .docx) para dentro da página
- [x] Botão ⬇ de imagem que ainda está na internet (endereço http): guarda no cofre (download seguro), troca o endereço do bloco e segue o fluxo normal (menu PNG/JPEG/WebP; GIF/SVG direto); nunca abre o navegador; se falhar, aviso com o motivo
- [x] Imagem da internet colada é guardada no cofre: colar, arrastar ou inserir por URL baixa com o download seguro e troca o link por cofre://anexo (GIF continua animado); a troca não vira um passo do Ctrl+Z; se falhar, o link fica e aparece o aviso com o motivo
- [ ] Imagem da internet colada: se a página for fechada antes de o download terminar, o bloco fica com o link (o ⬇ guarda depois); páginas antigas não são convertidas sozinhas
- [ ] Bloco de arquivo, vídeo ou áudio com endereço http: o ⬇ ainda abre no navegador (o download seguro só aceita imagens)
- [ ] Imagem colada como data: (base64 dentro do HTML) não vai para o cofre
- [x] Imagem que não carrega (link sem internet, download que falhou, arquivo que sumiu do cofre) vira o cartão "🖼 Imagem indisponível" com o motivo, "Tentar de novo" (só links) e "Remover" (Ctrl+Z traz de volta); endereço só na dica do mouse; exportar HTML/PDF sai "🖼 Imagem indisponível" no lugar
- [ ] Cartão "Imagem indisponível": no Word (.docx) a imagem que não carrega some sem aviso (só a legenda fica)
- [ ] Importar do Notion arquivo que aparece sem link (só o nome numa linha)
- [ ] Exportar HTML/PDF: anexos saem só com o nome ("📎 nome"); avaliar copiar os arquivos para uma pasta ao lado, como no Markdown

## ✏️ Editor estilo Notion

- [x] Menu dos 6 pontinhos: Transformar em, Duplicar, Mover para, Copiar, Recortar, Copiar texto, Cores, Excluir
- [x] Seleção de bloco: Ctrl+C, Ctrl+X (recortar estilo Windows: marca e move ao colar), Ctrl+D, Del, Esc
- [x] Seleção múltipla: Ctrl+clique nos ⠿ marca blocos espalhados (Shift+clique marca um intervalo, Esc limpa); barra de ações para todos: mover para outra página, duplicar, copiar, recortar, cor, transformar em, excluir
- [x] Títulos 1–4 e títulos expansíveis 1–4 (menu "/", Transformar em e barra)
- [x] Opção "Código" no menu de tipo de bloco, juntando várias linhas seguidas
- [x] Mover blocos para outra página (Mover para…, recortar/colar entre páginas, aviso com Desfazer que volta tudo — texto e blocos — ao lugar exato)
- [ ] Juntar blocos espalhados em um só (na posição do primeiro)
- [x] Divisor (linha horizontal) no menu "/"
- [x] Frase de destaque (callout) com ícone e cor
- [x] Página dentro da página (bloco "Página": menu "/", Transformar em, excluir manda para a Lixeira com Desfazer, Mover para… leva a subpágina)
- [x] Recortar subpágina (Ctrl+X): fica tracejada na barra lateral até colar; colar em outra página move a subpágina; Esc cancela e devolve tudo ao lugar
- [x] Botões ↶ ↷ (desfazer/refazer) e avisos com Desfazer na Lixeira, com animação suave de entrada e saída
- [x] Desfazer por palavra (Ctrl+Z e ↶ apagam uma palavra por vez, como no Word)
- [x] Menu "/" (e o de emoji ":") volta ao trocar de janela e voltar, já filtrado pelo que estava digitado
- [x] Esc no menu "/" e ":" fecha de vez naquele gatilho (é o Esc normal do BlockNote): continuar digitando só escreve o texto ("/imag" + Esc + "em" = "/imagem", sem menu; Enter depois cria linha nova); para o menu de novo, digita-se outro "/". Trocar de janela SEM Esc continua reabrindo o menu filtrado a cada letra (fechado, sem piscar, se não houver itens)
- [x] Imagem no Transformar em (menu dos ⠿; na barra de seleção aparece desativada, "Só para um bloco"): texto que é só um endereço http/https vira imagem com esse endereço (guardada no cofre); outro texto vira imagem vazia com o painel Upload/Incorporar aberto e o texto na legenda; bloco vazio vira imagem vazia; filhos continuam filhos; um Ctrl+Z devolve o texto. Desativada (com o motivo) para vários blocos e para bloco de código
- [x] Botão "Upload de imagem" do painel abre a janela de escolher arquivo de primeira (depois do Transformar em → Imagem o bloco fica selecionado, e clicar no painel tirava a seleção, o que fechava o painel antes do clique chegar ao botão); digitar no campo do link (Incorporar) continua sendo só do campo
- [x] A legenda fica ao enviar a imagem, em qualquer formato (PNG, JPEG, WebP, GIF, SVG, BMP), pelo Upload, pelo Incorporar, e também arrastando o arquivo do Explorer ou colando (Ctrl+V) numa imagem vazia: o arquivo preenche ESSA imagem em vez de criar outra ao lado sem legenda
- [x] Colar o "Copiar imagem" de um site na imagem vazia (com o bloco selecionado ou o cursor nele) preenche ESSA imagem e a legenda fica (antes o HTML do colar ganhava do arquivo e virava uma imagem nova)
- [x] Imagem colada com o link E o arquivo (o "Copiar imagem" do navegador): guarda pelo link (o original; GIF continua animado) e, se o download falhar (403 de site que bloqueia, sem internet...), guarda o arquivo que veio no colar, sem aviso; o aviso só aparece quando não há o arquivo. Os bytes do colar ficam só na memória até o resultado do download
- [ ] Colar HTML com VÁRIAS imagens e um arquivo só: não dá para saber de qual imagem é o arquivo; cada imagem tenta o próprio link (e avisa se falhar)
- [ ] Quando o link falha e vale o arquivo do colar, a imagem guardada é a cópia que o navegador pôs na área de transferência (PNG estático, às vezes menor), não o original (ex.: GIF perde a animação)
- [ ] Arrastar VÁRIOS arquivos de uma vez para uma imagem vazia ainda segue o padrão do BlockNote (cria blocos novos ao lado; a imagem vazia com a legenda fica para trás)
- [ ] Imagem vazia não mostra a legenda até receber o arquivo (o texto que virou legenda no Transformar em fica "escondido" até o upload)
- [ ] Transformar em → Imagem: a legenda guarda só o texto puro (negrito, cor e links do texto se perdem; o Ctrl+Z devolve tudo)
- [ ] Transformar em → Imagem: endereço que não é imagem (uma página da web) vira o cartão "Imagem indisponível" com o aviso; avaliar checar o tipo antes de transformar
- [ ] "Imagem" também no seletor "Parágrafo ▾" da barra de formatação (hoje só no ⠿)
- [x] Nenhum "OBJ" (U+FFFC) nos arquivos exportados: linha vazia sai como linha vazia no HTML/PDF, e o que é colado (texto do Chrome com imagens) entra sem esse caractere
- [x] A linha azul do arrastar some ao soltar um arquivo do Explorer em todos os casos (imagem vazia, imagem já inserida, parágrafo, fora do editor, Esc ou saindo da janela); o lugar onde o arquivo vai parar não mudou
- [x] "✓ Exportado!" virou o aviso do canto (com o caminho, "Abrir" e "Mostrar na pasta"): some sozinho em 10 s e não prende mais o menu Exportar; erro do exportar vai para o mesmo lugar
- [x] Todos os avisos do app com o × "Fechar aviso" (um componente só): aviso do canto, Exportar, faixa vermelha de salvamento, Configurações (backup, Notion, Assistente de IA), Assistente, Capa e tela de recuperação. Tab chega ao ×; Esc com o foco no aviso fecha só o aviso e o foco volta para onde estava; avisos de sucesso somem sozinhos no tempo fixo (canto e "✓ Exportado!" 10 s, painéis 8 s), mesmo com o mouse em cima; só o foco do TECLADO dentro do aviso (Tab) segura o tempo, para dar para chegar ao × e aos botões; erros que pedem ação ficam até fechar. A faixa de salvamento fechada só volta se o motivo da falha mudar
- [x] Mensagem das Configurações sempre visível: fica presa no topo da área visível do painel (com a lista de detalhes da importação do Notion, que rola sozinha se for grande), mesmo com o painel rolado até "Backup" ou "Importar do Notion"; a da seção Assistente de IA fica junto dos botões dela e nunca abaixo da área visível. O × dos avisos ficou um pouco mais escuro (o cinza puro dava 2,7:1 sobre a mensagem no tema claro; agora passa de 3:1 nos dois temas)
- [x] Título da página que não cabe quebra em quantas linhas precisar e aparece inteiro (como no Notion): continua sendo uma linha lógica (Enter vai para o editor; colar ou soltar texto com quebras vira espaços; o índice grava o mesmo texto); ↓ anda entre as linhas do título e só na última vai para o editor; Ctrl+Z/Ctrl+Y do campo continuam. Trilha do topo e barra lateral continuam cortando com "…", com o título inteiro na dica do mouse
- [ ] Título: ↑ no primeiro bloco do editor não volta para o título (nunca voltou); avaliar, como no Notion
- [ ] Equação (avaliar)
- [ ] Colunas (avaliar licença)

## 🗂️ Organização

- [ ] Links [[ ]] entre páginas e backlinks
- [ ] Templates e nota do dia
- [x] Favoritos na barra lateral
- [ ] Histórico de versões da página
- [ ] Captura rápida
- [ ] Páginas protegidas por senha
- [ ] Testes automatizados (Vitest)
