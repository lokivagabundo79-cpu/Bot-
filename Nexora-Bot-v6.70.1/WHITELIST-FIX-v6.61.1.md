# Nexora Bot v6.61.1 — Whitelist unificada

- Antes: `/ficha criar` gravava em `forum_character_posts`; site gravava em `nexora_whitelist_applications`, e o endpoint do site consultava apenas a última.
- Agora: `/api/whitelist/:guildId/applications` agrega as duas tabelas, preservando registros antigos e identificando origem `site` ou `discord`.
- As decisões sobre fichas Discord usam as mesmas rotinas de aprovação, revisão e recusa do comando `/ficha`, incluindo atualização de post, notificação e cargos.
- A página de análise exibe origem, nome, respostas e link direto para postagem original; é possível recarregar a fila.
- O status de `Minha whitelist` reconhece fichas do Discord para não orientar o jogador a preencher outra sem necessidade.
- Dados: sem migração destrutiva nem apagar tabelas; manter DATABASE_PATH apontando para um volume Railway persistente.
- É necessária atualização tanto do bot quanto do site.

Testar em servidor real com um jogador preenchendo pelo Discord e outro pelo site, sem alterar o banco original.
