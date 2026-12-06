# 📓 Meu Caderno

Editor de anotações para desktop inspirado no Notion — **100% local**, sem conta, sem nuvem obrigatória e sem limite de texto.

## ✨ Funcionalidades

- Editor de blocos estilo Notion (títulos, listas, tarefas, tabelas, código, citações, imagens) com menu `/`
- Páginas e subpáginas em árvore, favoritos, busca e lixeira com restauração
- Ícone e **capa** em cada página, com busca de imagens pelo tema da página (Pixabay) e reposicionamento
- Imagens comprimidas automaticamente (WebP) para o cofre não crescer à toa
- Tema claro, escuro ou seguindo o sistema
- **Backup automático** compactado (.json.gz) com rotação de versões e restauração
- **Importação do Notion** (exportação Markdown & CSV), incluindo subpáginas, imagens e bancos de dados
- **Exportação** de páginas para PDF, Word (.docx), Markdown, HTML e texto simples
- Versão **instaladora** e **portátil** (.exe) para Windows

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

Para só testar a geração, sem criar Release: **Actions › Gerar versao › Run workflow**. Os arquivos ficam em **Artifacts** no fim da página da execução (por 30 dias).

> O `.exe` ainda não tem assinatura digital: o Windows SmartScreen mostra "O Windows protegeu o computador" (clique em **Mais informações › Executar assim mesmo**) e, em PCs com o **Controle Inteligente de Aplicativos** (Smart App Control) ligado, o instalador e o portátil são bloqueados sem opção de abrir.

## 🚧 Próximos passos

- [x] Assistente de IA para organizar páginas sem alterar o texto
- [x] Busca rápida no conteúdo (Ctrl+K)
- [ ] Links entre páginas e backlinks
- [ ] Templates e nota do dia

---

Feito por **Mateus Antonio Courel**.
