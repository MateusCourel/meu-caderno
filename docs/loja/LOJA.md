# Meu Caderno na Microsoft Store

Material para o envio no Partner Center: textos da página da Store, respostas sugeridas para os
questionários, como os dados ficam no pacote MSIX e o passo a passo do envio.

Itens marcados com **[CONFERIR]** dependem de você (decisão, conta ou regra que pode ter mudado).

## Identidade do produto

| Campo | Valor |
| --- | --- |
| Package/Identity/Name | `MateusCourel.MeuCaderno` |
| Package/Identity/Publisher | `CN=22A17B94-393B-4E0F-9696-5603D9832072` |
| Package/Properties/PublisherDisplayName | `Mateus Courel` |
| Nome de exibição | Meu Caderno |
| Store ID | `9P8KDDMJTQTD` |
| Link público | <https://apps.microsoft.com/detail/9P8KDDMJTQTD> |
| Política de privacidade | <https://github.com/MateusCourel/meu-caderno/blob/main/PRIVACIDADE.md> |

Estes valores estão no `electron-builder.yml` (seção `appx`). O workflow confere a identidade, a
versão e as capacidades do `.appx` gerado e para se algo não bater.

## Antes de enviar

- [x] **Ícone (feito).** Escolhida a **opção 4, "MC ligado"** (as iniciais MC, original do
  projeto), aplicada com `scripts/aplicar-icone.ps1 -Opcao 4`, que refez `build/icon.png`,
  `build/icon.ico`, `build/icon.icns`, `resources/icon.png` e todas as imagens de `build/appx/`.
  As outras opções continuam em `docs/icone/opcoes/`.
- [x] **Nome "Notion" (resolvido).** A descrição do pacote (campo `description` do
  `package.json`, que vai para o manifesto, em `Properties/Description` e no
  `VisualElements/Description`) agora é "Caderno de anotações em blocos, 100% local", sem a marca.
  Os textos abaixo só citam o Notion para dizer que o app **importa** exportações dele (uso
  descritivo).
- [ ] A versão do `package.json` vira a versão do pacote com 4 partes e a última sempre `0`
  (`1.0.2` → `1.0.2.0`), como a Store exige. **Cada envio precisa de uma versão maior que a
  anterior** — gere uma versão nova (tag) a cada envio.
- [ ] A política de privacidade precisa estar publicada no GitHub (o `PRIVACIDADE.md` na `main`)
  antes do envio: o link é conferido pela certificação.

## Textos da página da Store (português do Brasil)

### Nome

Meu Caderno

### Descrição curta  [CONFERIR: limite atual do campo no Partner Center]

Anotações em blocos, organizadas em páginas e subpáginas, que ficam só no seu computador. Sem
conta, sem anúncios e sem nuvem obrigatória.

### Descrição

O Meu Caderno é um caderno de anotações para Windows em que cada página é feita de blocos: títulos,
listas, tarefas, tabelas, citações, código e imagens. Tudo fica numa pasta do seu computador — sem
conta, sem anúncios, sem telemetria e sem precisar de internet.

Organize do seu jeito
• Páginas e subpáginas em árvore, favoritos e lixeira com restauração.
• Busca rápida em todas as páginas (Ctrl+K).
• Ícone e capa em cada página.
• Tema claro, escuro ou seguindo o Windows.

Escreva sem distração
• Digite "/" para inserir títulos, listas, tarefas, tabelas, citações e blocos de código com
  destaque de sintaxe.
• Arraste blocos para reorganizar a página.
• Imagens comprimidas automaticamente para a pasta não crescer à toa.

Seus dados, no seu computador
• As páginas ficam em arquivos na pasta Documentos\Meu Caderno (ou na pasta que você escolher).
• Backup automático compactado, com várias versões guardadas e restauração em poucos cliques.
• Restaure só uma página de um backup (com ou sem as subpáginas), sem mexer no resto do caderno.
• Exportação de páginas para PDF, Word (.docx), Markdown, HTML e texto.
• Importação de páginas exportadas do Notion (Markdown & CSV), com subpáginas e imagens.

Recursos opcionais
• Assistente para organizar, melhorar ou resumir a página: funciona com a sua própria chave da API
  do Google Gemini, ou no modo manual, em que você mesmo copia o pedido para o serviço de IA que
  preferir.
• Busca de imagens para capas (Pixabay, com a sua chave, ou Openverse).

