# Migração segura para Nexora V5

## 1. Backup
Antes do primeiro boot da V5, faça uma cópia do arquivo SQLite indicado por `DATABASE_PATH`.

## 2. Variáveis novas
Adicione quando necessário:

```env
PRODUCT_WEBSITE=
PRODUCT_SUPPORT_URL=
PRODUCT_DOCS_URL=
LEGACY_GUILD_ID=
SPECIAL_SOURCE_CHANNEL_ID=
SPECIAL_LOG_CHANNEL_ID=
```

`LEGACY_GUILD_ID` deve ficar vazio em servidores/instalações novas. Para manter os fallbacks da versão antiga no servidor original, configure apenas o ID desse servidor.

## 3. Banco
A V5 não apaga tabelas nem recria o banco. Na inicialização:
- adiciona `guild_id` às tabelas filhas antigas do hospital se a coluna ainda não existir;
- retropreenche o `guild_id` usando `hospital_attendances`;
- adiciona `guild_id` a `giveaway_entries` se necessário;
- retropreenche via `giveaways`;
- cria índices novos;
- cria `guild_config_audit` para snapshots de configuração.

## 4. Railway
Depois de substituir os arquivos:

```bash
npm run check
npm run audit
npm run migrate:v5
npm run deploy
npm start
```

Se `AUTO_SYNC_COMMANDS=true`, o `npm start` também sincroniza os slash commands globais. Para produção com deploy controlado, prefira `AUTO_SYNC_COMMANDS=false` e execute `npm run deploy` quando alterar comandos.

## 5. Primeiro teste
1. Use `/setup`.
2. Abra `/customizarobot`.
3. Teste Identidade, Aparência e Preview.
4. Vincule canais e cargos de teste.
5. Desative e reative um módulo.
6. Teste `/ajuda` e `/bot`.
7. Confirme que alterações em uma guild não aparecem em outra.
