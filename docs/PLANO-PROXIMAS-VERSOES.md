# Plano das próximas versões — Meu Caderno

Levantamento feito em 11/12/2026 sobre a versão **1.0.2** (commit `edf5ba7`), só por leitura do
código e da documentação, mais as baterias automáticas do ambiente isolado. Nada do código do app
foi alterado neste levantamento.

Lista de verificação para testar a versão da Store à mão: [TESTES-MANUAIS.md](TESTES-MANUAIS.md).

## 1. Estado atual da 1.0.2

**Distribuição**

- Microsoft Store: certificada no primeiro envio e publicada **só para um grupo privado** de teste
  (Store ID `9P8KDDMJTQTD`). Testada no PC com o Controle Inteligente de Aplicativos (Smart App
  Control) ligado. Falta abrir ao público (visibilidade **Público em geral**).
- GitHub: o workflow `Gerar versao` gera instalador, portátil e o `.appx` (artefato
  `meu-caderno-store`). A atualização automática do instalador/portátil pelo GitHub ainda não foi
  testada de ponta a ponta (ROADMAP, Distribuição).
- O `.exe` do GitHub não tem assinatura: o SmartScreen avisa e o Smart App Control bloqueia. A
  versão da Store não tem esse problema.

**O que o app já faz bem**

- Editor de blocos completo (BlockNote) com menu `/`, seleção múltipla de blocos, mover entre
  páginas, subpáginas como blocos, destaque (callout), código com destaque de sintaxe, desfazer por
  palavra.
- Cofre local com gravação atômica (temporário + fsync + renomear, com novas tentativas), fila por
  arquivo, faixa vermelha quando a gravação falha, rascunhos na memória até gravar, pedido de
  salvar antes de fechar (com "Tentar de novo / Fechar mesmo assim / Cancelar").
- Índice corrompido não trava: tela de recuperação, reconstrução do índice e restauração do
  último backup válido.
- Backup automático compactado com rotação (10 últimos + 1/dia por 30 dias + 1/mês por 12 meses),
  restauração validada antes de tocar no cofre e com backup de segurança.
- Importação do Notion com limites contra zip malicioso, cancelamento e resumo do que falhou.
- Exportação para PDF, Word, Markdown, HTML e TXT.
- Segurança: janela em sandbox, CSP restrita, IPC só da própria interface, permissões do navegador
  negadas, chaves de API cifradas com o safeStorage, download de imagens com limites e checagem de
  endereço interno.
- Lixeira com restauração, favoritos, busca Ctrl+K, temas claro/escuro/sistema.

**Saúde do projeto (11/12/2026)**

- `npm run typecheck`: sem erros. `npm run lint`: 0 problemas.
- Baterias do ambiente isolado (`todas.sh`, r1 a r21): ver o resultado na seção 6.
- Não há testes automatizados no repositório (só as baterias do ambiente isolado, fora do Git).

### Pendências encontradas

**ROADMAP.md — itens `[ ]`** (resumo por área)

| Área                | Pendências                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auditoria           | vídeo/áudio por link http não tocam (CSP); avisos do ProseMirror ao soltar com bloco selecionado; tela cheia do vídeo sem teste; regras do React silenciadas (`set-state-in-effect` em Capa, Configurações, Paleta, SeletorCapa; `refs` no Editor); chaves dependem do "Local State"; chave só na sessão se a proteção do Windows falhar; chave antiga em texto puro pode estar em versões antigas do OneDrive; Shiki trava ~250–300 ms na 1ª linguagem; Shiki no JS inicial; cache de código do V8; Console sem mapa de fontes                        |
| Assistente de IA    | conferir com a chave real o tempo e a qualidade do pensamento reduzido; resposta em partes (streaming)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Distribuição        | `aplicar-icone.ps1` com `-Projeto` vazio no PowerShell 5.1; conferências da instalação real da Store (pasta `LocalCache`, renomear no AppData virtualizado, chaves do GitHub na Store, instância única entre as versões); conferir o AppxManifest gerado pelo Actions; aviso do SmartScreen nas notas da Release; ~60 MB de `node_modules` sem uso no `app.asar`; testar o workflow com tag real; assinatura digital do `.exe`; testar a atualização pelo GitHub; publisherName quando houver certificado; UAC na atualização "para todos os usuários" |
| Importação e anexos | BMP/AVIF sem "formato original" no ⬇; botão "Importar" na página (.txt, .md, .docx); imagem colada que fica como link se a página fechar antes do download; arquivo/vídeo/áudio http no ⬇ abre o navegador; imagem `data:` não vai para o cofre; Word perde a imagem indisponível sem aviso; anexo do Notion sem link; HTML/PDF com anexos só pelo nome                                                                                                                                                                                                |
| Editor              | juntar blocos espalhados; várias imagens + um arquivo no colar; arquivo do colar perde animação; arrastar vários arquivos para imagem vazia; legenda escondida na imagem vazia; legenda só com texto puro; endereço que não é imagem; "Imagem" no seletor da barra; ↑ no 1º bloco não volta ao título; equação; colunas                                                                                                                                                                                                                                |
| Organização         | links `[[ ]]` e backlinks; templates e nota do dia; histórico de versões; captura rápida; páginas com senha; testes automatizados (Vitest)                                                                                                                                                                                                                                                                                                                                                                                                             |

**README.md** — "Links entre páginas e backlinks" e "Templates e nota do dia" em aberto. A frase
"Disponível após a aprovação da Microsoft (o envio ainda está em análise)" está desatualizada: o
app já foi certificado (trocar quando abrir ao público).

**TODO / FIXME no código**

- `src/main/atualizacao.ts:194` — `TODO(assinatura)`: conferir o `publisherName` do
  `app-update.yml` quando houver certificado.
