# Meu Caderno — contexto do projeto

App desktop de anotações estilo Notion, 100% local. Electron + React + TypeScript + Vite (electron-vite) + BlockNote.
Responda sempre em português do Brasil.

## Estrutura

- `src/main/` — processo principal (Node): arquivos do cofre, backup, IPC, protocolo `cofre://`
  - `index.ts` (cofre, backup, janela), `imagens.ts` (Pixabay/Openverse), `notion.ts` (importação .zip),
    `ia.ts` (Gemini), `exportar.ts` (PDF/DOCX/MD/HTML/TXT), `busca.ts`
- `src/preload/` — ponte segura (`contextBridge`) entre interface e main; tipos em `index.d.ts`
- `src/renderer/src/` — interface React (App, Editor, BarraLateral, Configuracoes, Capa, Assistente, Paleta...)

## Dados do usuário

- Cofre: `Documentos\Meu Caderno` (indice.json, paginas/*.json, anexos/)
- Chaves (Pixabay, Gemini) ficam em `%APPDATA%\meu-caderno\*.json` — NUNCA no repositório
- Nunca leia, altere ou apague o cofre real nem os arquivos de chaves

## Comandos

- `npm run typecheck` — checagem de tipos (rodar após qualquer mudança)
- `npm run lint` — ESLint
- `npm run dev` — abrir o app
- `npm run build:win` — gerar instalador e versão portátil

## Regras

- Nomes de variáveis e funções em português, como no código existente
- Não rodar `npm audit fix --force`
- Commits no padrão `feat:`, `fix:`, `docs:`, `style:`, `test:` (sem acentos na mensagem)
- Mudanças pequenas e explicadas; sempre rodar `npm run typecheck` antes de terminar
