# Nexora Bot v6.60.9 — Whitelist passo a passo

- Novo painel de whitelist em linguagem simples, com explicação das 3 etapas.
- Botão **Como preencher?**: mostra exemplos, orientações e o que acontece após enviar.
- Novos títulos, rótulos e exemplos nos formulários de Dados, Personalidade e História.
- O segundo campo de Personalidade/História é explicado como continuação opcional.
- Mensagens entre as etapas explicam o que escrever e avisam que só no final a Staff recebe.
- Rascunho entre etapas mantém validade de 2 horas (na memória, reinício do processo cancela).
- Banco de dados, limites e sistema de análise/edição da Staff foram preservados.

## Implantação

1. Substitua os arquivos na pasta Git do bot (sem sobrescrever `.git` nem o banco).
2. `npm run check`
3. `git status && git add . && git commit -m "Nexora Bot v6.60.9 - Whitelist guiada" && git push origin main`
4. Após o deploy no Railway, a Staff precisa publicar o novo painel com `/ficha painel canal:#canal` (o painel antigo continuará com a aparência anterior).
5. Não há novos comandos slash nesta versão: não precisa de `npm run deploy`.