- Não há `FIXME`. As regras do React silenciadas linha a linha (ROADMAP, item 12) estão em
  `Capa.tsx:29`, `Configuracoes.tsx:62`, `Paleta.tsx:57` e `:60`, `SeletorCapa.tsx:72` e `:78`,
  `Editor.tsx:139`.

**docs/loja/LOJA.md — `[CONFERIR]` e caixas abertas**

- Ícone: **desatualizado**, o ícone próprio (opção 4, "MC ligado") já foi aplicado; a caixa pode ser
  marcada e o texto do logotipo do Electron, apagado.
- Cor de fundo `#2B2E3A` na seção "Imagens do pacote": **desatualizada** (hoje é `#202020`).
- Versão maior a cada envio e política de privacidade publicada antes do envio: regras
  permanentes, valem para todo envio.
- Limites dos campos (descrição curta, recursos, palavras-chave), questionário IARC (internet
  irrestrita, conteúdo de IA), declarações de privacidade, mercados e contato de suporte: já
  respondidos no 1º envio; anotar no LOJA.md o que foi escolhido.
- Caminho exato da pasta privada (`%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_*\LocalCache`)
  e convivência com a versão do GitHub: ainda **por conferir** na instalação real
  (TESTES-MANUAIS.md, "Privacidade e dados da Store").

**Funções pela metade** (já anotadas no ROADMAP, confirmadas na leitura): vídeo/áudio por link
http; ⬇ de arquivo/vídeo/áudio http abre o navegador; imagem `data:` colada; anexos no HTML/PDF só
com o nome; Assistente sem streaming; galeria Picsum só quando não há termo de busca.

## 2. Bugs e riscos encontrados

Achados por leitura do código; "provável" = não reproduzido nesta tarefa. Os passos de reprodução
devem ser feitos só no ambiente isolado (ou com um cofre de teste).

**Situação (1.0.3):** na parte A, os bugs **1, 2, 3, 4, 5 e 8** foram corrigidos (baterias r22 a
r27); na parte B, os bugs **14, 15, 16, 21 e 22** (baterias r28 e r29; o 16 é só documentação).
Cada bateria está indicada na coluna Gravidade. As linhas e os passos de reprodução abaixo
descrevem o código da 1.0.2.

### Perda de dados, salvar e fechar

