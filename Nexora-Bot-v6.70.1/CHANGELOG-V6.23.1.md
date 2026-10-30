# Nexora v6.23.1 — RP Status Hotfix

- Restaura `/rpstatus` na lista de slash commands.
- Restaura o painel com botões **ON RP**, **LIVRE** e **OFF RP**.
- Mantém o uso direto de `/rpstatus status:<opção>`.
- Recupera automaticamente o canal de RP Status quando possível.
- Reativa o roteamento dos botões `rpstatus:*` no `index.js`.
- Integra `rpstatus.manage` à Central de Permissões do Dashboard.
- O preset **Coordenador** passa a receber `rpstatus.manage` por padrão.

## Importante
Como o comando havia sido removido do registro de slash commands, é necessário sincronizar os comandos após o deploy (`npm run deploy`) ou usar `AUTO_SYNC_COMMANDS=true`.
