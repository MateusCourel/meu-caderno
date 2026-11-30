# 🗺️ Roadmap — Meu Caderno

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
- [ ] 8. Limites no zip do Notion
- [ ] 9. Download de imagem: timeout e limites
- [ ] 10. Sandbox na janela principal
- [ ] 11. CSP e bugs pequenos
- [ ] 12. Lint e fim de linha
- [ ] 13. Chaves de API com safeStorage (opcional)
- [ ] 14. Abertura mais rápida

## ✏️ Editor estilo Notion
- [ ] Menu dos 6 pontinhos: Transformar em, Duplicar, Copiar, Mover para, Excluir, Cores
- [ ] Seleção múltipla: segurar Ctrl e clicar nos ⠿ marca blocos espalhados pelo texto (Shift+clique marca um intervalo, Esc limpa); barra de ações para todos os marcados: transformar em (código, título, lista…), juntar em um bloco (na posição do primeiro), duplicar, mover para outra página, cor, excluir
- [x] Títulos 4–6 e títulos expansíveis (toggle)
- [x] Opção "Código" no menu de tipo de bloco, juntando várias linhas
- [ ] Divisor (linha horizontal) no menu "/"
- [ ] Frase de destaque (callout) com ícone e cor
- [ ] Página dentro da página
- [ ] Mover bloco para outra página
- [ ] Equação (avaliar)
- [ ] Colunas (avaliar licença)

## 🗂️ Organização
- [ ] Links [[ ]] entre páginas e backlinks
- [ ] Templates e nota do dia
- [ ] Favoritos na barra lateral
- [ ] Histórico de versões da página
- [ ] Captura rápida
- [ ] Páginas protegidas por senha
- [ ] Testes automatizados (Vitest)