Privacidade: o Meu Caderno não coleta dados. As anotações só saem do computador quando você usa,
por conta própria, o assistente ou a busca de imagens.

### Recursos (lista de "Recursos do produto")  [CONFERIR: até 20 itens, 200 caracteres cada]

1. Páginas e subpáginas em árvore, com favoritos e lixeira
2. Editor de blocos: títulos, listas, tarefas, tabelas, citações e código
3. Busca rápida em todas as páginas (Ctrl+K)
4. Ícone e capa em cada página
5. Tema claro, escuro ou automático
6. Tudo salvo no seu computador, sem conta e sem anúncios
7. Backup automático com várias versões e restauração
8. Exportação para PDF, Word, Markdown, HTML e texto
9. Importação de exportações do Notion (Markdown & CSV)
10. Assistente opcional com a sua chave do Google Gemini
11. Restaurar só uma página de um backup, como cópia nova

### Palavras-chave (termos de pesquisa)  [CONFERIR: até 7 termos; limite de caracteres/palavras]

anotações · caderno · notas · organização · estudos · tarefas · produtividade

### Notas da versão (primeira versão na Store)

Primeira versão do Meu Caderno na Microsoft Store.
• Editor de blocos com páginas e subpáginas, busca rápida, capas e temas.
• Backup automático e exportação para PDF, Word, Markdown, HTML e texto.
• Importação de exportações do Notion.
• Nesta versão, as atualizações chegam pela própria Microsoft Store.

### Notas da versão 1.1 ("O que há de novo", para colar no Partner Center)

623 caracteres (limite que se pediu: ~800). [CONFERIR o limite do campo na hora]

O que há de novo na 1.1
• Botão direito com Recortar, Copiar, Colar e as sugestões do corretor ortográfico.
• Procurar na página (Ctrl+F).
• Restaurar só uma página de um backup, com ou sem as subpáginas, sem mexer no resto do caderno.
• Desfazer a criação de uma página com Ctrl+Z, e páginas vazias apagadas sem passar pela Lixeira.
• Lista de atalhos do teclado (F1) e seção "Sobre e suporte" nas Configurações.
• Registro de erros que fica só no seu computador e botão para copiar as informações para o suporte (sem o conteúdo das páginas).
• Barra lateral e painéis usáveis só pelo teclado, e textos com mais contraste.

### Notas da versão 1.1.1 ("O que há de novo")

396 caracteres (limite que se pediu: ~500). [CONFERIR o limite do campo na hora]

O que há de novo na 1.1.1
• Zoom: Ctrl + roda do mouse, Ctrl + e Ctrl − aumentam ou diminuem (de 50% a 200%) e Ctrl 0 volta a 100%. O zoom escolhido fica guardado.
• Ctrl+Z e Ctrl+Y funcionam também na barra de formatação e depois de clicar numa área vazia.
• Tema escuro: barras de rolagem escuras.
• Correção: "Abrir a pasta dos registros" agora abre a pasta certa na versão da Microsoft Store.

### Notas da versão 1.2 ("O que há de novo") — RASCUNHO

500 caracteres (limite que se pediu: ~500). Rodadas 1, 1b e 2; completar com o que entrar nas
próximas rodadas (3: app menor; 4: anexos órfãos). [CONFERIR o limite do campo na hora]

O que há de novo na 1.2
• Mais rápido: rolar, digitar e trocar de página ficaram mais leves.
• Fundo forte: 9 cores vivas, com a letra sempre legível, e prévia ao passar o mouse.
• Trechos pintados num retângulo só; no Word, blocos pintados ficam separados.
• Links: veja o endereço antes de abrir.
• Capas: arraste uma imagem para a capa; a Galeria lembra a última busca.
• Medir desempenho: resumo só com números para o suporte.
• Ctrl+F cabe com zoom alto; novidades de cada versão numa janelinha.

### Notas da versão 1.3 ("O que há de novo") — RASCUNHO

~500 caracteres (como na 1.2). Rodadas 1 e 2. [CONFERIR o limite do campo na hora]

O que há de novo na 1.3
• Marca-texto com folga nas pontas e onde a linha quebra; também no HTML e no PDF.
• Página com conteúdo estranho não deixa mais o editor em branco: o app mostra o que
  consegue e não apaga nada.
• A roda do mouse numa janela (Novidades, Configurações...) rola só a janela.
• Novo: "Procurar anexos sem uso" (Configurações › Cofre) guarda numa quarentena os arquivos
  que nenhuma página usa. Nada é apagado sem você pedir.
