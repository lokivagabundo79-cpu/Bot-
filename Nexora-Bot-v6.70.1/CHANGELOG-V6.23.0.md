# Nexora v6.23.0 — Identidade Nexora + sincronização de comandos

## Novo padrão de comandos

- Todo slash command público passa a usar o padrão `nexora-*` por padrão.
- Sistemas legados receberam nomes públicos neutros da marca:
  - `kurogram` → `/nexora-instagram`
  - `kurox` → `/nexora-twitter`
  - `kuromatch` → `/nexora-match`
- Os nomes técnicos internos continuam estáveis; somente o nome publicado no Discord muda.
- Cada servidor pode personalizar seus nomes sem afetar outros servidores.
- Restaurar nomes agora volta para o padrão Nexora, não para os nomes técnicos antigos.
- O modo global também publica o padrão Nexora (customização por servidor continua exigindo modo `guild`).

## Site ↔ Discord

- O payload da dashboard agora inclui todos os slash commands públicos e seus nomes atuais/padrão.
- Nova rota `PATCH /api/guild/:guildId/commands` salva os nomes personalizados e sincroniza imediatamente os comandos da guild.
- Nomes dos módulos Social/Microblog/Match/etc. no site acompanham os labels personalizados do bot.
- Defaults antigos `Pulse`, `Echo` e `Link` migram para `Nexora Instagram`, `Nexora Twitter` e `Nexora Match` quando ainda eram apenas os valores padrão antigos.

## Compatibilidade

- Aliases públicos continuam sendo resolvidos para os comandos técnicos internos.
- Referências de ajuda de Kurogram/KuroMatch foram ajustadas para usar o nome atual configurado do comando.
- Configurações realmente personalizadas continuam preservadas.