| #   | Gravidade                                            | Onde                                                                             | Problema                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Como reproduzir                                                                                                                          |
| --- | ---------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Alta** · ✅ corrigido na 1.0.3 (bateria r22, r22b) | `src/main/index.ts:72-79`, `:83-90`, `:97-100`                                   | **Cofre indisponível trava a abertura sem janela.** Se a pasta do cofre estiver num pen drive, unidade de rede ou letra que não existe mais, o `mkdirSync` de `prepararCofre()` lança erro dentro do `whenReady`. Nenhuma janela abre, o processo fica vivo e o bloqueio de instância única impede abrir de novo até matar o processo no Gerenciador de Tarefas.                                                                                                                | Na config isolada, pôr `"cofre": "Z:\\Cofre"` (letra inexistente) e abrir: nenhuma janela; segunda abertura também não mostra nada.      |
| 2   | **Alta** · ✅ corrigido na 1.0.3 (bateria r23, r23b) | `src/main/index.ts:72-79`, `:83-90`                                              | **`config.json` gravado sem atomicidade e com volta silenciosa ao padrão.** `salvarConfig()` usa `writeFileSync` direto (e roda a cada backup, ~30 min). Se o arquivo ficar truncado (queda de energia no meio), a próxima abertura cai no `catch`, usa o padrão (`Documentos\Meu Caderno`) e regrava a config. Quem usa outra pasta de cofre abre um caderno vazio, com a página de boas-vindas, e acha que perdeu tudo; a pasta e o estado do backup também voltam ao padrão. | Truncar o `meu-caderno-config.json` isolado para `{` e abrir: o app abre com o cofre padrão (no portátil, `port2\Cofre`).                |
| 3   | Média · ✅ corrigido na 1.0.3 (bateria r24)          | `src/main/index.ts:844-850`; `src/renderer/src/Editor.tsx:263-273`; `App.tsx:86` | **Desligar/reiniciar o Windows com o app aberto.** Não há tratamento de `session-end`/`query-session-end`. O `close` é cancelado para pedir o salvamento e o Windows pode encerrar o processo à força: o que foi digitado nos últimos ~0,6 s (página) e ~0,4 s (índice) pode se perder, e o backup de saída não roda.                                                                                                                                                           | Digitar e, logo em seguida, mandar reiniciar o Windows (testar numa VM ou com cofre de teste).                                           |
| 4   | Média · ✅ corrigido na 1.0.3 (bateria r25)          | `src/main/index.ts:818-861`                                                      | **Travamento da tela (render-process-gone / unresponsive) sem tratamento.** A janela fica branca; ao clicar no X, o pedido de salvar vai para uma tela morta, espera 10 s e só então pergunta. O que estava só na memória (rascunhos não gravados) se perde sem aviso claro.                                                                                                                                                                                                    | Matar o processo "renderer" do app de teste pelo Gerenciador de Tarefas e clicar no X.                                                   |
| 5   | Média · ✅ corrigido na 1.0.3 (bateria r26)          | `src/main/anexos.ts:62`; `src/main/index.ts:181-187`                             | **Anexos gravados sem atomicidade e nunca refeitos.** O anexo vai direto para `<hash>.<ext>` com `writeFile`; o backup copia com `copyFile` direto. Um arquivo pela metade (queda de energia, disco cheio) fica para sempre: o `existsSync` impede regravar o mesmo conteúdo no cofre e recopiar no backup. A imagem aparece quebrada e o backup guarda a cópia quebrada.                                                                                                       | Difícil de reproduzir à mão; simular deixando um arquivo truncado com o nome de um anexo e colar a mesma imagem de novo.                 |
| 6   | Média                                                | `src/main/index.ts:618-629`, `:664-680`                                          | **Trocar de cofre mistura backups.** A pasta do backup não muda junto com o cofre: os dois cofres gravam em `versoes\`, a rotação apaga backups de um por causa do outro e "Restaurar o último backup" (tela de recuperação) pode trazer as páginas do **outro** cofre. Há backup de segurança antes, então é recuperável, mas confunde.                                                                                                                                        | Isolado: cofre A com páginas, backup; trocar para cofre B, editar, backup; apagar o `indice.json` de B e usar "Restaurar último backup". |
| 7   | Baixa                                                | `src/main/index.ts:167-174`                                                      | Backup ignora em silêncio as páginas com JSON ilegível: o backup "dá certo" sem essa página e ninguém é avisado.                                                                                                                                                                                                                                                                                                                                                                | Corromper um `paginas/<id>.json` isolado e fazer backup: sem aviso.                                                                      |
| 8   | Baixa · ✅ corrigido na 1.0.3 (bateria r27)          | `src/main/index.ts:596-600`                                                      | `pagina:apagar` não espera a fila de gravação: excluir de vez logo depois de editar pode deixar um `paginas/<id>.json` órfão (a gravação em andamento recria o arquivo). Só aparece se o índice for reconstruído.                                                                                                                                                                                                                                                               | Editar uma página da Lixeira e esvaziar a Lixeira em menos de 1 s.                                                                       |
| 9   | Baixa                                                | `src/renderer/src/App.tsx:91-96`; `Editor.tsx:228`                               | No fechar, `salvarPendentes` e `salvarIndiceAgora` rodam juntos; o `tocar()` de cada página gravada agenda outra gravação do índice que não chega a rodar. Perde-se só a data "atualizado" da última edição.                                                                                                                                                                                                                                                                    | Editar e fechar logo em seguida; ver a data no índice.                                                                                   |
| 10  | Baixa                                                | `src/renderer/src/Editor.tsx:228`; `App.tsx:308-311`                             | O índice inteiro é regravado (com fsync) a cada gravação de página, ~1 vez por segundo enquanto se digita. Com o cofre no OneDrive isso gera muito tráfego e aumenta o risco de cópias de conflito (`indice-NOME-PC.json`).                                                                                                                                                                                                                                                     | Cofre numa pasta do OneDrive, digitar por 1 min e olhar a atividade do OneDrive.                                                         |

### Microsoft Store (MSIX) e Windows

| #   | Gravidade                                       | Onde                                                 | Problema                                                                                                                                                                                                                                                                                                                                                 | Como reproduzir                                                                          |
| --- | ----------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 11  | Média                                           | `src/main/index.ts:874-876`; LOJA.md                 | Versão do GitHub e da Store abertas ao mesmo tempo: o `requestSingleInstanceLock` pode não valer entre o pacote e o app comum (não documentado pela Microsoft). Duas instâncias no mesmo cofre desfazem a edição uma da outra.                                                                                                                           | Na instalação real: abrir a da Store e depois o portátil/instalador (TESTES-MANUAIS.md). |
| 12  | Baixa                                           | `src/main/index.ts:59-80`; LOJA.md                   | Na Store, a configuração (pasta do cofre, backup) e as chaves podem ficar só na pasta privada virtualizada. Desinstalar a Store apaga essa pasta: reinstalar volta ao cofre padrão e pede as chaves de novo (o cofre em si continua intacto). Também falta conferir na prática se o "temporário + renomear" das chaves funciona no AppData virtualizado. | Instalação real: trocar a pasta do cofre na Store, desinstalar, reinstalar.              |
| 13  | Baixa                                           | `src/main/index.ts:63-68`                            | Padrão de backup em `OneDrive\Backup Meu Caderno` e, com "Backup de pastas" do OneDrive ligado, o cofre também fica no OneDrive: um problema de sincronização (ou arquivo "só online") atinge os dois de uma vez.                                                                                                                                        | PC com Documentos movido para o OneDrive.                                                |
| 14  | Baixa · ✅ corrigido na 1.0.3 (bateria r28)     | `src/main/index.ts:893`                              | `decodeURIComponent` do protocolo `cofre://` lança erro com `%` mal formado (a imagem só não carrega; sem risco de segurança, o `basename` segura o caminho).                                                                                                                                                                                            | Bloco de imagem com `cofre://anexo/%E0`.                                                 |
| 15  | Baixa · ✅ corrigido na 1.0.3 (bateria r28)     | `src/main/exportar.ts:45-50`                         | `nomeSeguro` do exportar não trata nomes reservados do Windows (`CON`, `NUL`, `COM1`) nem ponto/espaço no fim: página com título "CON" sugere um nome que o Windows recusa.                                                                                                                                                                              | Página com título `CON` → Exportar → PDF.                                                |
| 16  | Baixa · ✅ corrigido na 1.0.3 (só documentação) | `README.md:159`; `docs/loja/LOJA.md:267-272`, `:539` | Documentação desatualizada: README diz que o envio "ainda está em análise"; LOJA.md ainda fala do logotipo do Electron e da cor `#2B2E3A`.                                                                                                                                                                                                               | —                                                                                        |

### Backup e importação do Notion