• App menor: instalação mais leve.

### Outros campos

| Campo | Sugestão |
| --- | --- |
| Categoria | Produtividade |
| Subcategoria | (nenhuma) |
| Preço | Gratuito |
| Avaliação / compras no app | Não há |
| Site do app | <https://github.com/MateusCourel/meu-caderno> |
| Contato de suporte | <https://github.com/MateusCourel/meu-caderno/issues> [CONFERIR: o Partner Center pode exigir um e-mail ou site; decida qual usar] |
| Copyright | © 2026 Mateus Antonio Courel |
| Requisitos | Windows 10 versão 1809 ou mais novo, 64 bits (x64) |

### Capturas de tela

Em `docs/loja/capturas/` (PNG, 1920×1080, cofre de demonstração com conteúdo inventado):

| Arquivo | O que mostra |
| --- | --- |
| `1-viagem-claro.png` / `1-viagem-escuro.png` | Página com capa, tabela de roteiro e lista de tarefas |
| `2-estudos-claro.png` / `2-estudos-escuro.png` | Anotações de estudo com bloco de código e listas |
| `3-receita-claro.png` / `3-receita-escuro.png` | Receita com capa, listas e citação |
| `4-busca-claro.png` / `4-busca-escuro.png` | Busca rápida (Ctrl+K) em todas as páginas |

Sugestão de ordem: 1-viagem-claro, 2-estudos-escuro, 4-busca-claro, 3-receita-escuro, e as demais
depois. Legendas sugeridas: "Páginas com capa, tabelas e tarefas", "Código com destaque de
sintaxe", "Encontre qualquer página com Ctrl+K", "Tema escuro".

## Questionário de classificação etária (IARC)  [CONFERIR as perguntas na hora]

O app não é jogo. Respostas sugeridas para as perguntas mais comuns:

| Pergunta (resumo) | Resposta | Motivo |
| --- | --- | --- |
| Categoria do app | Produtividade / ferramenta (não é jogo nem rede social) | |
| Violência, sangue, medo, linguagem imprópria, sexo, drogas, álcool, tabaco, jogos de azar | Não | O app não traz conteúdo próprio além dos exemplos de boas-vindas |
| Usuários interagem ou trocam mensagens entre si | Não | Não há conta, chat nem compartilhamento |
| Compartilha a localização do usuário | Não | O app não acessa a localização |
| Compras digitais / compras no app | Não | Gratuito, sem compras |
| Acesso irrestrito à internet (navegador, busca na web) | Não [CONFERIR] | Não há navegador. A busca de capas usa Pixabay com `safesearch=true` e Openverse (que exclui conteúdo adulto por padrão); links abrem no navegador do sistema |
| Conteúdo gerado por IA | [CONFERIR] Se perguntado: o assistente opcional só reorganiza/resume o texto da própria pessoa, com a chave dela do Gemini | |

Resultado esperado: classificação livre (L / 3+ / "Everyone").

## Declarações de privacidade e dados  [CONFERIR]

| Pergunta (resumo) | Resposta sugerida |
| --- | --- |
| O produto acessa, coleta ou transmite informações pessoais? | **Sim** — por precaução: quando a pessoa configura a própria chave e usa o assistente, o texto da página vai ao Google; e as buscas de imagem enviam o termo digitado. Com "Sim", o link da política é obrigatório |
| URL da política de privacidade | <https://github.com/MateusCourel/meu-caderno/blob/main/PRIVACIDADE.md> |
| Telemetria / anúncios / identificadores de publicidade | Não |
| Contas de usuário | Não |
| Dados guardados pelo desenvolvedor | Nenhum (o desenvolvedor não recebe dados) |

## Onde ficam os dados na versão da Store (MSIX)

A versão da Store roda como pacote MSIX "de confiança total" (`runFullTrust`). O Windows virtualiza
**só** a pasta `AppData` desse tipo de app. Fontes: Microsoft Learn — "Understanding how packaged
desktop apps run on Windows" e "Flexible virtualization"; Electron — `process.windowsStore`.

Regras do Windows (versão 1903 ou mais nova):

1. **Arquivo novo** criado em `AppData` vai para uma pasta privada do pacote
   (`%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_<código>\LocalCache\...`
   [CONFERIR o caminho exato numa instalação de teste]) e aparece para o app como se estivesse em
   `AppData`.
2. **Leitura:** o Windows procura primeiro na pasta privada e, se não achar, lê o arquivo **real**
   de `AppData` (visão mesclada).
