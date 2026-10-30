# Nexora Bot v6.23.8 — Incremental Command Sync

- Renomear slash commands agora usa `PATCH` no ID do comando existente.
- A alteração de nome não recria todos os application commands e não consome a cota diária de creates.
- Somente comandos realmente ausentes usam `POST`.
- Guilds sem nenhum comando usam um bootstrap único.
- Trocas de nomes com colisão (ex.: /a <-> /b) usam nomes temporários por PATCH.
- Context menus são preservados.
- Sincronização retorna estatísticas de criados/editados/renomeados/removidos.
- HTTP direto com timeout configurável por `NEXORA_COMMAND_SYNC_TIMEOUT_MS`.
