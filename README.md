# 📓 Meu Caderno

Editor de anotações para desktop inspirado no Notion — **100% local**, sem conta, sem nuvem obrigatória e sem limite de texto.

## ✨ Funcionalidades

- Editor de blocos estilo Notion (títulos, listas, tarefas, tabelas, código, citações, imagens) com menu `/`
- Páginas e subpáginas em árvore, favoritos, busca e lixeira com restauração
- Ícone e **capa** em cada página, com busca de imagens pelo tema da página (Pixabay) e reposicionamento
- Imagens comprimidas automaticamente (WebP) para o cofre não crescer à toa
- Tema claro, escuro ou seguindo o sistema
- **Backup automático** compactado (.json.gz) com rotação de versões e restauração
- **Restaurar só uma página** de um backup (com ou sem as subpáginas), sempre como cópia nova, sem mexer no resto do caderno
- **Importação do Notion** (exportação Markdown & CSV), incluindo subpáginas, imagens e bancos de dados
- **Exportação** de páginas para PDF, Word (.docx), Markdown, HTML e texto simples
- Versão **instaladora** e **portátil** (.exe) para Windows, e versão da **Microsoft Store**

## 🛒 Instalar pela Microsoft Store

> O app foi **certificado pela Microsoft Store** e está em teste com um grupo fechado. O link
> público vem quando ele abrir ao público; até lá, a página abaixo só abre para quem está no grupo.

<https://apps.microsoft.com/detail/9P8KDDMJTQTD>

A versão da Store é assinada pela Microsoft — ela abre normalmente mesmo com o **Controle
Inteligente de Aplicativos** (Smart App Control) ligado — e é atualizada pela própria Store
(o app não procura atualizações no GitHub). As anotações continuam em `Documentos\Meu Caderno`,
a mesma pasta da versão do GitHub.

Quem não usa a Store pode continuar com o instalador ou o portátil das
[Releases do GitHub](https://github.com/MateusCourel/meu-caderno/releases), que se atualizam
pelo GitHub. Detalhes de como as duas versões convivem: [docs/loja/LOJA.md](docs/loja/LOJA.md).

## 🔒 Privacidade

Sem conta, sem anúncios, sem telemetria. Veja a [política de privacidade](PRIVACIDADE.md).

## 🛠️ Tecnologias

Electron · React · TypeScript · Vite (electron-vite) · BlockNote · fflate

## 🗂️ Como os dados são guardados

Tudo fica numa pasta "cofre" no computador: um arquivo `.json` por página, um índice com a árvore de páginas e uma pasta de anexos.
As gravações são atômicas (arquivo temporário + renomear) para não corromper dados se o PC desligar no meio.

## ▶️ Rodando o projeto

```bash
npm install
npm run dev        # abre o app em modo de desenvolvimento
npm run build:win  # gera o instalador e a versão portátil em /dist
```

## 📦 Como gerar uma versão nova

O instalador e a versão portátil são gerados pelo GitHub Actions (workflow `Gerar versao`), num Windows do GitHub.

1. Com tudo já commitado (o `npm version` recusa se houver mudança pendente), escolha o número novo e rode:

   ```bash
   npm version 1.0.1 -m "build: versao %s"   # muda package.json e package-lock.json, faz o commit e cria a tag v1.0.1
   git push origin main                       # envia o commit
   git push origin v1.0.1                     # envia a tag: é isto que dispara o workflow
   ```

2. Acompanhe em **Actions › Gerar versao** (uns 10–15 min). Se a tag não bater com a versão do `package.json`, ele para logo no começo dizendo o porquê.
3. Em **Releases** aparece um **rascunho** "Meu Caderno 1.0.1" com o instalador (`Meu-Caderno-1.0.1-Instalador.exe`), o portátil (`Meu-Caderno-1.0.1-Portatil.exe`), o `latest.yml` e o `.blockmap`. Confira, edite as notas e clique em **Publish release**.
4. Para baixar: <https://github.com/MateusCourel/meu-caderno/releases> (a última publicada fica em `/releases/latest`).

### 🔄 Atualização automática

O app instalado procura versões novas sozinho (uns 10 s depois de abrir e a cada ~4 h), baixa em segundo plano e avisa **"Versão X.Y.Z pronta para instalar"**: **Reiniciar e atualizar** salva tudo antes e instala na hora; **Depois** instala quando o app for fechado. A versão portátil só avisa **"Versão X.Y.Z disponível"** e abre a página de download. Dá para desligar e para verificar na hora em **Configurações › Atualizações**. A verificação só consulta as Releases do GitHub do projeto; nenhuma anotação é enviada.

- O atualizador só enxerga Releases **publicadas** (botão **Publish release**). **Rascunhos não aparecem** para ele, nem pré-lançamentos (tags com "-", ex. `v1.1.0-beta.1`). Por isso, enquanto a Release for rascunho, ninguém recebe a versão.
- Ele compara com a versão do `package.json` do app instalado: só oferece versões **maiores** (nunca volta para uma mais velha).
- Não apague nem renomeie o `latest.yml`, o `.blockmap` e o instalador da Release: o `latest.yml` aponta para o instalador pelo nome e traz o sha512 que o app confere antes de instalar.
- **Teste real:** publique uma versão (ex. 1.0.2) e instale pelo instalador; depois gere e publique outra (ex. 1.0.3). Abra o app 1.0.2, espere uns 10 s (ou **Configurações › Atualizações › Verificar agora**) e use **Reiniciar e atualizar**: o app fecha, atualiza e abre de novo já na 1.0.3.

O workflow também gera o pacote da Microsoft Store (`Meu-Caderno-X.Y.Z-Store.appx`), que fica **só** no artefato `meu-caderno-store` da execução e **nunca** na Release (sem a assinatura da Store ninguém consegue instalá-lo). Ele é enviado à mão no Partner Center: passo a passo em [docs/loja/LOJA.md](docs/loja/LOJA.md).

Para só testar a geração, sem criar Release: **Actions › Gerar versao › Run workflow**. Os arquivos ficam em **Artifacts** no fim da página da execução (por 30 dias).

> O `.exe` ainda não tem assinatura digital: o Windows SmartScreen mostra "O Windows protegeu o computador" (clique em **Mais informações › Executar assim mesmo**) e, em PCs com o **Controle Inteligente de Aplicativos** (Smart App Control) ligado, o instalador e o portátil são bloqueados sem opção de abrir.

## 🚧 Próximos passos

- [x] Assistente de IA para organizar páginas sem alterar o texto
- [x] Busca rápida no conteúdo (Ctrl+K)
- [ ] Links entre páginas e backlinks
- [ ] Templates e nota do dia

## 📄 Licença

[MIT](LICENSE) © 2026 Mateus Antonio Courel.

O app usa bibliotecas de código aberto de terceiros; o editor (BlockNote) é licenciado pela
MPL-2.0 e usado sem modificações. Lista completa e textos das licenças:
[AVISOS-DE-TERCEIROS.md](AVISOS-DE-TERCEIROS.md).

---

Feito por **Mateus Antonio Courel**.