3. **Alterar um arquivo que já existe** no `AppData` real altera o arquivo real (no Windows 1809 ou
   mais antigo, toda escrita ia para a pasta privada).
4. Apagar arquivos é permitido. **Renomear** (gravação "atômica": arquivo temporário + renomear por
   cima) **não é documentado** pela Microsoft.
5. **Desinstalar** a versão da Store apaga a pasta privada; o que foi alterado no `AppData` real
   continua lá.
6. **Documentos, OneDrive e as demais pastas** fora de `AppData` **não** são virtualizadas.

O que isso significa para o Meu Caderno:

| Dado | Onde fica | Na Store |
| --- | --- | --- |
| Cofre (páginas, anexos) | `Documentos\Meu Caderno` (ou a pasta escolhida) | Pasta **real**, a mesma da versão do GitHub |
| Backup | `OneDrive\Backup Meu Caderno` ou `Documentos\Backup Meu Caderno` | Pasta **real** |
| Configurações (`config.json`: pasta do cofre, backup, atualização) | `%APPDATA%\meu-caderno` | Se já existir (versão do GitHub instalada antes), a Store **lê** o real e, como é gravado direto no arquivo, **altera o real**. Se não existir, nasce na pasta privada |
| Chaves (`meu-caderno-ia.json`, `meu-caderno-imagens.json`) | `%APPDATA%\meu-caderno`, cifradas pelo `safeStorage` | A Store lê as do GitHub, se existirem. Elas são gravadas com arquivo temporário + renomear: a versão nova provavelmente fica na pasta privada e passa a valer só para a Store |
| `Local State` (a chave do Chromium que cifra as chaves, protegida pelo DPAPI do usuário do Windows) | `%APPDATA%\meu-caderno` | A Store lê a do GitHub, se existir, e continua usando a mesma chave; ao regravar, a cópia provavelmente fica na pasta privada |
| Registro de erros (`registros\meu-caderno.log`) | `%APPDATA%\meu-caderno\registros` | Se a pasta já existir (versão do GitHub usada antes), o app continua gravando no arquivo real. Se não existir, nasce na pasta privada (`...\LocalCache\Roaming\meu-caderno\registros`). Desde a 1.1.1, "Abrir a pasta dos registros" abre a pasta onde o `meu-caderno.log` está de verdade (primeiro a privada, depois a real; ver abaixo) |
| Cache, sessão e `importacao-temp` | `%APPDATA%\meu-caderno` | Pasta privada (descartável) |

Com as duas versões instaladas (GitHub e Store), no mesmo usuário do Windows:

- **As anotações e os backups são os mesmos** (pastas reais). Abrir uma ou outra mostra o mesmo cofre.
- As **chaves** salvas na versão do GitHub funcionam na Store (mesma proteção do usuário do Windows).
  Uma chave colada **só na Store** pode ficar só na pasta privada: a versão do GitHub não a vê. Se
  algum dia uma chave não puder ser decifrada, o app mostra "não pôde ser lida neste computador —
  cole de novo" e **mantém o valor cifrado no arquivo** (nada é apagado).
- Uma mudança de **configuração** feita numa versão pode não aparecer na outra (por exemplo, trocar
  a pasta do cofre na Store depois de a pasta privada ter uma cópia). Se a pasta do cofre parecer
  diferente, confira em **Configurações → Cofre** nas duas.
- **Não use as duas ao mesmo tempo.** As duas usam o mesmo nome de pasta de dados, e o Electron usa
  isso para impedir duas janelas no mesmo cofre; a Microsoft não documenta se esse bloqueio
  atravessa o pacote. As gravações do cofre são atômicas, mas duas versões abertas podem desfazer
  a edição uma da outra.
- **Desinstalar a Store** apaga só a pasta privada (configurações e chaves salvas só por ela). O
  cofre e os backups continuam intactos.

