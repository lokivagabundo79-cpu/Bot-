# NEXORA V6 — Modo Universal

## Instalação nova

1. Convide o bot com as permissões necessárias.
2. Inicie o serviço.
3. Execute `/start bot`.
4. Confira `/start status`.
5. Abra `/customizarobot` e personalize identidade, tema, módulos, canais, cargos e comandos.

O bot salva recursos por `guild_id`; um servidor não reutiliza IDs de outro.

## Slash commands personalizados

No modo recomendado:

```env
COMMAND_REGISTRATION_MODE=guild
AUTO_SYNC_COMMANDS=true
CLEAR_GLOBAL_COMMANDS_ON_GUILD_SYNC=true
```

A Central altera o **nome real registrado na guild**. Exemplo:

```text
/kurogram -> /instagram
/kurox -> /twitter
/missoes -> /quests
```

O código interno continua usando os nomes técnicos, portanto os módulos não precisam ser reescritos.

## Recursos gerenciados

O instalador cobre cargos, categorias, canais, fóruns e palco. Entre eles:

- personagens RP;
- fórum de whitelist;
- canal do painel de whitelist;
- prontuários/enfermaria;
- quadro e revisão de missões;
- social e microblog;
- tickets e logs;
- denúncias e logs de banimentos;
- auditoria Staff/economia/empresas/aprovação;
- logs de mensagens e inatividade;
- estrutura policial completa;
- categorias de clubes, sistemas, social e Staff.

Ao desativar um módulo, os comandos relacionados são bloqueados. Ao reativá-lo, a Central pode materializar os recursos que estiverem faltando.

## Compatibilidade legada

Variáveis antigas de IDs são apenas fallback de migração. Elas só podem ser usadas quando `LEGACY_GUILD_ID` corresponde exatamente à guild atual.

Para venda/distribuição, deixe `LEGACY_GUILD_ID` vazio.

## Banco

Use um único arquivo através de `DATABASE_PATH`. Isso é especialmente importante no Railway para impedir módulos diferentes de abrirem bancos diferentes.

```env
DATABASE_PATH=/data/pontos.db
```

Use esse caminho apenas com Volume persistente montado em `/data`.

## Segurança do pacote

Nunca distribua:

- `.env`;
- `.git/`;
- `node_modules/`;
- `data/*.db`, `*.db-wal`, `*.db-shm`;
- backups de produção.

Execute `npm run validate:package` antes de gerar uma build comercial.
