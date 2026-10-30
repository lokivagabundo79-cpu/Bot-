# NEXORA v6.16.0 — Wipe seguro pelo Dashboard

## Novo
- Área **Dados / Wipe** exclusiva do Dashboard.
- Nenhum slash command de wipe foi adicionado ao Discord.
- Acesso somente ao dono real da guild (`guild.ownerId`) ou aos proprietários globais definidos em `NEXORA_OWNER_ID` / `NEXORA_OWNER_IDS`.
- Subdonos, administradores do Discord, equipe autorizada do servidor, responsáveis por licença e admins internos comuns não podem executar wipe.
- Pré-visualização da quantidade de registros antes de apagar.
- Seleção por categorias: pontos, missões, economia, social, disciplina, progressão, fichas, organizações, polícia/saúde e eventos RP.
- Backup automático obrigatório antes do wipe.
- Restauração de backups pelo Dashboard.
- Histórico/auditoria de wipes e restaurações.
- Configurações do bot, licenças, equipe do Dashboard, segurança, canais, cargos configurados, catálogo de missões e logs administrativos ficam protegidos.
- Todas as exclusões usam `guild_id`, impedindo que um servidor afete dados de outro.

## Segurança
A autorização é conferida novamente na API. Esconder o botão no HTML não é usado como mecanismo de segurança.