**Abrir a pasta dos registros na Store (1.1.1)**: o Explorador roda fora do pacote e vê o
`%APPDATA%` real, então abrir `%APPDATA%\meu-caderno\registros` mostrava uma pasta vazia ou
inexistente quando o Windows tinha gravado o registro na pasta privada. Agora o app (`suporte.ts`,
`loja.ts`) procura o `meu-caderno.log` primeiro na pasta privada do pacote
(`%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_<código>\LocalCache\Roaming\meu-caderno\registros`;
a pasta `Packages` não é virtualizada) e abre essa pasta se o log estiver lá; senão, abre a real
(como antes); sem log em nenhuma, cria a pasta pelo caminho normal e abre a que passou a existir.
O `<código>` vem da pasta do `.exe` (`WindowsApps\MateusCourel.MeuCaderno_<versão>_<arq>__<código>`)
ou das pastas `MateusCourel.MeuCaderno_*` em `Packages`. Só na Store: instalador e portátil abrem a
pasta de sempre. [CONFERIR numa instalação da Store sem `%APPDATA%\meu-caderno`: o botão abre a
pasta em `Packages\...\LocalCache\Roaming\meu-caderno\registros`, com o `meu-caderno.log`]

O que **não** muda na Store: as chaves continuam só no processo principal — nunca vão para a tela,
para o cofre, para o backup nem para os logs (`src/main/chaves.ts`); o backup copia só o cofre.

Não foi usado o recurso de desligar a virtualização (`unvirtualizedResources` /
`FileSystemWriteVirtualization`): é uma capacidade restrita (exige justificativa na certificação),
só vale no Windows 11 e não é necessário, porque o que importa (cofre e backup) já fica fora de
`AppData`.

**[CONFERIR] numa instalação de teste** (público privado, abaixo): abra a versão da Store com a do
GitHub já usada antes e confira se aparecem o mesmo cofre e as mesmas chaves; depois cole uma chave
nova na Store e veja o caminho em `%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_*\LocalCache`.

## O que muda no app quando ele roda pela Store

`src/main/loja.ts` (`process.windowsStore`):

- **Atualizações:** o electron-updater fica totalmente desligado (nem é carregado; nenhum pedido ao
  GitHub). Nas Configurações, a seção vira **"Atualizações pela Microsoft Store"**, com a versão
  atual e como atualizar pela Store (Biblioteca → Obter atualizações).
- **Portátil:** não se aplica (a variável `PORTABLE_EXECUTABLE_DIR` é ignorada).
- **ID do app:** o app não troca o ID do Windows (AUMID): na Store ele vem do pacote. Assim o atalho
  fixado na barra de tarefas e o agrupamento das janelas funcionam.
- **Privacidade:** em qualquer versão, as Configurações têm a seção **Privacidade** com o link da
  política.

Teste sem instalar nada: fora do app empacotado, `MEU_CADERNO_TESTE_LOJA=1` simula a Store
(atualizador desligado e textos da Store). As pastas não mudam nesse modo de teste.

## Envio no Partner Center (passo a passo)

1. **Gerar o pacote:** envie a tag da versão (`npm version X.Y.Z` + `git push origin vX.Y.Z`,
   ver README) ou rode **Actions → Gerar versao → Run workflow**. No fim da execução, em
   **Artifacts**, baixe **`meu-caderno-store`** (um .zip com `Meu-Caderno-X.Y.Z-Store.appx`) e
   extraia o `.appx`. Não tente instalá-lo: sem a assinatura da Store, o Windows recusa (e não é
   preciso criar certificado nem ligar o modo de desenvolvedor).
2. Entre em <https://partner.microsoft.com/dashboard> → **Apps e jogos** → **Meu Caderno** →
   **Iniciar envio** (Start submission).
3. **Preços e disponibilidade** (Pricing and availability):
   - **Mercados:** todos os mercados, ou só Brasil e Portugal se preferir (o app é só em português)
     [CONFERIR].
   - **Visibilidade / público** — para testar primeiro:
     - **Público privado** (Private audience): só as pessoas de um grupo que você criar (com o seu
       e-mail da conta Microsoft) veem e instalam o app pela Store. É a opção para testar antes de
       todos. Depois do teste, no próximo envio, troque para **Público**.
     - **Oculto / "Não pode ser encontrado"** (só quem tem o link direto): a página não aparece em
       buscas, mas qualquer pessoa com o link instala.
     - Marque também **"Não publicar automaticamente"** / publicar manualmente depois da
       certificação, para escolher a hora de liberar.
   - **Preço:** **Gratuito**. Sem versão de avaliação.
4. **Propriedades** (Properties): categoria **Produtividade**; link da **política de privacidade**;
   site e contato de suporte; requisitos (nenhum hardware especial). Em "Este produto acessa,
   coleta ou transmite informações pessoais?", veja a sugestão acima.
5. **Classificação etária** (Age ratings): preencha o questionário IARC com as respostas acima.
6. **Pacotes** (Packages): arraste o `Meu-Caderno-X.Y.Z-Store.appx`. O Partner Center confere a
   identidade (tem que ser `MateusCourel.MeuCaderno` / `CN=22A17B94-...`) e a versão.
   Família de dispositivos: só **Desktop**.
