# Nexora 6.6.1 — módulos completos

- Todos os sistemas públicos agora respeitam o painel de módulos.
- Missões e os demais sistemas somem do menu `/` ao serem desativados e voltam ao reativar.
- A sincronização dos slash commands acontece automaticamente ao ativar/desativar um módulo.
- Botões, menus e modais antigos de sistemas desativados deixam de funcionar imediatamente.
- `/staff` esconde ferramentas administrativas de módulos desativados.
- `/perfil` passa a acompanhar o módulo **Fichas & Perfis**.
- `/interacao` ganhou o módulo **Interações**, incluindo as brincadeiras agrupadas nele.
- `/rpstatus` acompanha **Eventos**, pois usa a estrutura de palco/status do RP.
- Ferramentas internas de VIP e social também respeitam seus módulos.
- Catálogo de módulos centralizado para evitar divergências entre `/central`, personalização e dashboard web.
- Adicionada validação automática de cobertura modular para impedir que comandos novos fiquem fora do sistema de módulos.

Os comandos centrais `/central`, `/staff`, `/start`, `/ajuda` e a personalização continuam sempre disponíveis para não bloquear a administração do bot.
