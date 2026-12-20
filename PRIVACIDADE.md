# Política de privacidade do Meu Caderno

Última atualização: 14 de dezembro de 2026

O Meu Caderno é um app de anotações para Windows que funciona no seu computador. Esta página
explica, em linguagem simples, o que fica no seu computador e o que pode sair dele.

**Resumo:** suas anotações ficam só no seu computador. O app não tem conta, anúncios, telemetria
nem coleta de dados. Ele só se conecta à internet para recursos que você mesmo usa (assistente,
imagens) e, na versão baixada do GitHub, para procurar atualizações.

## 1. Suas anotações ficam no seu computador

- As páginas, imagens e arquivos anexados ficam numa pasta do seu computador (o "cofre"). Por
  padrão é `Documentos\Meu Caderno`; na versão portátil, é a pasta ao lado do programa. Você pode
  trocar a pasta nas Configurações.
- O backup automático é gravado numa pasta do seu computador (por padrão
  `Backup Meu Caderno`, dentro do OneDrive, se houver, ou de Documentos). Se essa pasta estiver
  dentro do OneDrive ou de outro serviço de sincronização, é esse serviço — e não o Meu
  Caderno — que envia os arquivos para a nuvem, conforme as regras dele. Você pode trocar a pasta
  ou desligar o backup nas Configurações.
- O Meu Caderno não tem servidor próprio e não envia suas anotações a ninguém.

## 2. Assistente de IA (Google Gemini) — só se você configurar

- Por padrão o assistente funciona no modo **manual**: o app só monta o pedido, e é você quem
  decide copiar e colar esse texto em algum serviço de IA. Nada é enviado pelo app.
- O assistente **automático** só funciona se você colar nas Configurações a **sua própria chave**
  da API do Google Gemini (criada na sua conta Google).
- Com a chave configurada, o app só envia algo quando você clica numa ação do assistente
  (Organizar, Melhorar texto, Resumir...). Nesse momento ele envia ao Google
  (`generativelanguage.googleapis.com`):
  - o texto da página aberta (em formato de texto, com os nomes das imagens, mas não as imagens);
  - as instruções da ação escolhida;
  - a sua chave, que identifica a sua conta no Google.
- O que o Google faz com esses dados segue os termos e a política de privacidade do Google
  para a API Gemini, que você aceitou ao criar a chave. Em planos gratuitos, o Google pode usar
  o conteúdo enviado para melhorar os produtos dele: não use o assistente em páginas com
  informações sensíveis se isso for um problema para você.

## 3. Imagens da internet

- **Pixabay** — só se você colar a **sua própria chave** do Pixabay nas Configurações. Ao buscar
  uma imagem de capa, o app envia ao Pixabay (`pixabay.com`) o termo que você digitou e a sua
  chave.
- **Sem chave do Pixabay**, a busca de capas usa o **Openverse** (`api.openverse.org`, recebe o
  termo que você digitou) e a galeria de fotos usa o **Picsum** (`picsum.photos`, que não recebe
  nenhum termo). Isso só acontece quando você abre a escolha de capa.
- Quando você cola ou insere o link de uma imagem (também ao arrastar uma imagem do navegador
  para a capa), ou importa páginas do Notion que tenham imagens na internet, o app baixa a imagem
  do site de onde ela vem.
- Em todos esses casos, como em qualquer acesso à internet, o site recebe dados técnicos da
  conexão, como o seu endereço IP.

## 4. Atualizações

- **Versão do GitHub (instalador e portátil):** cerca de 10 segundos depois de abrir e a cada
  ~4 horas, o app consulta as versões publicadas no GitHub do projeto
  (`github.com/MateusCourel/meu-caderno`) e, no instalador, baixa a versão nova do GitHub. Só é
  enviado o pedido normal de download (com dados técnicos da conexão, como o endereço IP); nenhuma
  anotação é enviada.
  **Para desligar:** Configurações → Atualizações → desmarque **"Verificar atualizações
  automaticamente"**. Com isso o app só consulta o GitHub quando você clicar em "Verificar agora".
- **Versão da Microsoft Store:** o app não procura atualizações por conta própria. Quem atualiza é
  a Microsoft Store, conforme as configurações e a política de privacidade da Microsoft.

## 5. Chaves de API

As chaves que você colar (Gemini, Pixabay) ficam gravadas no seu computador, cifradas com a
proteção de dados do Windows para o seu usuário. Elas não vão para o cofre, para o backup nem
para os registros (logs) do app, e só são enviadas ao serviço a que pertencem.

## 6. O que o Meu Caderno não faz

- Não tem telemetria, estatísticas de uso nem relatórios de erro enviados pela internet.
- Não tem anúncios nem rastreadores.
- Não pede conta nem cadastro, e não vende nem compartilha dados.
- Não acessa câmera, microfone nem localização.

**Registro de erros:** para ajudar a investigar problemas, o app guarda um registro de erros só no
seu computador, na pasta `registros` dos dados do app (`%APPDATA%\meu-caderno\registros`; na versão
portátil, ao lado do programa; na versão da Microsoft Store, o Windows pode guardá-la na pasta
privada do app, `%LOCALAPPDATA%\Packages\MateusCourel.MeuCaderno_…\LocalCache\Roaming\meu-caderno\registros`,
e o botão "Abrir a pasta dos registros" abre a pasta certa). Entram mensagens de erro e aviso, a abertura e o fechamento do app e
as versões do app e do Windows; nunca entram o texto ou os títulos das suas páginas, as
configurações, as chaves de API nem o que você colou ou importou (a sua pasta de usuário aparece
como `%USERPROFILE%`). Nada é enviado automaticamente: o registro só sai do computador se você
copiar ("Configurações → Sobre e suporte → Copiar informações para suporte", que mostra o texto
antes) e mandar. Você pode apagar a pasta `registros` quando quiser.

**Medir desempenho:** só quando você pede (Ctrl+K ou "Configurações → Sobre e suporte → Medir
desempenho"), o app mede por uns 20 segundos quanto tempo a tela leva para responder enquanto você
usa o app, e mostra um resumo **só com números**: versão do app, de onde ele veio (Store, GitHub ou
portátil), versão do Windows, zoom, quantos blocos tem a página aberta, tempos de resposta, CPU e
memória. Não entram o texto nem os títulos das páginas, as teclas digitadas (só se foi uma letra ou
uma seta), pastas nem o seu nome de usuário. O resumo não é gravado (nem no cofre, nem no backup,
nem nos registros) e não é enviado: só vai para a área de transferência se você clicar em
**Copiar**, para colar onde quiser.

## 7. Links externos

Os links das páginas abrem no seu navegador. O que acontece nesses sites segue as regras de
cada um.

## 8. Crianças

O Meu Caderno não coleta dados de ninguém, de nenhuma idade.

## 9. Mudanças e contato

Se esta política mudar, a versão nova fica neste mesmo endereço, com a data atualizada no topo.
Dúvidas: abra uma "issue" em <https://github.com/MateusCourel/meu-caderno/issues>.
