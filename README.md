<h1>
  <img src="build/icon.png" width="64" alt="" align="center"/>
  Meu Caderno
</h1>

Caderno de anotações em blocos para Windows, com páginas e subpáginas, que guarda tudo no seu
computador: sem conta, sem anúncios e sem telemetria.

<a href="https://apps.microsoft.com/detail/9P8KDDMJTQTD?mode=direct"><img src="https://get.microsoft.com/images/pt-br%20dark.svg" width="200" alt="Baixe na Microsoft Store"/></a>

![Meu Caderno com a página "Bem-vindo ao Meu Caderno" aberta no tema claro](docs/imagens/principal-claro.png)

## Por que criei

Eu usava o Notion para as anotações da faculdade e dos projetos, até bater no limite do plano
gratuito e ficar sem espaço. Em vez de pagar ou espalhar tudo em vários apps, criei o meu próprio
caderno: funciona sem internet, guarda os dados no seu computador e o único limite é o seu disco.
Com a importação do Notion, trouxe todas as minhas páginas para ele.

## Recursos

**Editor**

- Editor em blocos (BlockNote): títulos, listas, tarefas, listas expansíveis, tabelas, citações,
  imagens, arquivos e blocos de código com destaque de sintaxe e botão Copiar
- Menu `/` para inserir blocos e atalhos de Markdown no começo da linha (`#`, `##`, `###`)
- Blocos arrastáveis, seleção de vários blocos pelo ⠿, duplicar (Ctrl+D) e mover um bloco para
  outra página (Ctrl+Shift+P)
- Procurar na página (Ctrl+F), sem diferenciar maiúsculas e acentos
- Corretor ortográfico do Windows em português do Brasil, com sugestões no botão direito
- Imagens comprimidas automaticamente (WebP) e "Salvar imagem como" PNG, JPEG ou WebP

**Organização**

- Páginas e subpáginas em árvore, com favoritos e arrastar para reorganizar
- Ícone e capa em cada página (gradientes ou imagens: busca no Pixabay com a sua chave ou no
  Openverse, galeria do Picsum, do computador ou por link), com reposicionamento
- Busca em todas as páginas e comandos (Ctrl+K ou Ctrl+P)
- Lixeira com restauração; desfazer a criação de uma página que ainda está vazia (Ctrl+Z)

**Seus dados**

- Backup automático compactado (`.json.gz`), com várias versões guardadas e restauração
- Restaurar só uma página de um backup, com ou sem as subpáginas, sempre como cópia nova
- Importação do Notion (exportação Markdown & CSV), com subpáginas, imagens e bancos de dados
- Exportação de páginas para PDF, Word (.docx), Markdown, HTML e texto

**Assistente de IA (opcional)**

- Organizar, melhorar o texto ou resumir a página aberta (Ctrl+J)
- Modo manual, sem chave: o app monta o pedido, você cola no serviço de IA que preferir e traz a
  resposta de volta
- Modo automático com a **sua própria chave** da API do Google Gemini

**Uso pelo teclado e acessibilidade**

- Lista de atalhos no F1 (ou Ctrl+/), saída de uma lista única no código
- Barra lateral navegável pelo teclado (Ctrl+Shift+E; setas, Enter, Del), com papéis e rótulos
  ARIA de árvore
- Painéis com foco preso, Esc para fechar e botões de símbolo com nome em português
- Cores dos dois temas revisadas para contraste: pelo menos 4,5:1 no texto normal e 3:1 no texto
  grande

**Temas**

- Claro, escuro ou seguindo o Windows

<p align="center">
  <img src="docs/imagens/principal-escuro.png" width="49%" alt="A mesma página no tema escuro"/>
  <img src="docs/imagens/paleta.png" width="49%" alt="Busca Ctrl+K com o termo 'banco' digitado"/>
</p>
<p align="center">
  <img src="docs/imagens/atalhos.png" width="49%" alt="Painel de atalhos do teclado aberto pelo F1"/>
  <img src="docs/imagens/assistente.png" width="49%" alt="Painel do Assistente de IA no modo manual"/>
</p>

## Privacidade

- As anotações ficam numa pasta do computador (o "cofre"): por padrão `Documentos\Meu Caderno`;
  na versão portátil, ao lado do programa. Dá para trocar nas Configurações.
- O app não tem servidor próprio, conta, anúncios nem telemetria.
- Só sai algo do computador quando você usa um recurso que precisa da internet:
  - **Assistente automático** (com a sua chave): o texto da página aberta vai para a API do Google
    Gemini quando você clica numa ação.
  - **Capas e imagens**: o termo buscado vai ao Pixabay (com a sua chave) ou ao Openverse; a galeria
    usa o Picsum; imagens por link são baixadas do site de origem.
  - **Atualizações** (só nas versões do GitHub): o app consulta as Releases do projeto; dá para
    desligar. A versão da Store é atualizada pela própria Store.
