# Nexora — Mensagens privadas e publicação por comando

O sistema está integrado ao Nexora Bot 6.76.0. Não cria outro bot, banco de dados ou serviço externo.

## Comandos registrados

- `/nexora-mensagem dm usuario` — seleciona um usuário e envia uma DM individual.
- `/nexora-mensagem dm cargo` — seleciona um cargo e prepara uma prévia privada. O envio só começa após a confirmação do operador.
- `/nexora-mensagem-canal` — mantém a publicação personalizada em um canal, com título, conteúdo e imagem/GIF opcionais.

**Por que a publicação em canal tem outro comando?** O Discord não permite misturar um grupo de subcomandos (`dm`) e um subcomando simples (`canal`) na raiz do mesmo slash command. A separação evita que o Discord rejeite a estrutura e continue mostrando apenas a versão anterior.

## Segurança e limites

- Envio de DM restrito ao dono do servidor, Administrador ou permissão Gerenciar servidor.
- `@everyone` bloqueado para disparos em massa.
- Bots e destinatários duplicados removidos.
- Limite padrão de 100 membros por operação; configurável por `NEXORA_DM_MAX_RECIPIENTS`, com teto de segurança de 500.
- Envio sequencial com intervalo conservador de 750 ms; o discord.js também respeita os rate limits da API.
- Cooldown de 5 segundos para DM individual e 5 minutos para envio em massa por operador/servidor.
- DMs indisponíveis e outras falhas contabilizadas separadamente; falha individual não interrompe o lote.
- Menções automáticas desativadas no conteúdo enviado.
- Prévia de lote expira após 5 minutos. Reinício do bot invalida prévias pendentes e não inicia envios não confirmados.

## Configuração

O `GatewayIntentBits.GuildMembers` já está declarado em `index.js`. Também é obrigatório ativar **Server Members Intent** no Discord Developer Portal → aplicação → Bot → Privileged Gateway Intents.

No ambiente da hospedagem, a configuração opcional é:

```env
NEXORA_DM_MAX_RECIPIENTS=100
AUTO_SYNC_COMMANDS=true
COMMAND_REGISTRATION_MODE=guild
```

O Nexora sincroniza os comandos automaticamente ao iniciar, desde que `AUTO_SYNC_COMMANDS` não esteja desativado. O deploy manual usa `npm run deploy` com `TOKEN`, `CLIENT_ID` e `GUILD_ID` definidos.

## Instalação na Altere

Este pacote é o projeto completo. Extraia o ZIP e envie a pasta/arquivos do projeto para a raiz da aplicação, preservando `data/` e as configurações/variáveis já existentes da hospedagem. Não coloque o projeto dentro de uma subpasta `Nexora-Mensagem-DM-Modulo`.

Não envie `.env` com segredos e não substitua variáveis de ambiente da Altere por valores de exemplo.

Depois do upload, reinicie a aplicação e confirme no console:

- `Comando carregado: /mensagem`
- `Comando carregado: /mensagem-canal`
- `Slash commands de <servidor> sincronizados: ...`

No Discord, procure `/nexora-mensagem` e abra o grupo `dm`. As opções `usuario` e `cargo` devem aparecer dentro dele.
