# Nexora v6.37.5 — Hotfix da categoria de Clubes

## Corrigido
- O botão de criar canais no painel do líder não falha mais só porque `clubs_category` está sem ID, foi apagada ou veio de uma instalação antiga.
- O Nexora agora tenta reaproveitar automaticamente uma categoria equivalente `🏫・CLUBES`.
- Se nenhuma categoria existir, ela é recriada pelo instalador oficial e o novo ID é salvo na configuração do servidor.
- Se o bot não tiver `Gerenciar Canais`, a mensagem de erro informa exatamente a permissão necessária.

## Compatibilidade
- Não cria novos slash commands.
- Não exige atualização do site.
- Mantém os dados existentes de clubes, membros, cargos e canais.
