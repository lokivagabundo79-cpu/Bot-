# Nexora Bot v6.23.3 — Discord Command Sync Verified

- Corrige a sincronização de nomes feita pela Dashboard.
- O bot agora registra os comandos por guild e consulta novamente a API do Discord para confirmar os nomes reais publicados.
- Se a primeira sincronização não refletir os nomes esperados, uma segunda tentativa automática é feita.
- A Dashboard só recebe sucesso quando a lista registrada no Discord bate exatamente com a configuração salva.
- Comandos globais legados `/nexora-*` são removidos somente depois que todas as guilds são sincronizadas com segurança.
- `COMMAND_REGISTRATION_MODE=global` não é mais aceito por acidente no modo white-label; para habilitar o modo global legado é necessário também `NEXORA_ALLOW_GLOBAL_COMMANDS=true`.
- A sincronização continua protegida contra wipes acidentais de comandos.
