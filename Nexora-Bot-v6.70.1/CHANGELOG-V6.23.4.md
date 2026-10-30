# NEXORA Bot v6.23.4 — Command Sync Hang Fix

## Correções
- A tela **Identidade & Comandos** não dispara mais duas sincronizações completas seguidas.
- A rota de personalização visual não executa mais `guild.commands.set()` sem necessidade.
- A rota de renomear comandos sincroniza **somente a guild atual** e responde assim que o Discord confirma os nomes.
- A limpeza de comandos globais saiu da requisição da dashboard; ela continua sendo feita de forma segura no boot com `COMMAND_REGISTRATION_MODE=guild`.
- Removido o loop que sincronizava todas as guilds ao salvar um único nome, que podia entrar em rate limit e deixar o botão preso em **Sincronizando...**.
- Se o Discord falhar ao publicar os nomes, `commandNames` é restaurado no banco. O site e o Discord não ficam mais divergentes.

## Railway
```env
AUTO_SYNC_COMMANDS=true
COMMAND_REGISTRATION_MODE=guild
CLEAR_GLOBAL_COMMANDS_ON_GUILD_SYNC=true
NEXORA_ALLOW_GLOBAL_COMMANDS=false
```