| #   | Gravidade        | Onde                                         | Problema                                                                                                                                                                                                                                         | Como reproduzir                                                                                                         |
| --- | ---------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 17  | Baixa            | `src/main/zipSeguro.ts:105-112`              | Nomes no zip sem a marca UTF-8 caem em latin1 (não CP437/CP850, que é o que o Windows usa). Um zip refeito por outro programa fica com acentos trocados; os links do Markdown deixam de bater e imagens/subpáginas com acento no nome se perdem. | Extrair uma exportação do Notion e compactar de novo com "Enviar para › Pasta compactada" num Windows antigo; importar. |
| 18  | Baixa (provável) | `src/main/notion.ts:161-162`, `:174-175`     | Não há normalização Unicode (NFC/NFD) entre o link do Markdown e o nome no zip. Exportações feitas no Mac podem trazer nomes em NFD; "Página" com acento não bateria com o link.                                                                 | Exportação do Notion feita num Mac, com páginas e imagens com acento.                                                   |
| 19  | Baixa            | `src/renderer/src/importarNotion.ts:160-176` | Páginas importadas entram soltas no nível principal, sem uma página "Importado do Notion" que as agrupe; uma exportação grande enche a barra lateral. (Melhoria de uso, não perda de dados.)                                                     | Importar um zip com várias páginas de 1º nível.                                                                         |

### Assistente de IA

| #   | Gravidade                                   | Onde                                                                        | Problema                                                                                                                                                                                                                                                                                                                                                             | Como reproduzir                                                                                                             |
| --- | ------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 20  | Média (provável)                            | `src/renderer/src/Assistente.tsx:244-262`, `:338`; `acoesPagina.ts` (vigia) | **"Melhorar" troca a página inteira pelo Markdown da resposta.** O que o Markdown não representa (Destaque/callout, cores, bloco de arquivo, títulos expansíveis e o bloco "Página") some; a prévia só protege as imagens do cofre. Os blocos "Página" que saem mandam as subpáginas para a Lixeira (com aviso e Desfazer). O Ctrl+Z desfaz, mas a prévia não avisa. | Modo manual (sem chave): página com Destaque, anexo e subpágina → Melhorar → colar de volta o Markdown do pedido → Aplicar. |
| 21  | Média · ✅ corrigido na 1.0.3 (bateria r29) | `src/main/ia.ts:105-109`, `:158-164`, `:251`                                | **Sem internet, a mensagem é técnica.** O `net.fetch` rejeita com textos como `net::ERR_INTERNET_DISCONNECTED` ou `net::ERR_NAME_NOT_RESOLVED`, que aparecem crus no Assistente e nas Configurações. Sem internet também não dá para salvar nada da seção de IA (a lista de modelos é o teste da chave), nem para voltar ao modo manual mantendo a chave.            | Desligar a rede, abrir o Assistente com o Gemini configurado (chave falsa) e pedir Resumir.                                 |
| 22  | Baixa · ✅ corrigido na 1.0.3 (bateria r29) | `src/main/ia.ts:85-96`, `:202`; `Assistente.tsx:99-105`                     | Chave inválida: 400 com "API key" e 403 têm mensagem amigável, mas 401 e respostas que não são JSON caem em "Erro do Gemini (401)…" ou num `SyntaxError` em inglês ("Unexpected token…").                                                                                                                                                                            | Servidor falso devolvendo 401 ou HTML (como nas baterias de atualização).                                                   |

### Acessibilidade básica

| #   | Gravidade                                                  | Onde                                                                     | Problema                                                                                                                                                                                             | Como reproduzir                                                                 |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 23  | Média · ✅ corrigido na 1.1, rodada 3 (bateria r38)        | `src/renderer/src/BarraLateral.tsx:85-105`                               | Os itens da árvore de páginas são `<div onClick>` sem `tabIndex`/`role`: não dá para navegar nas páginas pelo teclado (só pela busca Ctrl+K).                                                        | Tab na barra lateral: o foco pula as páginas.                                   |
| 24  | Média · ✅ corrigido na 1.1, rodada 3 (bateria r38)        | `src/renderer/src/estilo.css:225`                                        | Favoritar, Nova subpágina e Lixeira (☆ ＋ 🗑) ficam com `display: none` até passar o mouse: ficam fora da ordem do Tab, inalcançáveis pelo teclado.                                                   | Tentar favoritar uma página só com o teclado.                                   |
| 25  | Média · ✅ corrigido na 1.1, rodada 3 (bateria r40)        | `src/renderer/src/estilo.css:6`                                          | Contraste do texto secundário (`--sutil` `#91918e`) no tema claro: 3,16:1 no fundo branco e 2,95:1 na barra lateral, abaixo do mínimo de 4,5:1 para texto normal. No escuro passa (5,08:1 e 4,71:1). | Medir com qualquer verificador de contraste.                                    |
| 26  | Baixa · ✅ corrigido na 1.1, rodada 3 (bateria r39)        | `Configuracoes.tsx` (`.fundo-modal`), `Assistente.tsx:354`, `Paleta.tsx` | Painéis sem `role="dialog"`/`aria-modal`; o foco não fica preso dentro e não volta para onde estava ao fechar.                                                                                       | Abrir Configurações e apertar Tab várias vezes: o foco vai para trás do painel. |
| 27  | Baixa · ✅ corrigido na 1.1, rodada 3 (baterias r38 e r39) | `estilo.css:148`, `:286` e outros                                        | `outline: none` em campos (busca, título) sem outro indicador de foco além do cursor.                                                                                                                | Navegar com Tab.                                                                |
| 28  | Baixa · ✅ corrigido na 1.1, rodada 3 (bateria r39)        | `BarraLateral.tsx:119-133` e botões ✕                                    | Botões só com emoji dependem do `title`; leitores de tela podem ler o nome do emoji ("estrela branca").                                                                                              | Narrador do Windows na barra lateral.                                           |

### Suporte e operação