7. **Listagens da Store** (Store listings) → **Português (Brasil)**: descrição, descrição curta,
   recursos, notas da versão, palavras-chave e as **capturas de tela** de `docs/loja/capturas/`
   (pelo menos 1; recomendado 4 ou mais). Os logotipos da listagem são opcionais (a Store usa os do
   pacote).
8. **Opções de envio** (Submission options): em **Notas para a certificação**, explique que o app usa
   `runFullTrust` por ser um app Electron (desktop), que não precisa de conta para testar e que os
   recursos de internet (assistente e busca de imagens) são opcionais e precisam de chave do
   próprio usuário.
9. **Enviar para a Store** (Submit). A certificação costuma levar de algumas horas a 3 dias úteis.
10. **Teste com público privado:** com a conta do grupo, abra o link
    <https://apps.microsoft.com/detail/9P8KDDMJTQTD>, instale, e confira: abre normalmente com o
    Smart App Control ligado; Configurações → "Atualizações pela Microsoft Store"; Privacidade →
    link; cofre em `Documentos\Meu Caderno`; e os itens [CONFERIR] da seção de dados acima.
11. **Liberar para todos:** novo envio (pode ser o mesmo pacote, se a versão não mudou) com o público
    **Público**, e publique.

Atualizações futuras: gere a versão nova (tag), baixe o artefato `meu-caderno-store`, crie um novo
envio e troque só o pacote e as notas da versão. A Store entrega a atualização sozinha.

## O que foi escolhido no 1º envio (11/12/2026)

Registro do que ficou no Partner Center no primeiro envio (versão 1.0.2), para repetir ou mudar
de propósito nos próximos. **Resultado: certificado no primeiro envio.**

| Onde | O que foi escolhido |
| --- | --- |
| Preço | **Grátis** (moeda BRL), sem versão de avaliação |
| Mercados | **Todos os mercados** |
| Visibilidade | **Público particular** (Private audience) para o grupo **"Teste"**, com **link restrito**; o app fica **detectável** para quem está no grupo |
| Publicação | **Manual** (publicar depois da certificação, na hora escolhida) |
| Categoria | **Produtividade** |
| Política de privacidade | Link do `PRIVACIDADE.md` no GitHub: <https://github.com/MateusCourel/meu-caderno/blob/main/PRIVACIDADE.md> |
| Site | O repositório: <https://github.com/MateusCourel/meu-caderno> |
| Suporte | A página de issues: <https://github.com/MateusCourel/meu-caderno/issues> |
| Telefone e endereço | Em branco |
| Declaração de IA generativa | **Marcada** (o Assistente de IA opcional usa o Gemini) |
| "Gravar e transmitir clipes" | **Desmarcado** |
| Requisitos | **Teclado** e **mouse** recomendados |
| Classificação etária (IARC) | Tipo **"Todos os outros tipos de aplicativo"**; só **"Conteúdo online" = Sim** (por causa do conteúdo gerado por IA), todo o resto **Não**. Resultado: **Livre / 3+** (ClassInd **L**, PEGI **3**, ESRB **Todos**, USK **0**) |
| Pacote | **x64**; família de dispositivos só **Windows 10/11 Desktop**; versão mínima **10.0.17763** |
| Capacidade restrita | Aviso de **`runFullTrust`** respondido com a justificativa (app de desktop feito com Electron, roda como um programa comum do Windows) |

## Imagens do pacote

`build/appx/` (geradas de `build/icon.png` por `scripts/gerar-imagens-store.ps1`, com o System.Drawing do Windows, sem baixar nada;
o `scripts/aplicar-icone.ps1 -Opcao N` já apaga as antigas e roda esse script):
`StoreLogo` (50 px), `Square44x44Logo` (44 px), `Square150x150Logo` (150 px) e `Wide310x150Logo`
(310×150), nas escalas 100, 125, 150, 200 e 400; e `Square44x44Logo.targetsize-16/24/32/48/256`
(com e sem "placa") para a barra de tarefas e o Explorador. Com escalas, o electron-builder roda o
`makepri` e gera o `resources.pri` do pacote. Cor de fundo dos blocos (`appx.backgroundColor`): `#202020`, a do ícone atual (opção 4); o
`aplicar-icone.ps1` troca pela do ícone escolhido.