- As chaves de API ficam no computador, cifradas com a proteção de dados do Windows, e não vão
  para o cofre, o backup nem os registros.
- O registro de erros fica só no computador e não inclui o texto nem os títulos das páginas.

Detalhes na [política de privacidade](PRIVACIDADE.md).

## Instalação

- **Microsoft Store** (recomendado): pelo selo acima. A versão da Store é assinada pela Microsoft e
  atualizada pela Store.
- **GitHub**: instalador e versão portátil nas
  [Releases](https://github.com/MateusCourel/meu-caderno/releases). O `.exe` ainda não tem
  assinatura digital, então o SmartScreen avisa na primeira vez e o Controle Inteligente de
  Aplicativos, quando ligado, bloqueia.

As duas versões usam a mesma pasta de anotações. Como elas convivem:
[docs/loja/LOJA.md](docs/loja/LOJA.md).

## Tecnologias

- [Electron](https://www.electronjs.org/) 44 com [electron-vite](https://electron-vite.org/) e
  [Vite](https://vite.dev/) 8
- [React](https://react.dev/) 19 e [TypeScript](https://www.typescriptlang.org/) 5.9
- [BlockNote](https://www.blocknotejs.org/) 0.57 (editor em blocos, sobre ProseMirror/Tiptap) e
  [Mantine](https://mantine.dev/)
- [docx](https://docx.js.org/) para exportar Word e [fflate](https://github.com/101arrowz/fflate)
  para zip e gzip (importação do Notion e backup)
- [electron-builder](https://www.electron.build/) (instalador NSIS, portátil e pacote da Store) e
  [electron-updater](https://www.electron.build/auto-update)

Janelas com `sandbox`, `contextIsolation` e sem Node na interface; a comunicação passa por uma ponte
(`contextBridge`) com política de conteúdo (CSP) restrita.

## Estrutura

```
src/main/       processo principal: cofre, backup, IPC, importação, exportação, IA, imagens
src/preload/    ponte segura entre a interface e o processo principal
src/renderer/   interface em React (editor, barra lateral, busca, configurações, assistente)
```

O cofre tem um `indice.json` com a árvore de páginas, um `.json` por página em `paginas/` e os
arquivos em `anexos/`. As gravações são atômicas (arquivo temporário + renomear) e passam por uma
fila, para não corromper dados se o PC desligar no meio.

## Rodar a partir do código

Requer Windows e Node.js (o workflow de build usa o Node 26).

```bash
npm install        # instala as dependências (o .npmrc usa um espelho para baixar o Electron)
npm run dev        # abre o app em modo de desenvolvimento
npm run build:win  # gera o instalador e a versão portátil em dist/
```

> Atenção: `npm run dev` usa as mesmas configurações e o mesmo cofre do app instalado pelo
> instalador (por padrão `Documentos\Meu Caderno`). Faça um backup antes de testar mudanças.

## Testes e qualidade

- `npm run typecheck`: checagem de tipos do processo principal e da interface (TypeScript)
- `npm run lint`: ESLint com as regras de TypeScript, React e React Hooks
- O workflow [Gerar versao](.github/workflows/gerar-versao.yml) roda os dois antes de compilar e
  empacotar; ele dispara ao enviar uma tag `vX.Y.Z` e cria uma Release em rascunho
- Roteiro de testes manuais do app instalado: [docs/TESTES-MANUAIS.md](docs/TESTES-MANUAIS.md)

O repositório não tem testes automatizados de ponta a ponta versionados. Planejamento e histórico
das versões: [ROADMAP.md](ROADMAP.md).

## Licença

[MIT](LICENSE) © 2026 Mateus Antonio Courel.

O app usa bibliotecas de código aberto de terceiros; o editor (BlockNote) é licenciado pela
MPL-2.0 e usado sem modificações. Lista completa e textos das licenças:
[AVISOS-DE-TERCEIROS.md](AVISOS-DE-TERCEIROS.md).

## Autor

Feito por **Mateus Courel** — [github.com/MateusCourel](https://github.com/MateusCourel)

---

### English summary

**Meu Caderno** ("My Notebook") is a block-based note-taking app for Windows, built with Electron,
React 19, TypeScript and BlockNote. Notes are organized in nested pages and stored only on your
computer, with automatic compressed backups, single-page restore, Notion import and export to PDF,
Word, Markdown, HTML and text. It has no account, ads or telemetry; an optional AI assistant works
in manual mode or with your own Google Gemini API key. Available on the
[Microsoft Store](https://apps.microsoft.com/detail/9P8KDDMJTQTD) (UI in Brazilian Portuguese).
Licensed under MIT.