| #   | Gravidade                                           | Onde                                     | Problema                                                                                                                                                                                       |
| --- | --------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 29  | Média · ✅ corrigido na 1.1, rodada 2 (bateria r35) | `src/main/*` (`console.error`)           | Não há registro de erros em arquivo: no app instalado, os erros só vão para um console que ninguém vê. Com o app público, fica difícil investigar relatos ("perdi uma página", "não importa"). |
| 30  | Baixa                                               | `src/main/anexos.ts`, `index.ts:181-187` | Anexos que não são mais usados por nenhuma página nunca são apagados (cofre e backup só crescem).                                                                                              |
| 31  | Baixa                                               | `scripts/aplicar-icone.ps1`              | `-Projeto` vazio no PowerShell 5.1 (já no ROADMAP).                                                                                                                                            |

## 3. Funcionalidades sugeridas

**Já existe** (não entra na tabela): exportar PDF/Word/Markdown/HTML/TXT, lixeira com restauração,
favoritos, busca Ctrl+K, backup com restauração, atalhos Ctrl+N, Ctrl+K/Ctrl+P, Ctrl+, , Ctrl+J,
Ctrl+D e Ctrl+Shift+P, temas, importação do Notion.

Esforço: **P** = pequeno (até 1 dia), **M** = médio (alguns dias), **G** = grande (1 semana ou
mais).

### Essencial antes de abrir ao público

| Funcionalidade                                                                                                                                                                           | Por quê                                                                                                                                                         | Esforço |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| ✅ **Feito na 1.1, rodada 1 (bateria r32):** menu do botão direito (Recortar, Copiar, Colar, Selecionar tudo e sugestões do corretor ortográfico)                                        | Hoje o clique direito não faz nada: o corretor sublinha palavras erradas, mas não há como escolher a correção. É a primeira coisa que um usuário comum estranha | P       |
| ✅ **Feito na 1.1, rodada 1 (bateria r33):** Procurar na página (Ctrl+F)                                                                                                                 | Básico em qualquer editor; hoje só existe a busca entre páginas                                                                                                 | P–M     |
| Corrigir os bugs 1 e 2 (cofre indisponível e config atômica) e salvar ao desligar o Windows (3)                                                                                          | Com o público, alguém vai usar pen drive/rede e alguém vai ter queda de energia; hoje isso parece "perdi tudo"                                                  | P       |
| ✅ **Feito na 1.1, rodada 2 (baterias r35 e r36):** registro de erros local + "Copiar informações para suporte" (versão, Store/GitHub, Windows, últimos erros, sem conteúdo das páginas) | Sem isso não há como investigar relatos de usuários da Store                                                                                                    | P–M     |
| ✅ **Feito na 1.1, rodada 2 (baterias r36 e r37):** ajuda: lista de atalhos (F1 ou Ctrl+/) e seção "Sobre" com versão, link de suporte e privacidade                                     | O app tem muitos atalhos e nenhum lugar que os mostre; a Store pede um canal de suporte                                                                         | P       |
| ✅ **Feito na 1.1, rodada 3 (baterias r38 a r40):** teclado na barra lateral (itens focáveis, setas, Enter, Del, ações visíveis com foco) e contraste do `--sutil` no tema claro         | Acessibilidade básica (bugs 23–25)                                                                                                                              | M       |
| ✅ **Feito na 1.1, rodada 4 (baterias r41a, r41 a r43):** restaurar só uma página de um backup (Configurações, Ctrl+K e Lixeira; sempre como cópia nova, com ou sem subpáginas)          | Hoje restaurar é tudo ou nada; recuperar uma página apagada da Lixeira ou estragada obriga a voltar o caderno inteiro                                           | M       |

### Bom ter na 1.1

| Funcionalidade                                                                                                                              | Esforço |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Histórico de versões da página (instantâneos locais automáticos, com "comparar" e "restaurar esta versão")                                  | M–G     |
| Templates e nota do dia (página modelo + "Hoje" com a data)                                                                                 | M       |
| Links `[[ ]]` entre páginas e backlinks                                                                                                     | G       |
| Tags/etiquetas nas páginas, com filtro na busca                                                                                             | M       |
| Modo foco (esconder barra lateral e topo; Ctrl+\\ ou F11) e recolher a barra lateral                                                        | P       |
| Exportar o caderno inteiro (zip com Markdown + anexos) e importar Markdown/TXT/DOCX avulsos (ROADMAP: botão "Importar")                     | M       |
| Página "Importado do Notion" agrupando a importação (bug 19)                                                                                | P       |
| "Melhorar" do Assistente preservando blocos especiais (ou avisando na prévia o que vai sumir) (bug 20) e mensagens claras sem internet (21) | M       |
| Ordenar páginas (A–Z, data) e "Duplicar página" na barra lateral                                                                            | P       |
| Contagem de palavras e caracteres da página                                                                                                 | P       |
| Limpar anexos sem uso (com prévia do espaço liberado)                                                                                       | P–M     |
| Imprimir direto (sem passar pelo PDF)                                                                                                       | P       |
| Testes automatizados no repositório (Vitest para gravação, índice, backup, zip)                                                             | M       |

### Futuro

| Funcionalidade                                                                                                                   | Esforço                  |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Sincronização opcional por pasta (OneDrive/Dropbox/pen drive) com detecção de conflito e aviso de outra instância usando o cofre | G                        |
| Páginas protegidas por senha / cofre criptografado                                                                               | G                        |
| Bancos de dados com propriedades (como as tabelas do Notion)                                                                     | G                        |
| Captura rápida (atalho global e ícone na bandeja)                                                                                | M                        |
| Equações e colunas                                                                                                               | M–G                      |
| Assistente com resposta em partes (streaming) e outros provedores                                                                | M                        |
| Interface em inglês (abre mercados na Store)                                                                                     | G                        |
| Assinatura digital do `.exe` do GitHub                                                                                           | M (custo do certificado) |

## 4. Proposta de versões

### 1.0.3 — correções (antes ou junto com a abertura ao público)

Só correções pequenas e seguras, sem funcionalidade nova.

