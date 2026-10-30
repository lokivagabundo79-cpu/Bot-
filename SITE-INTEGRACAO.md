# NEXORA 6.18.0 — Integração Site + Bot

A integração web roda no mesmo processo do bot. A versão 6.18 mantém essa API e adiciona o Nexora Studio ao Dashboard. No Railway, o bot continua rodando normalmente e também responde às rotas do site pela porta `PORT` fornecida pela plataforma.

## 1. Railway — gerar domínio público

No projeto do bot, abra **Settings / Networking** e gere um domínio público HTTPS. Exemplo:

`https://nexora-production.up.railway.app`

## 2. Railway — variáveis novas

Adicione:

```env
NEXORA_PUBLIC_URL=https://SEU-PROJETO.up.railway.app
NEXORA_SITE_URL=https://SEU-SITE.netlify.app
DISCORD_CLIENT_SECRET=SEU_CLIENT_SECRET_DO_DISCORD
NEXORA_SUPPORT_GUILD_ID=ID_DO_SERVIDOR_OFICIAL_NEXORA
NEXORA_BOT_INVITE_URL=https://discord.com/oauth2/authorize?client_id=SEU_CLIENT_ID&permissions=8&integration_type=0&scope=bot%20applications.commands
WEB_SESSION_SECRET=COLOQUE_UMA_SENHA_ALEATORIA_LONGA
```

Não coloque `DISCORD_CLIENT_SECRET`, `TOKEN` ou `WEB_SESSION_SECRET` dentro do HTML do site.

## 3. Discord Developer Portal

No aplicativo do Nexora, abra **OAuth2** e adicione esta Redirect URI:

`https://SEU-PROJETO.up.railway.app/api/auth/discord/callback`

Use exatamente o mesmo domínio de `NEXORA_PUBLIC_URL`.

## 4. Site Netlify

No arquivo `assets/config.js` do site, coloque o domínio do Railway:

```js
window.NEXORA_CONFIG = {
  apiBase: "https://SEU-PROJETO.up.railway.app"
};
```

Depois faça o deploy do site novamente. Esse método funciona inclusive com upload manual/drag-and-drop no Netlify.

Se o site estiver conectado por Git/build, também existe a função Netlify incluída no projeto e você pode configurar `NEXORA_API_URL` nas variáveis do Netlify.

## 5. Fluxo de compra

1. Cliente escolhe o plano público PRO (R$ 50/mês). O EXCLUSIVE permanece somente como compatibilidade administrativa para licenças antigas.
2. Site mostra a chave Pix.
3. Cliente paga e clica em **Já paguei — abrir ticket no Discord**.
4. OAuth identifica o usuário e o adiciona ao servidor oficial de suporte.
5. O bot cria um canal privado de compra.
6. Cliente envia o comprovante.
7. Staff clica em **Pagamento confirmado**.
8. PRO: o link privado do bot é enviado no ticket.
9. EXCLUSIVE: o ticket pede identidade/comandos/sistemas e informa prazo de até 1 semana.

## 6. Dashboard real

O dashboard agora usa OAuth do Discord e mostra somente servidores em que:

- o Nexora está instalado;
- o usuário possui **Gerenciar Servidor** ou **Administrador**.

Já estão conectados ao banco real do bot:

- visão geral do servidor;
- ativar/desativar módulos;
- criação de recursos ao ativar módulos;
- sincronização de slash commands;
- Autorole e seleção de cargo com validação de hierarquia.

Segurança avançada, Tickets e Personalização aparecem no painel com referência às telas reais, mas continuam sendo administrados pelo `/central` e `/customizarbot` nesta versão.

## Administração privada (v6.17)

Configure no Railway apenas o proprietário mestre:

```env
NEXORA_MASTER_OWNER_ID=SEU_DISCORD_USER_ID
```

O Master Owner pode cadastrar outros **Proprietários NEXORA** diretamente no Dashboard. Esses proprietários ficam persistidos no banco e recebem acesso global aos servidores clientes e ao sistema de Dados / Wipe. Não é necessário adicionar os IDs deles no Railway.

O Master Owner não pode ser removido pelo Dashboard. Administradores autorizados continuam podendo administrar licenças, mas não recebem wipe global. Apenas o Master Owner pode promover ou remover outros proprietários globais.

`NEXORA_OWNER_ID` e `NEXORA_OWNER_IDS` continuam sendo lidos somente para compatibilidade com instalações antigas.

