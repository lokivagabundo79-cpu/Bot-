# Validação — Nexora V6.3 Security

Executado antes da exportação do pacote.

## Sintaxe

```text
npm run check
✅ 138 arquivos de produção passaram no check de sintaxe.
```

## Auto-setup

```text
npm run validate:setup
✅ 25 cargos e 44 canais/categorias cobertos.
```

O novo recurso `security_logs` está presente tanto no instalador quanto no `/customizarobot`.

## Auditoria comercial

```text
Arquivos analisados: 130
Tabelas SQL analisadas: 123
Tabelas sem guild_id: 0
IDs Discord legados hardcoded: 0
Possíveis segredos hardcoded: 0
```

## Higiene do pacote

```text
npm run validate:package
✅ Sem .env, .git, node_modules ou bancos SQLite locais.
```

## SQLite do módulo Security

O schema foi executado em uma base SQLite isolada e as 8 tabelas foram validadas com operações básicas de INSERT:

- security_settings
- security_whitelist
- security_incidents
- security_action_counters
- security_domains
- security_raid_events
- security_backups
- security_lockdown_state

Resultado:

```text
✅ SQLite Security: 8/8 tabelas + operações básicas OK
```

## Teste de dependências

O ambiente de empacotamento não concluiu `npm ci` por timeout de transporte do registry. Por isso, a validação runtime completa do Discord não foi executada neste ambiente. O pacote mantém `discord.js ^14.27.0`, `better-sqlite3 ^12.4.1` e inclui `npm run validate:security` para rodar automaticamente após `npm ci` no Railway/local.

No Railway recomendado:

```text
Build Command: npm ci && npm run validate:static
Start Command: npm start
```