**Parte A — segurança dos dados (feita):**

1. ✅ Cofre indisponível: a janela abre com a tela "A pasta do seu caderno não está acessível"
   (caminho, motivo, Tentar de novo / Escolher outra pasta / Usar a pasta padrão); nada é criado
   nem trocado sem a pessoa escolher; erro inesperado na abertura mostra uma mensagem e fecha o
   processo (nunca fica vivo sem janela) — bug 1, baterias r22 e r22b.
2. ✅ Config gravada com `gravarAtomico`; se ilegível, cópia `<nome>.corrompido-AAAA-MM-DD_hh-mm-ss.json`,
   nada regravado até a escolha, tela "As configurações não puderam ser lidas" com a pasta
   recuperada do texto; o mesmo para as configs da IA e das imagens (aviso, sem chave em log) —
   bug 2, baterias r23 e r23b.
3. ✅ Desligar o Windows: `query-session-end` grava na hora o pendente (sem cancelar nem perguntar);
   `session-end` grava de forma síncrona o que ainda estiver na fila; sem backup nesse momento
   (fica para a próxima abertura) — bug 3, bateria r24.
4. ✅ `render-process-gone` / `unresponsive`: diálogo nativo (Recarregar / Fechar, e Esperar quando
   travou); X com a tela morta pergunta na hora; motivo no log — bug 4, bateria r25.
5. ✅ Anexos e cópias do backup com temporário + renomear; anexo com tamanho ou hash errados é
   refeito; backup recopia cópia de tamanho diferente — bug 5, bateria r26.
6. ✅ Excluir de vez espera a fila e bloqueia o arquivo (gravação atrasada não o recria; restaurar
   backup libera) — bug 8, bateria r27.

**Parte B — correções pequenas (feita):**

7. ✅ Protocolo `cofre://` com `%` mal formado: o endereço inválido devolve 404 (a imagem mostra o
   cartão "Imagem indisponível"), sem erro no processo principal — bug 14, bateria r28.
8. ✅ Nomes no exportar: uma regra só (`src/main/nomeArquivo.ts`) para o exportar e para o "Salvar
   como…" dos anexos: `CON`, `NUL`, `COM1`, `LPT1`… (com ou sem extensão) ganham `_` na frente,
   ponto e espaço do fim saem, caracteres proibidos viram `_`, título vazio vira "Sem título" —
   bug 15, bateria r28 (janela de salvar trocada por uma falsa; nada gravado).
9. ✅ README (certificado pela Store, em teste com um grupo fechado) e LOJA.md (ícone "MC ligado",
   cor `#202020` e o registro do 1º envio) — bug 16.
10. ✅ Assistente de IA em português claro, sem códigos: sem internet (`net::ERR_…`), 401/403 e
    400 de chave, 429, 5xx e resposta que não é JSON (HTML, texto, JSON cortado); nunca com a
    chave. Sem internet, as Configurações trocam para o modo manual mantendo a chave; escolher o
    Gemini sem internet mostra a mensagem clara. Variável só de teste `MEU_CADERNO_TESTE_GEMINI`
    (só sem empacotar, só `127.0.0.1`/`localhost`) — bugs 21 e 22, bateria r29 (servidor falso
    local; nada vai à internet).
11. ✅ Melhoria: **caixa de confirmação do próprio app** (`Confirmar.tsx` / `CaixaConfirmar.tsx`)
    no lugar do `confirm()`/`alert()` do navegador (que aparecia com o título "meu-caderno",
    botões OK/Cancelar e o visual do Windows): trocar o cofre, restaurar backup, esvaziar a
    Lixeira, excluir de vez, e na tela de recuperação (restaurar o último backup, reconstruir o
    índice e o aviso "Backup restaurado"). Título, texto com lista, botões com nomes claros,
    vermelho e foco no Cancelar nas ações perigosas, Tab preso, Esc e clique fora cancelam, Enter
    aciona o botão em foco, o foco volta para onde estava, temas claro e escuro, sem animação com
    `prefers-reduced-motion`. Os diálogos nativos do processo principal (tela travada, salvar
    antes de fechar, erro ao abrir) continuam nativos — baterias r30 e r31.

A 1.0.3 foi gerada, certificada pela Microsoft Store e publicada para o grupo privado de teste.

### 1.1 — o que entra antes do público

Os itens "essencial" da seção 3: menu do botão direito com corretor, Ctrl+F, registro de erros e
"Copiar informações para suporte", ajuda com atalhos e "Sobre", teclado e contraste na barra
lateral, restaurar uma página do backup. Se der, também o modo foco e a página "Importado do
Notion" (pequenos). Dividida em 4 rodadas:

**Rodada 1 — menu do botão direito e Ctrl+F (feita):**

1. ✅ Menu do botão direito (`src/main/menuContexto.ts`, evento `context-menu` da janela, textos
   em português): palavra sublinhada pelo corretor com até 5 sugestões que trocam a palavra,
   "Nenhuma sugestão" desativado e "Adicionar ao dicionário"; em texto editável Desfazer, Refazer
   | Recortar, Copiar, Colar, Colar sem formatação | Selecionar tudo, ativos conforme o caso (no
   editor de blocos, Desfazer/Refazer usam o mesmo histórico dos botões ↶ ↷ e do Ctrl+Z, por
   IPC; nos outros campos são os do próprio campo); texto não editável selecionado: Copiar e
   Selecionar tudo; link: "Abrir link" (só http, https e mailto, pelo caminho seguro de
   `seguranca.ts`) e "Copiar endereço do link" (ou "de e-mail"); imagem do cofre: "Salvar imagem
   como…" (o mesmo fluxo do botão ⬇) e "Copiar imagem". Nunca "Inspecionar elemento". Corretor
   do Windows em pt-BR; o app nunca baixa dicionários — bateria r32 (menu não aparece na tela e
   nada vai para a área de transferência nem para o dicionário do Windows: o teste confere o
   modelo do menu guardado por uma variável só de teste).