Rotas protegidas:
- `GET /api/admin/me`
- `GET/POST /api/admin/licenses`
- `PATCH /api/admin/licenses/:guildId`
- `GET /api/admin/audit`
- `GET/POST /api/admin/access` (owner)
- `DELETE /api/admin/access/:userId` (owner)


## Equipe por servidor (v6.11)

O Dashboard possui a aba **Equipe do servidor**. O dono real do servidor Discord e o `customerDiscordId` da licença têm acesso total automaticamente.

Funções disponíveis:
- `subowner`: todas as áreas, incluindo gerenciar equipe;
- `admin`: Sistemas, Autorole, Segurança, Tickets, Entrada & Saída e Personalização;
- `moderator`: Autorole, Tickets e Entrada & Saída por padrão;
- `viewer`: somente leitura.

As permissões podem ser personalizadas individualmente. A pessoa precisa continuar sendo membro do servidor Discord.

Rotas:
- `GET/POST /api/guild/:guildId/team`
- `PATCH/DELETE /api/guild/:guildId/team/:userId`
- `GET /api/guild/:guildId/audit`

Todas as alterações feitas pelo site são registradas na auditoria do servidor.

## Canais — v6.14

- `PATCH /api/guild/:guildId/channels` — vincula canais/categorias existentes.
- `POST /api/guild/:guildId/channels/autodetect` — detecta recursos equivalentes sem criar duplicatas.
- `POST /api/guild/:guildId/channels/:channelKey/create` — cria/reaproveita somente o recurso escolhido.

A permissão da equipe usada para essas rotas é `channels`.

## Mensagens — v6.15

`POST /api/guild/:guildId/messages`

Body JSON:
```json
{
  "channelId": "123456789012345678",
  "title": "🚀 Novidades",
  "content": "Conteúdo da mensagem",
  "imageUrl": "https://exemplo.com/banner.gif"
}
```

A rota exige sessão válida, licença ativa e a permissão de equipe `messages`. O bot valida o canal e as permissões de envio antes de publicar o embed.

## Nexora Studio (v6.18)

A v6.18 adiciona as áreas de Configuração inicial, Studio, Analytics, Diagnóstico, Backups/CTRL Z e Central Nexora ao Dashboard.

Variáveis opcionais novas no Railway:

```env
# Segredo compartilhado com seu provedor/automação de pagamentos.
NEXORA_LICENSE_WEBHOOK_SECRET=gere_um_segredo_longo_e_aleatorio

# Somente para migrar licenças antigas sem deixar IDs presos no código.
NEXORA_LEGACY_LICENSES_JSON={}
```

### Licença automática por webhook

Envie `POST /api/license/webhook` diretamente para o domínio público do Railway com o header `x-nexora-webhook-secret` e um JSON como:

```json
{
  "guildId": "ID_DO_SERVIDOR",
  "plan": "pro",
  "months": 1,
  "customerDiscordId": "ID_DO_CLIENTE",
  "note": "Pagamento confirmado pelo provedor"
}
```

Também é possível informar `startsAt` e `expiresAt` em timestamp. O endpoint ativa/renova a licença, registra auditoria e gera uma notificação para o servidor. Nunca coloque `NEXORA_LICENSE_WEBHOOK_SECRET` no frontend.

### Rotas do Studio

- `GET /api/guild/:guildId/studio`
- `POST /api/guild/:guildId/setup/apply`
- `POST /api/guild/:guildId/presets/:presetKey/apply`
- `GET/POST /api/guild/:guildId/backups`
- `POST /api/guild/:guildId/backups/:backupId/restore`
- `PATCH /api/guild/:guildId/backups/policy`
- `POST /api/guild/:guildId/assistant`
- `GET /api/guild/:guildId/analytics`
- `GET /api/guild/:guildId/diagnostics`
- `POST /api/guild/:guildId/diagnostics/fix`
- `GET /api/guild/:guildId/marketplace`
- `POST /api/guild/:guildId/marketplace/:moduleKey/install`
- `GET/POST /api/guild/:guildId/sandbox`
- `POST /api/guild/:guildId/sandbox/apply`
- `GET /api/guild/:guildId/notifications`
- `GET /api/guild/:guildId/releases`

Os snapshots incluem a configuração do servidor e as opções do sistema de Segurança. Ao restaurar, o Studio também remove recursos que foram criados pelo próprio Nexora depois daquele snapshot, sem apagar canais/cargos reaproveitados ou criados manualmente.

### Atualizações globais

A administração da Nexora pode publicar novidades em `POST /api/admin/releases`, escolher a audiência (`all`, `pro` ou `exclusive`) e, opcionalmente, enviar o aviso também para o canal Nexora/anúncios dos servidores clientes.
