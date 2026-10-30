# Deploy no Railway — NEXORA V6

## Build e Start

```text
Build Command: npm ci && npm run validate:static
Start Command: npm start
```

## Variáveis mínimas

```env
TOKEN=SEU_TOKEN
CLIENT_ID=ID_DA_APLICACAO
AUTO_SYNC_COMMANDS=true
COMMAND_REGISTRATION_MODE=guild
CLEAR_GLOBAL_COMMANDS_ON_GUILD_SYNC=true
```

Para persistência, monte um Volume em `/data` e adicione:

```env
DATABASE_PATH=/data/pontos.db
```

Sem Volume, não use `/data/pontos.db` esperando persistência.

## Atualização pelo GitHub

```bash
git add .
git commit -m "Nexora V6 universal"
git push
```

Com o serviço ligado ao repositório, o `push` dispara o novo deploy.

## Slash commands

Com `AUTO_SYNC_COMMANDS=true`, o próprio boot sincroniza os comandos. `npm run deploy` é opcional.

Para registro manual:

```bash
npm run deploy
```

Use `GUILD_ID` ou `GUILD_IDS` quando solicitado pelo modo manual.

## Primeiro uso

```text
/start bot
/start status
/customizarobot
```

Se um canal/cargo gerenciado for removido:

```text
/start reparar
```

## Antes de publicar

```bash
npm run validate:static
npm run validate:commands
npm run doctor
```

`validate:commands` e `doctor` precisam do `npm ci` concluído. Use `npm run validate:package` somente na pasta final exportada, sem `.git` e sem `node_modules`.