2. ✅ Procurar na página (Ctrl+F): barra no topo da área do editor com campo, contador "3 de 12",
   ↑ ↓ e ✕, nos temas claro e escuro. Procura no título e no conteúdo da página aberta, sem ligar
   para maiúsculas e acentos; Enter/F3 e Shift+Enter/Shift+F3; Esc devolve o foco ao editor no
   resultado atual; o texto selecionado já vai para o campo. Destaques por decorações do
   ProseMirror (não vão para o arquivo, não entram no Ctrl+Z, não marcam a página como
   alterada); trocar de página fecha a barra — bateria r33, capturas nos dois temas.
3. ✅ Ajuda: a página de boas-vindas dos cofres novos cita o Ctrl+K, o Ctrl+F e o botão direito
   (páginas que já existem não mudam).

**Rodada 2 — registro de erros, suporte, atalhos e "Sobre" (feita):**

1. ✅ Registro de erros local (bug 29, `src/main/registro.ts`): `registros\meu-caderno.log` na
   pasta de dados do app (a mesma da configuração), até 1 MB por arquivo e 3 antigos. Entram os
   `console.error`/`console.warn` do processo principal, promessas rejeitadas sem tratamento,
   erros da interface (`error` e `unhandledrejection`, por IPC com a checagem de remetente), tela
   travada ou que parou, início (versão, origem, Windows, Electron, Chromium) e encerramento, cada
   linha com data e hora e no máximo 2000 caracteres. Cada linha é limpa: chaves carregadas viram
   `•••`, `C:\Users\<nome>` vira `%USERPROFILE%`, nomes de arquivo que podem ser títulos
   (exportar, importar, salvar imagem) viram `[arquivo].ext`; da interface, textos entre aspas
   viram `"[texto]"` e um `throw`/`reject` de texto só registra o tipo. Gravar nunca lança erro
   nem trava o app. Os erros do "Salvar imagem como" passaram a registrar só o código do erro (a
   mensagem trazia o caminho escolhido). Nada vai para a internet — bateria r35.
2. ✅ Configurações › **Sobre e suporte** (no fim do painel): ícone, versão e origem (Microsoft
   Store / instalador do GitHub / portátil), "Feito por Mateus Courel", links do site, da
   política de privacidade, do suporte (issues) e da licença MIT (pelo caminho seguro de links);
   **Copiar informações para suporte** (versão, origem, Windows, arquitetura, Electron, Chromium,
   idioma, número de páginas, backup, modo do Assistente e as últimas 50 linhas do registro),
   mostrado antes num painel só de leitura com "Copiar" e "Cancelar" — a área de transferência só
   é usada no "Copiar" e recebe exatamente o texto mostrado; **Abrir a pasta dos registros**;
   **Relatar um problema**; **Licenças de terceiros** (o `AVISOS-DE-TERCEIROS.md` num painel só de
   leitura) — bateria r36 (a cópia é conferida por uma variável só de teste, sem tocar na área de
   transferência).
3. ✅ **Atalhos do teclado** (F1, Ctrl+/, item da busca Ctrl+K e link nas Configurações): painel
   com os grupos Geral, Editor, Blocos e Botão direito, saído de uma lista só
   (`src/renderer/src/atalhos.ts`), conferida no código; Esc, ✕ e clique fora fecham, foco preso e
   devolvido. F1 e Ctrl+/ não agem com outro painel ou caixa de confirmação por cima — bateria r37
   (todas as teclas dos grupos Geral e Editor apertadas no app isolado).
4. ✅ Detalhes: F3/Shift+F3 (e o Enter/Esc do campo do Procurar) não agem com as Configurações, a
   busca Ctrl+K, o Assistente, uma caixa de confirmação ou o painel de atalhos por cima (antes, o
   Esc das Configurações também fechava a barra do Procurar) — bateria r37. As baterias passaram a
   marcar quando não chegam ao fim (linha `FIM` no fim de cada uma; sem ela, o resumo mostra
   **INCOMPLETA**).

**Rodada 3:** teclado na barra lateral, contraste do tema claro (`--sutil`) e acessibilidade dos
painéis.

**Rodada 4:** ✅ restaurar uma página de um backup, desfazer a criação de uma página ("Página
criada — Desfazer" e Ctrl+Z na árvore), Licenças de terceiros formatadas (e sem os pacotes que
não vão no app) e "Última linha"/"Últimas N linhas" no texto de suporte — baterias r41a, r41,
r42 e r43.

Sugestão: publicar a 1.0.3 para o grupo privado, depois a 1.1 ainda no grupo privado, passar a
lista de [TESTES-MANUAIS.md](TESTES-MANUAIS.md) e só então trocar a visibilidade para **Público em
geral** (pode ser no mesmo envio da 1.1).

### Depois (1.2 em diante)

- 1.2: histórico de versões da página, templates e nota do dia, tags, exportar o caderno inteiro.
- 1.3: links `[[ ]]` e backlinks, "Melhorar" preservando blocos, limpeza de anexos.
- Futuro: sincronização por pasta com conflitos, senha, bancos de dados, captura rápida, inglês.

## 5. Processo de atualização na Microsoft Store (passo a passo)

Cada envio precisa de uma versão **maior** que a anterior (`1.0.3` vira o pacote `1.0.3.0`).

1. **Conferir o código**: tudo commitado na `main`, `npm run typecheck` e `npm run lint` sem
   problemas, baterias do ambiente isolado sem falhas.
2. **Subir a versão** no `package.json` (e no `package-lock.json`) com o próprio npm, que também
   faz o commit e cria a tag:

   ```bash
   npm version 1.0.3 -m "build: versao %s"
   ```

