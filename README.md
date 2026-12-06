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

## 🚧 Próximos passos

- [x] Assistente de IA para organizar páginas sem alterar o texto
- [x] Busca rápida no conteúdo (Ctrl+K)
- [ ] Links entre páginas e backlinks
- [ ] Templates e nota do dia

---

Feito por **Mateus Antonio Courel**.
