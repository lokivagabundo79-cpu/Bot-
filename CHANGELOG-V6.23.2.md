# Nexora Bot v6.23.2 — Command Restore / Safe Sync

## Corrigido
- Sincronizar a dashboard, alterar RP Status ou reiniciar o bot não remove mais comandos de módulos desativados.
- Estado do módulo (ON/OFF) foi separado da publicação do slash command.
- Módulos desligados continuam bloqueados na execução e exibem a mensagem de módulo desativado.
- Adicionada trava anti-wipe: o bot cancela o sync se a lista preparada estiver incompleta.
- Em modo guild, comandos globais antigos só são removidos depois que todas as guilds sincronizam com sucesso.
- `deploy-commands.js` recebeu a mesma proteção.

## Recuperação
Depois de publicar esta versão, reinicie o bot com `AUTO_SYNC_COMMANDS=true` e `COMMAND_REGISTRATION_MODE=guild`. Os comandos públicos serão republicados automaticamente em cada servidor.
