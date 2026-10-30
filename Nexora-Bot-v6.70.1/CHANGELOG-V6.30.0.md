# Nexora Bot v6.30.0 — Dashboard Themes + Admin

- Schema de personalização atualizado para v11.
- Adicionado `dashboardTheme` por servidor, separado do tema de embeds.
- Nova rota autenticada `PATCH /api/guild/:guildId/dashboard-theme`.
- Tema suporta presets, paleta completa, radius, blur, transparência, glow, densidade, imagem de fundo, animações e grade.
- Opção segura para reaproveitar a cor principal do site no tema global do Discord.
- Administração comercial preservada e ampliada.
- Adicionada remoção de licença via `DELETE /api/admin/licenses/:guildId` com auditoria.
- Nenhum slash command novo nesta versão.