3. **Enviar o commit e a tag** (a tag é o que dispara o workflow):

   ```bash
   git push origin main
   git push origin v1.0.3
   ```

4. **GitHub Actions**: acompanhar em **Actions › Gerar versao** (uns 10–15 min). Se a tag não bater
   com a versão do `package.json`, ele para no começo dizendo o porquê. O workflow confere a
   identidade, a versão e as capacidades do `.appx`.
5. **Baixar o artefato**: no fim da página da execução, em **Artifacts**, baixar
   **`meu-caderno-store`** (um .zip) e extrair `Meu-Caderno-1.0.3-Store.appx`. Não instalar o
   `.appx` (sem a assinatura da Store o Windows recusa; não criar certificado nem ligar o modo de
   desenvolvedor).
6. **Release do GitHub** (para quem usa instalador/portátil): conferir o rascunho
   "Meu Caderno 1.0.3", escrever as notas e clicar em **Publish release**. Pode ser feito depois
   da Store; são independentes.
7. **Novo envio no Partner Center**: <https://partner.microsoft.com/dashboard> → **Apps e jogos** →
   **Meu Caderno** → **Iniciar atualização** / **Atualizar** (cria um envio novo copiando o
   anterior).
8. **Pacotes**: remover o `.appx` antigo e arrastar o `Meu-Caderno-1.0.3-Store.appx`. Família de
   dispositivos: só **Desktop**. Esperar a validação do pacote (identidade
   `MateusCourel.MeuCaderno`, versão maior). **Não mexer** nas outras seções se nada mudou.
   - Para abrir ao público, este é o momento de ir em **Preços e disponibilidade** e trocar a
     visibilidade para **Público em geral**.
9. **Listagem da Store** → **Português (Brasil)** → **O que há de novo nesta versão**: escrever as
   novidades em poucas linhas (ex.: "Correções de estabilidade ao abrir com o cofre num pen drive;
   mensagens mais claras do Assistente sem internet."). Atualizar capturas só se a tela mudou.
10. **Opções de envio**: manter **publicar manualmente** (não publicar automaticamente depois da
    certificação), para escolher a hora.
11. **Enviar para a Store** e aguardar a **certificação** (de algumas horas a 3 dias úteis). Se for
    reprovada, o relatório diz o motivo; corrigir, gerar nova versão (nova tag) e reenviar.
12. **Publicar agora**: com o envio certificado, clicar em **Publicar agora**. A Store entrega a
    atualização sozinha a quem já tem o app (pode levar algumas horas); para testar na hora:
    Microsoft Store › **Biblioteca** › **Obter atualizações**.
13. **Depois de publicar**: instalar/atualizar pela Store no PC, passar as áreas principais de
    [TESTES-MANUAIS.md](TESTES-MANUAIS.md) e registrar a versão como feita no ROADMAP.

## 6. Resultado das baterias nesta análise

`todas.sh` (r1 a r21) rodou em 11/12/2026 no ambiente isolado (modo portátil, cofre e backup no
scratchpad, backup desligado, `--user-data-dir` próprio), com o build atual (`out/`, igual ao
código da 1.0.2): **1455 verificações OK e 0 falhas**.

| Bateria | OK  | Falhas | Bateria | OK  | Falhas | Bateria | OK  | Falhas |
| ------- | --- | ------ | ------- | --- | ------ | ------- | --- | ------ |
| r1      | 29  | 0      | r8      | 61  | 0      | r15     | 121 | 0      |
| r2      | 35  | 0      | r9      | 117 | 0      | r16     | 156 | 0      |
| r3      | 13  | 0      | r10     | 96  | 0      | r17     | 59  | 0      |
| r4      | 43  | 0      | r11     | 65  | 0      | r18     | 66  | 0      |
| r5      | 91  | 0      | r12     | 73  | 0      | r19     | 70  | 0      |
| r6      | 22  | 0      | r13     | 33  | 0      | r20     | 57  | 0      |
| r7      | 17  | 0      | r14     | 192 | 0      | r21     | 39  | 0      |

As baterias cobrem o que já foi corrigido. Os bugs da seção 2 não são cobertos por elas: nenhum
foi reproduzido nesta tarefa (que não criou baterias novas). Cada correção da 1.0.3 deve vir com a
bateria correspondente.

**1.0.3 completa (partes A e B), 12/12/2026:** `todas.sh` (r1 a r31) no mesmo ambiente isolado,
com o build da 1.0.3: **1729 verificações OK e 0 falhas** — r22 a r27 (parte A): 146 OK; r28: 25,
r29: 43, r30: 41, r31: 19 (parte B). `atu-todas.sh` com o servidor falso de atualização
(127.0.0.1:8761): 130 OK, 0 falhas. A troca do `confirm()` pela caixa do app mudou o jeito de
responder a confirmação em t3, t4, teste10, teste11, teste18 e teste27, e as mensagens novas do
Gemini mudaram duas verificações da r19 e uma da r20 (as cópias antigas ficaram como
`*.antes-confirmar.mjs` e `*.antes-parteB.mjs` no ambiente isolado).

**1.1, rodada 2, 12/12/2026:** `todas.sh` (r1 a r37) no mesmo ambiente isolado, com o build da
rodada 2: **1936 verificações OK, 0 falhas e nenhuma bateria INCOMPLETA** — r35 (registro de
erros): 30 OK; r36 (Sobre e suporte): 25; r37 (atalhos e F3): 38. `atu-todas.sh` com o servidor
falso de atualização (127.0.0.1:8761): 130 OK, 0 falhas, nenhuma INCOMPLETA. Os resumos agora
mostram INCOMPLETA quando uma bateria não chega ao fim (linha `FIM` escrita pelos `rodar*.sh`).
