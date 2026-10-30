# Nexora Bot v6.23.5 — RP Status + Command Sync consolidado

Esta versão consolida em uma única base os hotfixes que estavam separados.

- Mantém `/rpstatus` com ON RP, LIVRE e OFF RP.
- Mantém o comando visível no surface de slash commands.
- Corrige a Dashboard de Identidade & Comandos para não sincronizar slash commands duas vezes no mesmo clique.
- A rota de aparência salva somente aparência/labels; a rota `/commands` é a única responsável por publicar os nomes no Discord.
- Confere no Discord os nomes registrados antes de responder sucesso ao site.
- Se a publicação falhar, restaura os nomes anteriores no banco.
- Evita o travamento/rate limit que deixava "Sincronizando..." ou "Falha na sincronização" e mantinha `/nexora-*` antigo.

Compatível com Nexora Site v4.9.3.
